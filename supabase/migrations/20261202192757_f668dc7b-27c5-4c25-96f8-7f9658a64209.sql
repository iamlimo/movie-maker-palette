-- Pin the selected SECURITY DEFINER functions to trusted schemas.
ALTER FUNCTION public.map_content_to_creator(uuid, text, uuid) SET search_path = public, extensions;
ALTER FUNCTION public.ensure_wallet_for_user(uuid) SET search_path = public, extensions;
ALTER FUNCTION public.debit_wallet(uuid, bigint, text, text, text, jsonb, uuid, uuid) SET search_path = public, extensions;
ALTER FUNCTION public.handle_new_user_onboarding() SET search_path = public, extensions;
ALTER FUNCTION public.process_successful_rental() SET search_path = public, extensions;
ALTER FUNCTION public.verify_playback_authorization(uuid, uuid, uuid) SET search_path = public, extensions;
ALTER FUNCTION public.handle_auto_unlock_season() SET search_path = public, extensions;

-- Bind role lookups to the requesting user. Trusted server functions may inspect
-- other users; browser callers may only inspect their own role.
CREATE OR REPLACE FUNCTION public.get_user_role(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_role_name text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN NULL;
  END IF;

  SELECT r.name INTO v_role_name
  FROM public.user_roles ur
  JOIN public.roles r ON ur.role_id = r.id
  WHERE ur.user_id = p_user_id
  LIMIT 1;

  RETURN COALESCE(v_role_name, 'user');
END;
$function$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
  SELECT CASE
    WHEN auth.role() = 'service_role'
      OR (auth.uid() IS NOT NULL AND _user_id = auth.uid())
    THEN EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id AND role = _role
    )
    ELSE false
  END;
$function$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
  SELECT CASE
    WHEN auth.role() = 'service_role'
      OR (auth.uid() IS NOT NULL AND _user_id = auth.uid())
    THEN EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id
        AND role IN ('super_admin', 'admin', 'support', 'sales', 'accounting')
    )
    ELSE false
  END;
$function$;

CREATE OR REPLACE FUNCTION public.is_super_admin(user_uuid uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR user_uuid IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = user_uuid AND role = 'super_admin'::public.app_role
  );
END;
$function$;

