-- Persist the server-calculated VAT and gross charge separately from the rental
-- subtotal. rental_intents.price remains the VAT-exclusive amount used for
-- referral and episode-credit calculations.
ALTER TABLE public.rental_intents
  ADD COLUMN IF NOT EXISTS vat_amount bigint,
  ADD COLUMN IF NOT EXISTS amount_due bigint;

UPDATE public.rental_intents
SET vat_amount = COALESCE(vat_amount, 0),
    amount_due = COALESCE(amount_due, price)
WHERE vat_amount IS NULL OR amount_due IS NULL;

ALTER TABLE public.rental_intents
  ALTER COLUMN vat_amount SET DEFAULT 0,
  ALTER COLUMN vat_amount SET NOT NULL,
  ALTER COLUMN amount_due SET DEFAULT 0,
  ALTER COLUMN amount_due SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rental_intents_vat_amount_nonnegative'
      AND conrelid = 'public.rental_intents'::regclass
  ) THEN
    ALTER TABLE public.rental_intents
      ADD CONSTRAINT rental_intents_vat_amount_nonnegative CHECK (vat_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rental_intents_amount_due_nonnegative'
      AND conrelid = 'public.rental_intents'::regclass
  ) THEN
    ALTER TABLE public.rental_intents
      ADD CONSTRAINT rental_intents_amount_due_nonnegative CHECK (amount_due >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rental_intents_amount_due_matches_breakdown'
      AND conrelid = 'public.rental_intents'::regclass
  ) THEN
    ALTER TABLE public.rental_intents
      ADD CONSTRAINT rental_intents_amount_due_matches_breakdown
      CHECK (amount_due = price + vat_amount);
  END IF;
END;
$$;

