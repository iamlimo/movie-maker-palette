import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { corsHeaders, jsonResponse, handleOptions, errorResponse } from "../_shared/cors.ts";
import { authenticateUser } from "../_shared/auth.ts";
import { normalizeContentType as normalizeContentTypeShared } from "../_shared/rental.ts";
import { sendRentalUnlockedPush } from "../_shared/push.ts";
import { getExpectedRentalAmount } from "../_shared/rental-pricing.ts";



declare const Deno: {
  env: { get: (key: string) => string | undefined };
};

type RentalContentType = "movie" | "season" | "episode";
type PaymentStatus = "completed" | "pending" | "failed" | "cancelled" | "unknown";

interface RequestIdentifiers {
  paymentId: string | null;
  reference: string | null;
  rentalIntentId: string | null;
  rentalId: string | null;
}

interface PaymentRow {
  id: string;
  user_id: string;
  purpose: string | null;
  provider: string | null;
  provider_reference: string | null;
  enhanced_status: string | null;
  status: string | null;
  amount: number | null;
  metadata: Record<string, unknown> | null;
  created_at?: string;
}

interface RentalIntentRow {
  id: string;
  user_id: string;
  movie_id: string | null;
  season_id: string | null;
  episode_id: string | null;
  rental_type: RentalContentType;
  status: string;
  price: number | null;
  amount_due?: number | null;
  currency: string | null;
  payment_method: string | null;
  provider_reference: string | null;
  paystack_reference: string | null;
  expires_at: string | null;
  paid_at: string | null;
  failed_at: string | null;
  metadata: Record<string, unknown> | null;
  created_at?: string;
}

interface RentalAccessRow {
  id: string;
  user_id: string;
  movie_id: string | null;
  season_id: string | null;
  episode_id: string | null;
  rental_type: RentalContentType;
  status: string;
  expires_at: string;
  revoked_at: string | null;
  rental_intent_id: string | null;
  source: string | null;
  metadata: Record<string, unknown> | null;
}

interface RentalSummary {
  id: string;
  status: string;
  expiresAt: string;
}

function buildRentalSummary(record: { id: string; status: string; expires_at?: string | null; expiresAt?: string | null } | null): RentalSummary | null {
  if (!record) return null;

  return {
    id: record.id,
    status: record.status,
    expiresAt: record.expiresAt || record.expires_at || "",
  };
}

// normalizeContentType moved to shared helper


function normalizePaymentStatus(status: string | null | undefined): PaymentStatus {
  const value = String(status || "").toLowerCase().trim();

  if (["completed", "success", "successful", "paid"].includes(value)) return "completed";
  if (["failed", "error", "declined", "rejected"].includes(value)) return "failed";
  if (["cancelled", "canceled"].includes(value)) return "cancelled";
  if (["pending", "processing", "initiated", "abandoned"].includes(value)) return "pending";
  return "unknown";
}

function extractIdentifiers(url: URL, body: Record<string, unknown> = {}): RequestIdentifiers {
  const paymentId = (url.searchParams.get("payment_id") || body.payment_id || null) as string | null;
  const reference = (url.searchParams.get("reference") || body.reference || null) as string | null;
  const rentalIntentId = (url.searchParams.get("rental_intent_id") || body.rental_intent_id || body.rentalId || null) as string | null;
  const rentalId = (url.searchParams.get("rental_id") || body.rental_id || body.rentalId || null) as string | null;

  return { paymentId, reference, rentalIntentId, rentalId };
}

function extractContentInfo(intent: RentalIntentRow | null, payment: PaymentRow | null) {
  // Using shared helper for strict normalization.

  const metadata = (intent?.metadata || payment?.metadata || {}) as Record<string, unknown>;

  const contentId =
    intent?.movie_id ||
    intent?.season_id ||
    intent?.episode_id ||
    (metadata.content_id as string | undefined) ||
    null;

  // shared helper expects unknown, but in this file we keep a local alias type.
  // Cast to the local RentalContentType union.
  const contentType = intent?.rental_type
    ? intent.rental_type
    : (normalizeContentTypeShared(String((metadata as any).content_type ?? "movie")) as RentalContentType);








  return {
    contentId,
    contentType,
  };
}