-- These user-scoped functions remain usable by the app, but cannot inspect a
-- different account when called with a browser token.
CREATE OR REPLACE FUNCTION public.calculate_season_upgrade_price(p_user_id uuid, p_season_id uuid)
RETURNS TABLE(eligible_spend bigint, upgrade_price bigint, full_price bigint, qualifies boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_spent bigint;
  v_full bigint;
  v_has_active boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Cannot inspect another user’s season rental';
  END IF;

  SELECT COALESCE(SUM(amount_paid), 0) INTO v_spent
  FROM public.rental_credits
  WHERE user_id = p_user_id
    AND season_id = p_season_id
    AND rental_date >= now() - INTERVAL '7 days';

  SELECT COALESCE(price::bigint, 120000) INTO v_full
  FROM public.seasons WHERE id = p_season_id;

  SELECT EXISTS(
    SELECT 1 FROM public.rental_access
    WHERE user_id = p_user_id
      AND season_id = p_season_id
      AND revoked_at IS NULL
      AND status = 'paid'
      AND expires_at > now()
  ) INTO v_has_active;

  eligible_spend := v_spent;
  full_price := v_full;
  upgrade_price := GREATEST(120000 - v_spent, 0);
  qualifies := v_spent > 0 AND NOT v_has_active;
  RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION public.check_existing_rental(
  p_user_id uuid,
  p_content_id uuid,
  p_content_type public.content_type
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.rentals
    WHERE user_id = p_user_id
      AND content_id = p_content_id
      AND content_type = p_content_type
      AND status = 'active'
      AND expiration_date > NOW()
  );
END;
$function$;

-- Remove direct browser access to privileged wallet/rental operations. Edge
-- functions and trusted server-side RPCs continue to use service_role.
REVOKE ALL ON FUNCTION public.process_wallet_transaction(uuid, numeric, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_wallet_transaction(uuid, numeric, text, text, uuid, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.process_wallet_rental_payment(uuid, uuid, text, bigint, timestamptz, jsonb, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_wallet_rental_payment(uuid, uuid, text, bigint, timestamptz, jsonb, text, bigint, text) TO service_role;
REVOKE ALL ON FUNCTION public.grant_rental_access(uuid, uuid, text, text, timestamptz, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_rental_access(uuid, uuid, text, text, timestamptz, uuid, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.credit_wallet(uuid, bigint, text, text, text, jsonb, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet(uuid, bigint, text, text, text, jsonb, uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.debit_wallet(uuid, bigint, text, text, text, jsonb, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.debit_wallet(uuid, bigint, text, text, text, jsonb, uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.ensure_wallet_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_wallet_for_user(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.grant_signup_bonus(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_signup_bonus(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.sync_user_watch_hour_totals(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_user_watch_hour_totals(uuid) TO service_role;

-- Preserve the app's own-user queries and the staff-only manual watch reward UI.
REVOKE ALL ON FUNCTION public.calculate_season_upgrade_price(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calculate_season_upgrade_price(uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.check_existing_rental(uuid, uuid, public.content_type) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_existing_rental(uuid, uuid, public.content_type) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_watch_hour_session(uuid, text, text, bigint, bigint, uuid, text, uuid, text, uuid, integer, uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_watch_hour_session(uuid, text, text, bigint, bigint, uuid, text, uuid, text, uuid, integer, uuid, integer, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.credit_user_watch_hours(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.credit_user_watch_hours(uuid, uuid, text) TO authenticated, service_role;

-- Enforce the policies already attached to support, email, and rental audit data.
ALTER TABLE public.rental_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rental_audit_log, public.payment_audit_log, public.tickets, public.ticket_comments, public.ticket_templates, public.email_logs FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rental_audit_log TO authenticated;
GRANT SELECT ON public.payment_audit_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tickets, public.ticket_comments, public.ticket_templates, public.email_logs TO authenticated;
GRANT ALL ON public.rental_audit_log, public.payment_audit_log, public.tickets, public.ticket_comments, public.ticket_templates, public.email_logs TO service_role;

DROP POLICY IF EXISTS payment_audit_log_staff_select ON public.payment_audit_log;
CREATE POLICY payment_audit_log_staff_select
ON public.payment_audit_log
FOR SELECT TO authenticated
USING (public.has_any_role((SELECT auth.uid()), ARRAY['super_admin', 'admin', 'accounting']::public.app_role[]));

-- Audit inserts must be attributable to the signed-in actor.
DROP POLICY IF EXISTS "Allow log insertion" ON public.compliance_audit_logs;
CREATE POLICY "Allow log insertion"
ON public.compliance_audit_logs
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.compliance_audit_logs FROM anon, PUBLIC;
GRANT SELECT, INSERT ON public.compliance_audit_logs TO authenticated;
GRANT ALL ON public.compliance_audit_logs TO service_role;

-- Keep anonymous careers applications usable while restricting inserted fields
-- and requiring an active listing and a correctly scoped private resume path.
DROP POLICY IF EXISTS job_applications_public_insert ON public.job_applications;
CREATE POLICY job_applications_public_insert
ON public.job_applications
FOR INSERT TO anon, authenticated
WITH CHECK (
  status = 'new'
  AND notes IS NULL
  AND char_length(full_name) BETWEEN 2 AND 100
  AND char_length(email) BETWEEN 3 AND 255
  AND char_length(COALESCE(phone, '')) <= 20
  AND char_length(COALESCE(cover_letter, '')) <= 5000
  AND char_length(COALESCE(portfolio_url, '')) <= 500
  AND char_length(COALESCE(linkedin_url, '')) <= 500
  AND (years_of_experience IS NULL OR years_of_experience BETWEEN 0 AND 50)
  AND resume_url LIKE 'resumes/' || job_listing_id::text || '/%'
  AND EXISTS (
    SELECT 1 FROM public.job_listings jl
    WHERE jl.id = job_listing_id AND jl.status = 'active'
  )
);
REVOKE ALL ON public.job_applications FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.job_applications TO authenticated;
GRANT INSERT (job_listing_id, full_name, email, phone, cover_letter, resume_url, portfolio_url, linkedin_url, years_of_experience) ON public.job_applications TO anon, authenticated;
GRANT ALL ON public.job_applications TO service_role;

-- Limit public resume uploads to a single active job folder and supported formats.
DROP POLICY IF EXISTS "Anyone can upload resumes" ON storage.objects;
CREATE POLICY "Applicants can upload resumes for active listings"
ON storage.objects
FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'resumes'
  AND cardinality(storage.foldername(name)) = 1
  AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  AND lower(name) ~ '\.(pdf|doc|docx)$'
  AND EXISTS (
    SELECT 1 FROM public.job_listings jl
    WHERE jl.id::text = (storage.foldername(name))[1]
      AND jl.status = 'active'
  )
);