-- Keep the existing RPC argument order/contract available to old callers only
-- as a fail-closed guard: they must not be able to create a rental without VAT.
CREATE OR REPLACE FUNCTION public.process_wallet_rental_payment(
  p_user_id uuid,
  p_content_id uuid,
  p_content_type text,
  p_final_price bigint,
  p_expires_at timestamptz,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_referral_code text DEFAULT NULL,
  p_discount_amount bigint DEFAULT 0,
  p_provider_reference text DEFAULT NULL
)
RETURNS TABLE (
  rental_intent_id uuid,
  rental_access_id uuid,
  wallet_balance numeric,
  final_price bigint,
  discount_amount bigint,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'VAT-aware wallet rental RPC required; retry with the updated payment service'
    USING ERRCODE = '0A000';
END;
$$;

CREATE OR REPLACE FUNCTION public.process_wallet_rental_payment(
  p_user_id uuid,
  p_content_id uuid,
  p_content_type text,
  p_final_price bigint,
  p_vat_amount bigint,
  p_expires_at timestamptz,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_referral_code text DEFAULT NULL,
  p_discount_amount bigint DEFAULT 0,
  p_provider_reference text DEFAULT NULL
)
RETURNS TABLE (
  rental_intent_id uuid,
  rental_access_id uuid,
  wallet_balance numeric,
  final_price bigint,
  discount_amount bigint,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_content_type text := lower(trim(p_content_type));
  v_wallet_id uuid;
  v_wallet_balance numeric;
  v_existing_access_id uuid;
  v_existing_intent_id uuid;
  v_intent_id uuid;
  v_access_id uuid;
  v_now timestamptz := now();
  v_metadata jsonb := COALESCE(p_metadata, '{}'::jsonb);
  v_amount_due bigint;
BEGIN
  IF v_content_type NOT IN ('movie', 'season', 'episode') THEN
    RAISE EXCEPTION 'Invalid content type: %', p_content_type
      USING ERRCODE = '22023';
  END IF;

  IF p_final_price < 0 OR p_vat_amount < 0 THEN
    RAISE EXCEPTION 'Rental subtotal and VAT cannot be negative'
      USING ERRCODE = '22023';
  END IF;

  v_amount_due := p_final_price + p_vat_amount;

  SELECT w.wallet_id, COALESCE(w.balance, 0)
    INTO v_wallet_id, v_wallet_balance
  FROM public.wallets w
  WHERE w.user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_id IS NULL THEN
    RAISE EXCEPTION 'Wallet not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT ra.id, ra.rental_intent_id
    INTO v_existing_access_id, v_existing_intent_id
  FROM public.rental_access ra
  WHERE ra.user_id = p_user_id
    AND ra.status = 'paid'
    AND ra.revoked_at IS NULL
    AND ra.expires_at > v_now
    AND (
      (v_content_type = 'movie' AND ra.movie_id = p_content_id) OR
      (v_content_type = 'season' AND ra.season_id = p_content_id) OR
      (v_content_type = 'episode' AND ra.episode_id = p_content_id)
    )
  ORDER BY ra.expires_at DESC
  LIMIT 1;

  IF v_existing_access_id IS NOT NULL THEN
    rental_intent_id := v_existing_intent_id;
    rental_access_id := v_existing_access_id;
    wallet_balance := v_wallet_balance;
    final_price := p_final_price;
    discount_amount := COALESCE(p_discount_amount, 0);
    expires_at := p_expires_at;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_wallet_balance < v_amount_due THEN
    RAISE EXCEPTION 'Insufficient wallet balance'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.wallets
  SET balance = COALESCE(balance, 0) - v_amount_due,
      updated_at = v_now
  WHERE wallet_id = v_wallet_id
  RETURNING balance INTO v_wallet_balance;

  INSERT INTO public.rental_intents (
    user_id,
    movie_id,
    season_id,
    episode_id,
    rental_type,
    price,
    vat_amount,
    amount_due,
    currency,
    payment_method,
    status,
    referral_code,
    discount_amount,
    provider_reference,
    paystack_reference,
    metadata,
    expires_at,
    paid_at
  )
  VALUES (
    p_user_id,
    CASE WHEN v_content_type = 'movie' THEN p_content_id ELSE NULL END,
    CASE WHEN v_content_type = 'season' THEN p_content_id ELSE NULL END,
    CASE WHEN v_content_type = 'episode' THEN p_content_id ELSE NULL END,
    v_content_type,
    p_final_price,
    p_vat_amount,
    v_amount_due,
    'NGN',
    'wallet',
    'paid',
    NULLIF(upper(trim(COALESCE(p_referral_code, ''))), ''),
    COALESCE(p_discount_amount, 0),
    p_provider_reference,
    p_provider_reference,
    v_metadata || jsonb_build_object(
      'payment_method', 'wallet',
      'payment_channel', 'wallet',
      'subtotal_amount', p_final_price,
      'vat_rate', 0.075,
      'vat_amount', p_vat_amount,
      'amount_due', v_amount_due,
      'amount_paid', v_amount_due
    ),
    p_expires_at,
    v_now
  )
  RETURNING id INTO v_intent_id;

  v_access_id := public.grant_rental_access(
    p_user_id,
    p_content_id,
    v_content_type,
    v_content_type,
    p_expires_at,
    v_intent_id,
    'rental',
    v_metadata || jsonb_build_object(
      'payment_method', 'wallet',
      'payment_channel', 'wallet',
      'amount_paid', v_amount_due,
      'rental_intent_id', v_intent_id
    )
  );

  IF v_access_id IS NULL THEN
    RAISE EXCEPTION 'Failed to grant rental access'
      USING ERRCODE = 'P0001';
  END IF;

  rental_intent_id := v_intent_id;
  rental_access_id := v_access_id;
  wallet_balance := v_wallet_balance;
  final_price := p_final_price;
  discount_amount := COALESCE(p_discount_amount, 0);
  expires_at := p_expires_at;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.process_wallet_rental_payment(
  uuid, uuid, text, bigint, timestamptz, jsonb, text, bigint, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_wallet_rental_payment(
  uuid, uuid, text, bigint, timestamptz, jsonb, text, bigint, text
) TO service_role;

REVOKE ALL ON FUNCTION public.process_wallet_rental_payment(
  uuid, uuid, text, bigint, bigint, timestamptz, jsonb, text, bigint, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_wallet_rental_payment(
  uuid, uuid, text, bigint, bigint, timestamptz, jsonb, text, bigint, text
) TO service_role;