function buildContentFields(contentId: string, contentType: RentalContentType) {
  return {
    movie_id: contentType === "movie" ? contentId : null,
    season_id: contentType === "season" ? contentId : null,
    episode_id: contentType === "episode" ? contentId : null,
  };
}


async function hasRole(supabase: any, userId: string, role: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", role)
    .maybeSingle();

  return !!data && !error;
}

async function loadPayment(supabase: any, paymentId: string | null, reference: string | null): Promise<PaymentRow | null> {
  if (!paymentId && !reference) return null;

  let query = supabase.from("payments").select("*");

  if (paymentId) {
    query = query.eq("id", paymentId);
  } else if (reference) {
    query = query.or(`provider_reference.eq.${reference},intent_id.eq.${reference}`);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error("Payment lookup error:", error);
    return null;
  }

  return (data as PaymentRow | null) ?? null;
}

async function loadRentalIntent(
  supabase: any,
  identifiers: RequestIdentifiers,
  payment: PaymentRow | null,
): Promise<RentalIntentRow | null> {
  const candidateIds = [identifiers.rentalIntentId, identifiers.rentalId].filter(Boolean) as string[];

  for (const candidateId of candidateIds) {
    const { data, error } = await supabase
      .from("rental_intents")
      .select("*")
      .eq("id", candidateId)
      .maybeSingle();

    if (!error && data) return data as RentalIntentRow;
  }

  const references = [identifiers.reference, payment?.provider_reference].filter(Boolean) as string[];

  for (const candidateReference of references) {
    const { data, error } = await supabase
      .from("rental_intents")
      .select("*")
      .or(`provider_reference.eq.${candidateReference},paystack_reference.eq.${candidateReference}`)
      .maybeSingle();

    if (!error && data) return data as RentalIntentRow;
  }

  if (payment?.metadata) {
    const rentalIntentId = payment.metadata.rental_intent_id as string | undefined;
    if (rentalIntentId) {
      const { data, error } = await supabase
        .from("rental_intents")
        .select("*")
        .eq("id", rentalIntentId)
        .maybeSingle();

      if (!error && data) return data as RentalIntentRow;
    }

    // Legacy payments stored the rental_intent uuid in payments.intent_id
    const intentId = (payment as PaymentRow & { intent_id?: string }).intent_id;
    if (intentId) {
      const { data, error } = await supabase
        .from("rental_intents")
        .select("*")
        .eq("id", intentId)
        .maybeSingle();
      if (!error && data) return data as RentalIntentRow;
    }
  }

  return null;
}

async function loadActiveRentalAccess(
  supabase: any,
  userId: string,
  contentId: string | null,
  contentType: RentalContentType,
  intentId: string | null,
): Promise<RentalAccessRow | null> {
  const baseQuery = () =>
    supabase
      .from("rental_access")
      .select("*")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .eq("status", "paid")
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: false });

  if (intentId) {
    const { data, error } = await baseQuery().eq("rental_intent_id", intentId).limit(1);
    if (!error && data?.[0]) return data[0] as RentalAccessRow;
  }

  if (contentId) {
    if (contentType === "movie") {
      const { data, error } = await baseQuery().eq("movie_id", contentId).limit(1);
      if (!error && data?.[0]) return data[0] as RentalAccessRow;
    }

    if (contentType === "season") {
      const { data, error } = await baseQuery().eq("season_id", contentId).limit(1);
      if (!error && data?.[0]) return data[0] as RentalAccessRow;
    }

    if (contentType === "episode") {
      const { data, error } = await baseQuery().eq("episode_id", contentId).limit(1);
      if (!error && data?.[0]) return data[0] as RentalAccessRow;
    }
  }

  return null;
}

