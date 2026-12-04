DROP POLICY IF EXISTS rental_audit_log_staff_all ON public.rental_audit_log;
CREATE POLICY rental_audit_log_staff_all
ON public.rental_audit_log
FOR ALL TO authenticated
USING (public.is_staff((SELECT auth.uid())))
WITH CHECK (public.is_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS email_logs_staff_all ON public.email_logs;
CREATE POLICY email_logs_staff_all
ON public.email_logs
FOR ALL TO authenticated
USING (public.is_staff((SELECT auth.uid())))
WITH CHECK (public.is_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS ticket_templates_staff_all ON public.ticket_templates;
CREATE POLICY ticket_templates_staff_all
ON public.ticket_templates
FOR ALL TO authenticated
USING (public.is_staff((SELECT auth.uid())))
WITH CHECK (public.is_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS tickets_owner_select ON public.tickets;
CREATE POLICY tickets_owner_select
ON public.tickets
FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  OR created_by = (SELECT auth.uid())
  OR public.is_staff((SELECT auth.uid()))
);

DROP POLICY IF EXISTS tickets_staff_write ON public.tickets;
CREATE POLICY tickets_staff_write
ON public.tickets
FOR ALL TO authenticated
USING (public.is_staff((SELECT auth.uid())))
WITH CHECK (public.is_staff((SELECT auth.uid())));
