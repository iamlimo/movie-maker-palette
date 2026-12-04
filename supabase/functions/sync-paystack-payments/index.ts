import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

const PAYSTACK_API_URL = 'https://api.paystack.co';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const paystackKey = Deno.env.get('PAYSTACK_SECRET_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!paystackKey || !supabaseUrl || !supabaseServiceKey) {
      console.error('Payment sync is missing server configuration');
      return new Response(JSON.stringify({ error: 'Payment sync is unavailable' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      });
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const authorization = req.headers.get('authorization');
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      });
    }

    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      });
    }

    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', authData.user.id);
    const staffRoles = new Set(['super_admin', 'admin', 'support', 'sales', 'accounting']);
    const isStaff = (roleRows ?? []).some((row) => staffRoles.has(row.role));

    let requestBody: { action?: string; rentalPaymentId?: string };
    try {
      requestBody = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid request body' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      });
    }
    const { action, rentalPaymentId } = requestBody;

    let result = {
      synced: 0,
      anomalies_detected: 0,
      errors: [] as string[],
    };

    if (action === 'verify_single' && rentalPaymentId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rentalPaymentId)) {
        return new Response(JSON.stringify({ error: 'Invalid payment identifier' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400,
        });
      }

      let paymentQuery = supabase
        .from('rental_payments')
        .select('*')
        .eq('id', rentalPaymentId);
      if (!isStaff) paymentQuery = paymentQuery.eq('user_id', authData.user.id);
      const { data: payment, error } = await paymentQuery.maybeSingle();

      if (error || !payment) {
        return new Response(JSON.stringify({ error: 'Payment not found' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 404,
        });
      }

      const transaction = await fetchPaystackTransaction(
        payment.paystack_reference,
        paystackKey
      );
      const anomalies = await detectAnomalies(payment, transaction);

      // Update payment status if Paystack confirms success
      if (
        transaction.status === true &&
        transaction.data.status === 'success' &&
        payment.payment_status !== 'completed'
      ) {
        await supabase
          .from('rental_payments')
          .update({
            payment_status: 'completed',
            metadata: transaction.data,
          })
          .eq('id', rentalPaymentId);

        result.synced = 1;
      }

      // Store any detected anomalies
      if (anomalies.length > 0) {
        await supabase.from('payment_anomalies').insert(
          anomalies.map(anomaly => ({
            rental_payment_id: rentalPaymentId,
            paystack_reference: payment.paystack_reference,
            anomaly_type: anomaly.type,
            severity: anomaly.severity,
            message: anomaly.message,
            paystack_data: transaction.data,
          }))
        );

        result.anomalies_detected = anomalies.length;
      }
    } else if (action === 'sync_all' && isStaff) {
      // Sync all pending payments (max 100 at a time)
      const { data: pendingPayments, error } = await supabase
        .from('rental_payments')
        .select('*')
        .or('payment_status.eq.pending,payment_status.eq.failed')
        .limit(100);

      if (error) throw error;

      for (const payment of pendingPayments) {
        try {
          const transaction = await fetchPaystackTransaction(
            payment.paystack_reference,
            paystackKey
          );
          const anomalies = await detectAnomalies(payment, transaction);

          // Update payment status if Paystack confirms success
          if (
            transaction.status === true &&
            transaction.data.status === 'success' &&
            payment.payment_status !== 'completed'
          ) {
            await supabase
              .from('rental_payments')
              .update({
                payment_status: 'completed',
                metadata: transaction.data,
              })
              .eq('id', payment.id);

            result.synced++;
          }

          // Store detected anomalies
          if (anomalies.length > 0) {
            const insertData = anomalies.map(anomaly => ({
              rental_payment_id: payment.id,
              paystack_reference: payment.paystack_reference,
              anomaly_type: anomaly.type,
              severity: anomaly.severity,
              message: anomaly.message,
              paystack_data: transaction.data,
            }));

            const { error: insertError } = await supabase
              .from('payment_anomalies')
              .insert(insertData);

            if (!insertError) {
              result.anomalies_detected += anomalies.length;
            }
          }
        } catch (error) {
          result.errors.push(
            `Failed to sync payment ${payment.id}: ${error.message}`
          );
        }
      }
    } else if (action === 'sync_all') {
      return new Response(JSON.stringify({ error: 'Staff access required' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 403,
      });
    } else {
      return new Response(JSON.stringify({ error: 'Invalid action' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      });
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error) {
    console.error('Payment sync failed:', error);
    return new Response(
      JSON.stringify({
        error: 'Unable to sync payment records',
        synced: 0,
        anomalies_detected: 0,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});

async function fetchPaystackTransaction(reference: string, key: string) {
  const response = await fetch(
    `${PAYSTACK_API_URL}/transaction/verify/${reference}`,
    {
      headers: {
        Authorization: `Bearer ${key}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Paystack API error: ${response.statusText}`);
  }

  return response.json();
}

interface AnomalyDetail {
  type: string;
  severity: 'warning' | 'critical';
  message: string;
}

async function detectAnomalies(
  rentalPayment: any,
  paystackData: any
): Promise<AnomalyDetail[]> {
  const anomalies: AnomalyDetail[] = [];

  if (!paystackData.status || !paystackData.data) {
    return anomalies;
  }

  const transaction = paystackData.data;

  // Check for disputes
  if (transaction.disputes && transaction.disputes.length > 0) {
    anomalies.push({
      type: 'dispute',
      severity: 'critical',
      message: `Payment has ${transaction.disputes.length} dispute(s)`,
    });
  }

  // Check for refunds
  if (transaction.status === 'refunded' || transaction.amount_refunded > 0) {
    anomalies.push({
      type: 'refund',
      severity: 'warning',
      message: `Payment refunded: ₦${(transaction.amount_refunded / 100).toFixed(2)}`,
    });
  }

  // Check for partial payments
  if (transaction.amount_refunded > 0 && transaction.amount > transaction.amount_refunded) {
    anomalies.push({
      type: 'partial_payment',
      severity: 'warning',
      message: `Partial payment: ₦${((transaction.amount - transaction.amount_refunded) / 100).toFixed(2)} retained`,
    });
  }

  // Check for amount mismatch
  if (rentalPayment.amount && transaction.amount !== rentalPayment.amount * 100) {
    anomalies.push({
      type: 'amount_mismatch',
      severity: 'critical',
      message: `Amount mismatch: Expected ₦${(rentalPayment.amount).toFixed(2)}, got ₦${(transaction.amount / 100).toFixed(2)}`,
    });
  }

  // Check for status mismatch
  const rentalStatus = rentalPayment.payment_status;
  const paystackStatus = transaction.status === 'success' ? 'completed' : 'failed';

  if (rentalStatus && rentalStatus !== paystackStatus) {
    anomalies.push({
      type: 'status_mismatch',
      severity: 'warning',
      message: `Status mismatch: DB shows ${rentalStatus}, Paystack shows ${paystackStatus}`,
    });
  }

  return anomalies;
}