async function verifyWithPaystack(reference: string) {
  const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!paystackSecretKey) return null;

  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${reference}`, {
      headers: { Authorization: `Bearer ${paystackSecretKey}` },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.warn("[verify-payment] Paystack verification non-OK", {
        reference,
        status: response.status,
        body: body.slice(0, 300),
      });
      return null;
    }

    const payload = await response.json();
    return payload?.data ?? null;
  } catch (error) {
    console.error("Paystack verification error:", error);
    return null;
  }
}

async function grantAccessIfNeeded(
  supabase: any,
  intent: RentalIntentRow,
  payment: PaymentRow | null,
): Promise<RentalAccessRow | null> {
  const access = await resolveAccessForIntent(supabase, intent, payment);

  if (access) {
    const info = extractContentInfo(intent, payment);
    if (info.contentId) {
      await sendRentalUnlockedPush(supabase, {
        userId: intent.user_id,
        rentalIntentId: intent.id,
        contentId: info.contentId,
        contentType: intent.rental_type || info.contentType,
        expiresAt: access.expires_at,
        rentalAccessId: access.id,
      });
    }
  }

  return access;
}

async function creditWalletForTopup(supabase: any, payment: PaymentRow) {
  if (payment.purpose !== "wallet_topup") return;

  const alreadyCompleted = payment.enhanced_status === "completed" || payment.status === "completed";
  if (alreadyCompleted) {
    console.log("[verify-payment] wallet top-up already marked completed:", payment.id);
    return;
  }

  const { data: wallet, error: walletLookupError } = await supabase
    .from("wallets")
    .select("wallet_id")
    .eq("user_id", payment.user_id)
    .maybeSingle();

  if (walletLookupError) {
    console.warn("[verify-payment] wallet lookup failed for top-up:", walletLookupError.message);
    return;
  }

  let walletId = wallet?.wallet_id as string | undefined;
  if (!walletId) {
    const { data: newWalletId, error: walletCreateError } = await supabase.rpc("ensure_wallet_for_user", {
      p_user_id: payment.user_id,
    });

    if (walletCreateError) {
      console.error("[verify-payment] ensure_wallet_for_user failed:", walletCreateError.message);
      return;
    }

    walletId = newWalletId as string | undefined;
  }

  if (!walletId) {
    console.error("[verify-payment] wallet not found after ensure_wallet_for_user for user", payment.user_id);
    return;
  }

  const amount = Number(payment.amount || 0);
  if (!amount || amount <= 0) {
    console.warn("[verify-payment] wallet top-up amount invalid, skipping credit:", payment.id, payment.amount);
    return;
  }

  const { error: creditError } = await supabase.rpc("credit_wallet", {
    p_wallet_id: walletId,
    p_amount: amount,
    p_type: "wallet_topup",
    p_reference: payment.provider_reference || payment.intent_id || payment.id,
    p_description: "wallet credited with paystack",
    p_metadata: { source: "verify-payment" },
    p_user_id: payment.user_id,
    p_payment_id: payment.id,
  });

  if (creditError) {
    const msg = String(creditError.message || "");
    if (creditError.code === "23505" || /duplicate|already/i.test(msg)) {
      console.log("[verify-payment] wallet credit already applied for payment", payment.id);
      return;
    }

    console.error("[verify-payment] credit_wallet failed for top-up:", msg);
    return;
  }

  console.log("[verify-payment] wallet credited for paystack top-up:", {
    user_id: payment.user_id,
    payment_id: payment.id,
    amount,
  });
}

async function resolveAccessForIntent(
  supabase: any,
  intent: RentalIntentRow,
  payment: PaymentRow | null,
): Promise<RentalAccessRow | null> {
  const contentInfo = extractContentInfo(intent, payment);
  if (!contentInfo.contentId) return null;

  const existingAccess = await loadActiveRentalAccess(
    supabase,
    intent.user_id,
    contentInfo.contentId,
    contentInfo.contentType,
    intent.id,
  );

  if (existingAccess) return existingAccess;

  const metadata = {
    ...(intent.metadata || {}),
    payment_channel: payment?.provider || "paystack",
    paystack_status: "success",
    fallback_granted_by: "verify-payment",
  };

  const { data: accessId, error: grantError } = await supabase.rpc("grant_rental_access", {
    p_user_id: intent.user_id,
    p_content_id: contentInfo.contentId,
    p_content_type: contentInfo.contentType,
    p_rental_type: intent.rental_type || contentInfo.contentType,
    p_expires_at: intent.expires_at || new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    p_rental_intent_id: intent.id,
    p_source: "rental",
    p_metadata: metadata,
  });

  if (grantError) {
    console.error("Fallback access grant RPC failed:", grantError);

    const fields = buildContentFields(contentInfo.contentId, contentInfo.contentType);
    const { data: insertedAccess, error: insertError } = await supabase
      .from("rental_access")
      .insert({
        user_id: intent.user_id,
        ...fields,
        rental_type: intent.rental_type || contentInfo.contentType,
        status: "paid",
        expires_at: intent.expires_at || new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
        rental_intent_id: intent.id,
        source: "rental",
        metadata,
      })
      .select("*")
      .maybeSingle();

    if (insertError) {
      console.error("Fallback access direct insert failed:", insertError);
      return await loadActiveRentalAccess(
        supabase,
        intent.user_id,
        contentInfo.contentId,
        contentInfo.contentType,
        intent.id,
      );
    }

    return insertedAccess as RentalAccessRow;
  }

  if (!accessId) return null;

  const { data, error } = await supabase
    .from("rental_access")
    .select("*")
    .eq("id", accessId)
    .maybeSingle();

  if (error || !data) {
    return await loadActiveRentalAccess(
      supabase,
      intent.user_id,
      contentInfo.contentId,
      contentInfo.contentType,
      intent.id,
    );
  }

  return data as RentalAccessRow;
}

serve(async (req: Request) => {
  const optionsResponse = handleOptions(req);
  if (optionsResponse) return optionsResponse;

  try {
    const { user, supabase } = await authenticateUser(req);

    const url = new URL(req.url);
    let body: Record<string, unknown> = {};

    if (req.method !== "GET") {
      try {
        body = await req.clone().json();
      } catch (_) {
        body = {};
      }
    }

    const identifiers = extractIdentifiers(url, body);

    if (!identifiers.paymentId && !identifiers.reference && !identifiers.rentalIntentId && !identifiers.rentalId) {
      return errorResponse("payment_id, reference, or rental_intent_id is required", 400);
    }

    const { data: expiredCount, error: expireError } = await supabase.rpc("expire_canonical_rental_access", {
      p_skew_minutes: 0,
    });
    if (expireError) {
      console.warn("[verify-payment] expired access cleanup failed:", expireError);
    } else if (Number(expiredCount || 0) > 0) {
      console.log("[verify-payment] expired access rows cleaned", { count: expiredCount });
    }

    const { data: stalePaystackCount, error: stalePaystackError } = await supabase.rpc(
      "fail_stale_paystack_rental_intents",
      { p_age_minutes: 15 },
    );
    if (stalePaystackError) {
      console.warn("[verify-payment] stale Paystack cleanup failed:", stalePaystackError);
    } else if (Number(stalePaystackCount || 0) > 0) {
      console.log("[verify-payment] stale Paystack intents failed", { count: stalePaystackCount });
    }

    const payment = await loadPayment(supabase, identifiers.paymentId, identifiers.reference);
    const rentalIntent = await loadRentalIntent(supabase, identifiers, payment);

    if (!payment && !rentalIntent) {
      return errorResponse("Payment or rental intent not found", 404);
    }

    const ownerId = rentalIntent?.user_id || payment?.user_id || null;
    const isAdmin = await hasRole(supabase, user.id, "admin");
    const isSuperAdmin = await hasRole(supabase, user.id, "super_admin");

    if (ownerId && ownerId !== user.id && !isAdmin && !isSuperAdmin) {
      return errorResponse("Access denied", 403);
    }

    let intentStatus = rentalIntent ? normalizePaymentStatus(rentalIntent.status) : null;
    const paymentStatus = payment
      ? normalizePaymentStatus(payment.enhanced_status || payment.status)
      : null;

    const contentInfo = extractContentInfo(rentalIntent, payment);
    const activeAccess = rentalIntent
      ? await loadActiveRentalAccess(
          supabase,
          rentalIntent.user_id,
          contentInfo.contentId,
          contentInfo.contentType,
          rentalIntent.id,
        )
      : null;

    if (activeAccess) {
      if (rentalIntent && contentInfo.contentId) {
        await sendRentalUnlockedPush(supabase, {
          userId: rentalIntent.user_id,
          rentalIntentId: rentalIntent.id,
          contentId: contentInfo.contentId,
          contentType: rentalIntent.rental_type || contentInfo.contentType,
          expiresAt: activeAccess.expires_at,
          rentalAccessId: activeAccess.id,
        });
      }

      return jsonResponse({
        success: true,
        payment: payment
          ? {
              id: payment.id,
              channel: payment.provider,
              status: paymentStatus || "completed",
              message: "Active rental access found",
              enhanced_status: payment.enhanced_status,
              provider_reference: payment.provider_reference,
            }
          : null,
        rental: buildRentalSummary(activeAccess),
        related_records: {
          rental_access: [activeAccess],
        },
        message: "Rental access is active",
      });
    }

    const referenceToVerify =
      rentalIntent?.paystack_reference ||
      rentalIntent?.provider_reference ||
      payment?.provider_reference ||
      identifiers.reference ||
      null;

    const shouldVerifyWithPaystack =
      (rentalIntent?.payment_method === "paystack" || payment?.provider === "paystack") &&
      referenceToVerify;

    let paystackResult: Record<string, unknown> | null = null;
    if (shouldVerifyWithPaystack) {
      paystackResult = await verifyWithPaystack(referenceToVerify);
      
      if (!paystackResult) {
        console.warn(
          `⚠️  Paystack API verification returned null for reference: ${referenceToVerify}. Will rely on webhook + intent status.`
        );
      } else {
        console.log(`✅ Paystack API verification succeeded: status=${paystackResult?.status}`);
      }
    }

    // CRITICAL: Re-fetch rental_intent to catch webhook updates that may have arrived
    // This handles the race condition where webhook updates the status between our initial load and Paystack verification
    let refreshedRentalIntent = rentalIntent;
    if (rentalIntent && shouldVerifyWithPaystack) {
      const { data: refreshedIntent, error: refreshError } = await supabase
        .from("rental_intents")
        .select("*")
        .eq("id", rentalIntent.id)
        .maybeSingle();

      if (!refreshError && refreshedIntent) {
        refreshedRentalIntent = refreshedIntent as RentalIntentRow;
        const freshStatus = normalizePaymentStatus(refreshedRentalIntent.status);
        
        // Log if status changed (indicates webhook has processed)
        if (freshStatus !== intentStatus) {
          console.log(
            `🔄 Webhook update detected: rental_intent status changed from "${intentStatus}" to "${freshStatus}" (raw: ${refreshedRentalIntent.status})`
          );
        }
        
        // Re-calculate intentStatus with refreshed data
        intentStatus = freshStatus;
      }
    }

    const paystackStatus = String((paystackResult?.status as string | undefined) || "").toLowerCase();
    const paystackSuccessful = ["success", "successful", "completed", "paid"].includes(paystackStatus);
    const paystackFailed = ["failed", "abandoned", "cancelled", "canceled", "reversed"].includes(paystackStatus);
    let paystackRentalAmountVerified = false;
    let paystackRentalAmountMismatch = false;

    // Log cancelled/failed payments for debugging
    if (paystackFailed) {
      console.warn(`❌ Payment cancelled/failed: reference=${referenceToVerify}, status=${paystackStatus}`);

      const now = new Date().toISOString();
      if (refreshedRentalIntent && refreshedRentalIntent.status !== "failed") {
        await supabase
          .from("rental_intents")
          .update({
            status: "failed",
            failed_at: refreshedRentalIntent.failed_at || now,
            metadata: {
              ...(refreshedRentalIntent.metadata || {}),
              paystack_status: paystackStatus,
              failure_reason: paystackResult?.gateway_response || paystackResult?.message || "Payment not completed",
              fallback_verified_by: "verify-payment",
            },
          })
          .eq("id", refreshedRentalIntent.id);
        refreshedRentalIntent = { ...refreshedRentalIntent, status: "failed", failed_at: refreshedRentalIntent.failed_at || now };
        intentStatus = "failed";
      }

      if (payment && (payment.enhanced_status !== "failed" || payment.status !== "failed")) {
        await supabase
          .from("payments")
          .update({
            enhanced_status: "failed",
            status: "failed",
            error_message: String(paystackResult?.gateway_response || paystackResult?.message || "Payment not completed"),
            metadata: {
              ...(payment.metadata || {}),
              paystack_status: paystackStatus,
              fallback_verified_by: "verify-payment",
            },
          })
          .eq("id", payment.id);
      }
    }

    if (paystackSuccessful && payment && payment.purpose === "wallet_topup") {
      const paymentReference = referenceToVerify || String(paystackResult?.reference || payment.provider_reference || payment.id);

      await supabase
        .from("payments")
        .update({
          enhanced_status: "completed",
          status: "completed",
          provider_reference: paymentReference,
          metadata: {
            ...(payment.metadata || {}),
            paystack_status: paystackStatus,
            payment_channel: paystackResult?.channel || payment.provider || "paystack",
            fallback_verified_by: "verify-payment",
          },
        })
        .eq("id", payment.id);

      await creditWalletForTopup(supabase, { ...payment, enhanced_status: "completed", status: "completed", provider_reference: paymentReference });

      return jsonResponse({
        success: true,
        payment: {
          id: payment.id,
          channel: payment.provider,
          status: "completed",
          message: "Wallet top-up payment verified and wallet credited",
          enhanced_status: "completed",
          provider_reference: paymentReference,
        },
        rental: null,
        related_records: null,
        message: "Wallet balance is updated",
      });
    }

    if (paystackSuccessful && refreshedRentalIntent) {
      const paidAmount = Number(paystackResult?.amount || 0);
      const expectedAmount = getExpectedRentalAmount(refreshedRentalIntent, payment?.amount);

      if (paidAmount >= expectedAmount) {
        paystackRentalAmountVerified = true;
        const now = new Date().toISOString();
        const reference = referenceToVerify || String(paystackResult?.reference || "");

        console.log("[verify-payment] marking rental intent paid", {
          rental_intent_id: refreshedRentalIntent.id,
          reference,
          paidAmount,
          expectedAmount,
        });
        await supabase
          .from("rental_intents")
          .update({
            status: "paid",
            paid_at: refreshedRentalIntent.paid_at || now,
            provider_reference: reference || refreshedRentalIntent.provider_reference,
            paystack_reference: reference || refreshedRentalIntent.paystack_reference,
            metadata: {
              ...(refreshedRentalIntent.metadata || {}),
              paystack_status: paystackStatus,
              payment_channel: paystackResult?.channel || payment?.provider || "paystack",
              amount_paid: paidAmount,
              fallback_verified_by: "verify-payment",
            },
          })
          .eq("id", refreshedRentalIntent.id);

        if (payment) {
          await supabase
            .from("payments")
            .update({
              enhanced_status: "completed",
              status: "completed",
              provider_reference: reference || payment.provider_reference,
              metadata: {
                ...(payment.metadata || {}),
                paystack_status: paystackStatus,
                payment_channel: paystackResult?.channel || payment.provider || "paystack",
                fallback_verified_by: "verify-payment",
              },
            })
            .eq("id", payment.id);
        }

        const grantedAccess = await grantAccessIfNeeded(supabase, refreshedRentalIntent, payment);
        if (grantedAccess) {
          console.log("[verify-payment] active access confirmed", {
            rental_intent_id: refreshedRentalIntent.id,
            rental_access_id: grantedAccess.id,
            expires_at: grantedAccess.expires_at,
          });
          return jsonResponse({
            success: true,
            payment: payment
              ? {
                  id: payment.id,
                  channel: payment.provider,
                  status: "completed",
                  message: "Payment verified and rental access granted",
                  enhanced_status: "completed",
                  provider_reference: reference || payment.provider_reference,
                }
              : {
                  id: refreshedRentalIntent.id,
                  channel: refreshedRentalIntent.payment_method,
                  status: "completed",
                  message: "Payment verified and rental access granted",
                  enhanced_status: "paid",
                  provider_reference: reference,
                },
            rental: buildRentalSummary(grantedAccess),
            related_records: {
              rental_access: [grantedAccess],
            },
            message: "Rental access is active",
          });
        }
      } else {
        paystackRentalAmountMismatch = true;
        console.warn(
          `Payment verified but amount is lower than expected: paid=${paidAmount}, expected=${expectedAmount}, reference=${referenceToVerify}`,
        );
        const now = new Date().toISOString();
        await supabase
          .from("rental_intents")
          .update({
            status: "failed",
            failed_at: refreshedRentalIntent.failed_at || now,
            metadata: {
              ...(refreshedRentalIntent.metadata || {}),
              error: "amount_mismatch",
              received_amount: paidAmount,
              expected_amount: expectedAmount,
              fallback_verified_by: "verify-payment",
            },
          })
          .eq("id", refreshedRentalIntent.id);
        refreshedRentalIntent = { ...refreshedRentalIntent, status: "failed", failed_at: refreshedRentalIntent.failed_at || now };
        intentStatus = "failed";

        if (payment) {
          await supabase
            .from("payments")
            .update({
              enhanced_status: "failed",
              status: "failed",
              error_message: "Paystack amount is below the rental amount due",
              metadata: {
                ...(payment.metadata || {}),
                paystack_status: paystackStatus,
                paystack_paid_amount: paidAmount,
                expected_amount_due: expectedAmount,
                error: "amount_mismatch",
              },
            })
            .eq("id", payment.id);
        }
      }
    }

    const isPaystackRental =
      refreshedRentalIntent?.payment_method === "paystack" || payment?.provider === "paystack";
    if (
      (intentStatus === "completed" || paymentStatus === "completed") &&
      refreshedRentalIntent &&
      (!isPaystackRental || paystackRentalAmountVerified)
    ) {
      const repairedAccess = await grantAccessIfNeeded(supabase, refreshedRentalIntent, payment);

      if (repairedAccess) {
        return jsonResponse({
          success: true,
          payment: payment
            ? {
                id: payment.id,
                channel: payment.provider,
                status: "completed",
                message: "Payment completed and rental access is active",
                enhanced_status: payment.enhanced_status,
                provider_reference: payment.provider_reference,
              }
            : {
                id: refreshedRentalIntent.id,
                channel: refreshedRentalIntent.payment_method,
                status: "completed",
                message: "Payment completed and rental access is active",
                enhanced_status: refreshedRentalIntent.status,
                provider_reference:
                  refreshedRentalIntent.provider_reference || refreshedRentalIntent.paystack_reference,
              },
          rental: buildRentalSummary(repairedAccess),
          related_records: {
            rental_access: [repairedAccess],
          },
          message: "Rental access is active",
        });
      }
    }

    if (
      paymentStatus === "completed" &&
      payment &&
      (!isPaystackRental || paystackRentalAmountVerified)
    ) {
      return jsonResponse({
        success: true,
        payment: {
          id: payment.id,
          channel: payment.provider,
          status: "completed",
          message: "Payment completed",
          enhanced_status: payment.enhanced_status,
          provider_reference: payment.provider_reference,
        },
        rental: null,
        related_records: null,
      });
    }

    const status: PaymentStatus = paystackRentalAmountMismatch || paystackFailed
      ? "failed"
      : paystackSuccessful
        ? "completed"
        : paymentStatus === "pending" || intentStatus === "pending"
          ? "pending"
          : paymentStatus === "failed" || intentStatus === "failed"
            ? "pending"
            : "unknown";

    const responseStatus = status === "completed" ? "completed" : status === "failed" ? "failed" : "pending";

    return jsonResponse({
      success: status === "completed",
      payment: payment
        ? {
            id: payment.id,
            channel: payment.provider,
            status: responseStatus,
            message: responseStatus === "pending" ? "Payment is still being processed" : "Payment lookup completed",
            enhanced_status: responseStatus === "pending" ? payment.enhanced_status || "pending" : payment.enhanced_status,
            provider_reference: payment.provider_reference,
          }
        : rentalIntent && refreshedRentalIntent
          ? {
              id: refreshedRentalIntent.id,
              channel: refreshedRentalIntent.payment_method,
              status: responseStatus,
              message: responseStatus === "pending" ? "Payment is still being processed" : "Rental intent lookup completed",
              enhanced_status: paystackFailed ? "failed" : responseStatus === "pending" ? refreshedRentalIntent.status || "pending" : refreshedRentalIntent.status,
              provider_reference:
                refreshedRentalIntent.provider_reference || refreshedRentalIntent.paystack_reference,
            }
          : null,
      rental: buildRentalSummary(activeAccess || refreshedRentalIntent),
      related_records: activeAccess ? { rental_access: [activeAccess] } : null,
      message:
        status === "pending"
          ? "Payment is still being processed"
          : status === "failed"
            ? "Payment failed"
            : "Payment status unknown",
    });
  } catch (error: unknown) {
    console.error("Error in verify-payment:", error);
    return errorResponse("An unexpected error occurred", 500);
  }
});
