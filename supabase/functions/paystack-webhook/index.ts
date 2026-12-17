/// <reference path="../deno.d.ts" />
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.56.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-paystack-signature",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
};

import { normalizeContentType, type RentalContentType } from "../_shared/rental.ts";
import { fetchPaystackTransaction, syncPaymentRecord } from "../_shared/paystack-sync.ts";
import { sendRentalUnlockedPush } from "../_shared/push.ts";
import { getExpectedRentalAmount } from "../_shared/rental-pricing.ts";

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

function buildContentFields(contentId: string, contentType: RentalContentType) {
  return {
    movie_id: contentType === "movie" ? contentId : null,
    season_id: contentType === "season" ? contentId : null,
    episode_id: contentType === "episode" ? contentId : null,
  };
}


async function verifyPaystackSignature(payload: string, signature: string): Promise<boolean> {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) {
    console.error("Paystack secret key not found");
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );

  const signatureBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  const computedSignature = Array.from(new Uint8Array(signatureBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const ok = computedSignature === signature;
  if (!ok) {
    // Help spot LIVE vs TEST key mismatches without leaking either value.
    console.warn(
      `[webhook] signature mismatch — expected(prefix=${computedSignature.slice(0, 6)}), received(prefix=${(signature || "").slice(0, 6)}), secretKind=${secret.startsWith("sk_live_") ? "live" : secret.startsWith("sk_test_") ? "test" : "unknown"}`,
    );
  }
  return ok;
}

async function loadRentalIntentByReference(supabase: ReturnType<typeof createClient>, reference: string) {
  const { data: byId, error: byIdError } = await supabase
    .from("rental_intents")
    .select("*")
    .eq("id", reference)
    .maybeSingle();

  if (!byIdError && byId) {
    return byId as RentalIntentRow;
  }

  const { data, error } = await supabase
    .from("rental_intents")
    .select("*")
    .or(`paystack_reference.eq.${reference},provider_reference.eq.${reference}`)
    .maybeSingle();

  if (error) {
    console.error("Rental intent lookup error:", error);
    return null;
  }

  return (data as RentalIntentRow | null) ?? null;
}

async function loadActiveRentalAccess(
  supabase: ReturnType<typeof createClient>,
  rentalIntentId: string,
  userId: string,
  contentId: string,
  contentType: RentalContentType,
): Promise<RentalAccessRow | null> {
  const now = new Date().toISOString();

  const baseQuery = () =>
    supabase
      .from("rental_access")
      .select("*")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .eq("status", "paid")
      .gt("expires_at", now)
      .order("expires_at", { ascending: false });

  const { data: byIntentRows, error: intentError } = await baseQuery()
    .eq("rental_intent_id", rentalIntentId)
    .limit(1);
  if (!intentError && byIntentRows?.[0]) {
    return byIntentRows[0] as RentalAccessRow;
  }

  const fields = buildContentFields(contentId, contentType);

  const { data: byContentRows, error: contentError } = await baseQuery()
    .or(
      [
        fields.movie_id ? `movie_id.eq.${fields.movie_id}` : null,
        fields.season_id ? `season_id.eq.${fields.season_id}` : null,
        fields.episode_id ? `episode_id.eq.${fields.episode_id}` : null,
      ]
        .filter(Boolean)
        .join(","),
    )
    .limit(1);

  if (!contentError && byContentRows?.[0]) {
    return byContentRows[0] as RentalAccessRow;
  }

  return null;
}

async function grantRentalAccess(
  supabase: ReturnType<typeof createClient>,
  rentalIntent: RentalIntentRow,
  paymentChannel: string,
  paidAmount: number,
) {
  const contentId = rentalIntent.movie_id || rentalIntent.season_id || rentalIntent.episode_id;
  if (!contentId) {
    throw new Error("Missing rental content id");
  }

  const existingAccess = await loadActiveRentalAccess(
    supabase,
    rentalIntent.id,
    rentalIntent.user_id,
    contentId,
    rentalIntent.rental_type,
  );

  if (existingAccess) {
    return existingAccess;
  }

  const { data: accessId, error } = await supabase.rpc("grant_rental_access", {
    p_user_id: rentalIntent.user_id,
    p_content_id: contentId,
    p_content_type: rentalIntent.rental_type,
    p_rental_type: rentalIntent.rental_type,
    p_expires_at: rentalIntent.expires_at || new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    p_rental_intent_id: rentalIntent.id,
    p_source: "rental",
    p_metadata: {
      ...(rentalIntent.metadata || {}),
      payment_channel: paymentChannel,
      paystack_status: "success",
      amount_paid: paidAmount,
    },
  });

  if (error) {
    console.error("Access grant error:", error);
    return null;
  }

  if (!accessId) return null;

  const { data, error: accessLookupError } = await supabase
    .from("rental_access")
    .select("*")
    .eq("id", accessId)
    .maybeSingle();

  if (accessLookupError || !data) {
    return null;
  }

  return data as RentalAccessRow;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Best-effort alerting: every webhook failure lands in public.payment_alerts
  // so staff can debug from the admin dashboard with full reference details.
  let alertClient: ReturnType<typeof createClient> | null = null;
  const logAlert = async (alert: {
    reason: string;
    message?: string;
    severity?: "warning" | "error" | "critical";
    userId?: string | null;
    rentalIntentId?: string | null;
    reference?: string | null;
    providerEventId?: string | null;
    detail?: Record<string, unknown>;
  }) => {
    try {
      const client =
        alertClient ??
        createClient(
          Deno.env.get("SUPABASE_URL") ?? "",
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
        );
      alertClient = client;
      console.error(`[webhook][alert] ${alert.reason}`, {
        reference: alert.reference,
        rental_intent_id: alert.rentalIntentId,
        provider_event_id: alert.providerEventId,
        message: alert.message,
      });
      await client.from("payment_alerts").insert({
        source: "paystack_webhook",
        severity: alert.severity ?? "error",
        reason: alert.reason,
        message: alert.message ?? null,
        user_id: alert.userId ?? null,
        rental_intent_id: alert.rentalIntentId ?? null,
        reference: alert.reference ?? null,
        provider_event_id: alert.providerEventId ?? null,
        detail: alert.detail ?? {},
      });
    } catch (err) {
      console.error("[webhook][alert] failed to record alert", err);
    }
  };

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );
    alertClient = supabase;

    console.log("[webhook] incoming request", {
      method: req.method,
      hasSignature: !!req.headers.get("x-paystack-signature"),
      userAgent: req.headers.get("user-agent") || "unknown",
    });

    const signature = req.headers.get("x-paystack-signature");
    if (!signature) {
      await logAlert({
        reason: "missing_signature",
        message: "Webhook request arrived without an x-paystack-signature header",
        severity: "warning",
        detail: { user_agent: req.headers.get("user-agent") || "unknown" },
      });
      return new Response(JSON.stringify({ error: "Missing Paystack signature" }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const body = await req.text();

    const isValid = await verifyPaystackSignature(body, signature);
    if (!isValid) {
      console.error("Invalid Paystack signature");
      let refFromBody: string | null = null;
      try {
        refFromBody = JSON.parse(body)?.data?.reference ?? null;
      } catch { /* ignore */ }
      await logAlert({
        reason: "invalid_signature",
        message: "HMAC signature mismatch — check that the live Paystack secret key is set",
        severity: "critical",
        reference: refFromBody,
      });
      return new Response(JSON.stringify({ error: "Invalid signature" }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const event = JSON.parse(body);
    console.log("Webhook event:", event.event, "Reference:", event.data?.reference);

    // ─────────────────────────────────────────────────────────────────
    // Strong idempotency guard: insert-first into webhook_events.
    // Unique (provider, provider_event_id) means a duplicate delivery
    // (Paystack retries the same event id, OR two callbacks share the
    // same event+reference key) short-circuits with 200 BEFORE any
    // side-effects run. This is the single entrypoint check for the
    // whole handler.
    // ─────────────────────────────────────────────────────────────────
    const providerEventId =
      (event.id != null && String(event.id)) ||
      `${event.event ?? "unknown"}:${event.data?.reference ?? crypto.randomUUID()}`;

    const { data: insertedEvent, error: insertEventError } = await supabase
      .from("webhook_events")
      .insert({
        provider: "paystack",
        provider_event_id: providerEventId,
        event_type: String(event.event ?? "unknown"),
        payload: event,
        processed_at: new Date().toISOString(),
      })
      .select("event_id")
      .maybeSingle();

    if (insertEventError) {
      // 23505 = unique_violation on (provider, provider_event_id) → duplicate delivery.
      const code = (insertEventError as { code?: string }).code;
      if (code === "23505") {
        console.log(
          `[webhook] duplicate delivery ignored: provider_event_id=${providerEventId}`,
        );
        return new Response(
          JSON.stringify({ received: true, duplicate: true, provider_event_id: providerEventId }),
          { headers: corsHeaders },
        );
      }
      // Non-duplicate insert error means the idempotency guard is unavailable.
      // Do not run side effects without the guard; let Paystack retry the event.
      console.error("[webhook] webhook_events idempotency insert failed:", insertEventError);
      await logAlert({
        reason: "idempotency_guard_failed",
        message: insertEventError.message,
        severity: "critical",
        reference: event.data?.reference ?? null,
        providerEventId: providerEventId,
        detail: { code: (insertEventError as { code?: string }).code ?? null },
      });
      return new Response(JSON.stringify({ error: "Webhook idempotency guard failed" }), {
        status: 500,
        headers: corsHeaders,
      });
    } else {
      console.log(
        `[webhook] recorded event ${insertedEvent?.event_id ?? "?"} (${providerEventId})`,
      );
    }

    if (event.event === "charge.success") {
      const paymentReference = event.data?.reference;
      const paymentChannel = event.data?.channel || "unknown";
      const paymentStatus = event.data?.status || "success";
      const paidAmount = Number(event.data?.amount || 0);

      if (!paymentReference) {
        await logAlert({
          reason: "missing_reference",
          message: "charge.success event had no payment reference",
          severity: "warning",
          providerEventId: providerEventId,
        });
        return new Response(JSON.stringify({ received: true, message: "Missing payment reference" }), {
          headers: corsHeaders,
        });
      }

      // Resolve rentals before syncing: an underpaid rental must never be
      // recorded as a completed payment or become eligible for access recovery.
      const rentalIntent = await loadRentalIntentByReference(supabase, paymentReference);
      const expectedAmount = rentalIntent ? getExpectedRentalAmount(rentalIntent) : 0;
      const amountMismatch = Boolean(rentalIntent && paidAmount < expectedAmount);

      await syncPaymentRecord(supabase, {
        reference: paymentReference,
        success: !amountMismatch,
        paidAmount,
        channel: paymentChannel,
        paystackStatus: paymentStatus,
        failureReason: amountMismatch ? "Paystack amount is below the rental amount due" : null,
        rawEvent: event.data ?? {},
      });

      if (!rentalIntent) {
        // Not a rental — likely a wallet top-up already handled by syncPaymentRecord.
        console.log("[webhook] no rental intent for reference (wallet/other):", paymentReference);
        return new Response(JSON.stringify({ received: true, message: "Payment synced" }), {
          headers: corsHeaders,
        });
      }

      if (amountMismatch) {
        console.log(`[Webhook Amount Check] Reference: ${paymentReference}`);
        console.log(`  - Paystack paid amount: ${paidAmount}`);
        console.log(`  - Rental amount due: ${expectedAmount}`);
        console.log(`  - Expected amount: ${expectedAmount}`);
        console.log(
          `  - Amount check result: ${paidAmount >= expectedAmount ? "PASS ✅" : "FAIL ❌"}`,
        );

        await supabase
          .from("rental_intents")
          .update({
            status: "failed",
            failed_at: new Date().toISOString(),
            metadata: {
              ...(rentalIntent.metadata || {}),
              error: "amount_mismatch",
              received_amount: paidAmount,
              expected_amount: expectedAmount,
            },
          })
          .eq("id", rentalIntent.id);

        await logAlert({
          reason: "amount_mismatch",
          message: `Paid ${paidAmount} kobo but intent expected ${expectedAmount} kobo`,
          severity: "critical",
          userId: rentalIntent.user_id,
          rentalIntentId: rentalIntent.id,
          reference: paymentReference,
          providerEventId: providerEventId,
          detail: { paid_amount: paidAmount, expected_amount: expectedAmount },
        });

        return new Response(JSON.stringify({ received: true, message: "Amount mismatch" }), {
          headers: corsHeaders,
        });
      }

      const now = new Date().toISOString();
      if (rentalIntent.status !== "paid") {
        const { error: intentUpdateError } = await supabase
          .from("rental_intents")
          .update({
            status: "paid",
            paid_at: now,
            paystack_reference: paymentReference,
            provider_reference: paymentReference,
            metadata: {
              ...(rentalIntent.metadata || {}),
              payment_channel: paymentChannel,
              paystack_status: paymentStatus,
              amount_paid: paidAmount,
              fees_charged: Math.max(paidAmount - expectedAmount, 0),
            },
          })
          .eq("id", rentalIntent.id);

        if (intentUpdateError) {
          console.error("Intent update error:", intentUpdateError);
          await logAlert({
            reason: "intent_update_failed",
            message: intentUpdateError.message,
            severity: "critical",
            userId: rentalIntent.user_id,
            rentalIntentId: rentalIntent.id,
            reference: paymentReference,
            providerEventId: providerEventId,
          });
          return new Response(
            JSON.stringify({
              received: true,
              message: "Payment verified but intent update failed",
            }),
            { headers: corsHeaders },
          );
        }
      }

      const contentId = rentalIntent.movie_id || rentalIntent.season_id || rentalIntent.episode_id;
      if (!contentId) {
        await logAlert({
          reason: "missing_content_id",
          message: "Rental intent has no movie/season/episode id",
          severity: "critical",
          userId: rentalIntent.user_id,
          rentalIntentId: rentalIntent.id,
          reference: paymentReference,
          providerEventId: providerEventId,
        });
        return new Response(JSON.stringify({ received: true, message: "Missing content id" }), {
          headers: corsHeaders,
        });
      }

      const activeAccess = await loadActiveRentalAccess(
        supabase,
        rentalIntent.id,
        rentalIntent.user_id,
        contentId,
        rentalIntent.rental_type,
      );

      if (activeAccess) {
        console.log(
          `✅ Payment confirmed and rental access already exists: intent_id=${rentalIntent.id}, access_id=${activeAccess.id}, channel=${paymentChannel}`,
        );

        await sendRentalUnlockedPush(supabase, {
          userId: rentalIntent.user_id,
          rentalIntentId: rentalIntent.id,
          contentId,
          contentType: rentalIntent.rental_type,
          expiresAt: activeAccess.expires_at,
          rentalAccessId: activeAccess.id,
        });

        return new Response(
          JSON.stringify({
            received: true,
            message: "Rental already activated",
            rental_intent_id: rentalIntent.id,
            rental_access_id: activeAccess.id,
            channel: paymentChannel,
          }),
          { headers: corsHeaders },
        );
      }

      const accessRow = await grantRentalAccess(supabase, rentalIntent, paymentChannel, paidAmount);
      if (!accessRow) {
        console.error("Access grant failed for intent:", rentalIntent.id);
        await logAlert({
          reason: "access_grant_failed",
          message: "Payment confirmed but rental access could not be granted",
          severity: "critical",
          userId: rentalIntent.user_id,
          rentalIntentId: rentalIntent.id,
          reference: paymentReference,
          providerEventId: providerEventId,
          detail: { rental_type: rentalIntent.rental_type, content_id: contentId },
        });
        return new Response(
          JSON.stringify({
            received: true,
            message: "Payment confirmed but access grant failed",
          }),
          { headers: corsHeaders },
        );
      }

      // PHASE 7: LEGACY CLEANUP
      // Do NOT mirror to legacy `rentals` table anymore.
      // All access grants now go to canonical rental_access table.
      // Legacy table is read-only for backward compatibility during deprecation window.
      console.log(
        `✅ Payment confirmed and rental access granted: intent_id=${rentalIntent.id}, access_id=${accessRow.id}, channel=${paymentChannel}, (skipped legacy rental mirror)`
      );

      await sendRentalUnlockedPush(supabase, {
        userId: rentalIntent.user_id,
        rentalIntentId: rentalIntent.id,
        contentId,
        contentType: rentalIntent.rental_type,
        expiresAt: accessRow.expires_at,
        rentalAccessId: accessRow.id,
      });

      return new Response(
        JSON.stringify({
          received: true,
          message: "Rental activated",
          rental_intent_id: rentalIntent.id,
          rental_access_id: accessRow.id,
          channel: paymentChannel,
        }),
        { headers: corsHeaders },
      );
    }

    if (event.event === "charge.dispute.create") {
      console.warn("Charge dispute created:", event.data?.reference);

      const paymentReference = event.data?.reference;
      if (!paymentReference) {
        return new Response(JSON.stringify({ received: true }), { headers: corsHeaders });
      }

      const rentalIntent = await loadRentalIntentByReference(supabase, paymentReference);
      if (rentalIntent) {
        await supabase
          .from("rental_intents")
          .update({
            metadata: {
              ...(rentalIntent.metadata || {}),
              dispute_status: "disputed",
              dispute_reason: event.data?.reason,
              dispute_amount: event.data?.amount,
            },
          })
          .eq("id", rentalIntent.id);

        console.warn(
          `[webhook] dispute revoking rental access: intent_id=${rentalIntent.id}, reference=${paymentReference}`,
        );
        await supabase
          .from("rental_access")
          .update({
            revoked_at: new Date().toISOString(),
            status: "failed",
          })
          .eq("rental_intent_id", rentalIntent.id)
          .is("revoked_at", null);
      }

      return new Response(JSON.stringify({ received: true }), {
        headers: corsHeaders,
      });
    }

    if (event.event === "charge.failed") {
      console.warn("Charge failed event:", event.data?.reference);

      const paymentReference = event.data?.reference;
      if (!paymentReference) {
        return new Response(JSON.stringify({ received: true }), { headers: corsHeaders });
      }

      // Mirror failure into payments table for admin visibility.
      await syncPaymentRecord(supabase, {
        reference: paymentReference,
        success: false,
        paidAmount: Number(event.data?.amount || 0),
        channel: event.data?.channel || "unknown",
        paystackStatus: event.data?.status || "failed",
        failureReason: event.data?.failure_reason || event.data?.failure_message || "Charge failed",
        rawEvent: event.data ?? {},
      });

      const rentalIntent = await loadRentalIntentByReference(supabase, paymentReference);
      if (rentalIntent && rentalIntent.status === "pending") {
        await supabase
          .from("rental_intents")
          .update({
            status: "failed",
            failed_at: new Date().toISOString(),
            metadata: {
              ...(rentalIntent.metadata || {}),
              failure_reason: event.data?.failure_reason || "Unknown",
              failure_message: event.data?.failure_message || "",
            },
          })
          .eq("id", rentalIntent.id);
      }

      return new Response(JSON.stringify({ received: true }), {
        headers: corsHeaders,
      });
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: corsHeaders,
    });
  } catch (error) {
    console.error("Webhook error:", error);
    await logAlert({
      reason: "unhandled_exception",
      message: error instanceof Error ? error.message : String(error),
      severity: "critical",
      detail: { stack: error instanceof Error ? error.stack ?? null : null },
    });
    return new Response(JSON.stringify({ error: "Webhook processing failed" }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
