-- Admin portal hardening.
--
-- 1. Stop granting the admin role from signup emails.
-- 2. Admin scopes (super, operations, finance, support, content) layered on top of
--    the existing admin role. Existing admin RLS stays authoritative; scopes only
--    narrow what an admin can do in the functions and tables named below.
--    An admin with no admin_scopes row keeps full access, so nobody is locked out.
-- 3. Server-side audit of admin status changes into admin_actions.
-- 4. Work-queue assignments.
-- 5. One-call dashboard summary and global search for the admin console.

-- ---------------------------------------------------------------------------
-- 1. No admin role from signup emails
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS on_admin_user_created ON auth.users;

CREATE OR REPLACE FUNCTION public.handle_admin_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Admin access is granted only by an existing super admin (admin_grant_admin).
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Admin scopes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_scopes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  scopes text[] NOT NULL
    CHECK (
      cardinality(scopes) > 0
      AND scopes <@ ARRAY['super','operations','finance','support','content']::text[]
    ),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.admin_scopes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_scopes FROM anon, authenticated;
GRANT ALL ON public.admin_scopes TO service_role;

CREATE OR REPLACE FUNCTION public.admin_effective_scopes(p_user_id uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN p_user_id IS NULL OR NOT public.has_role(p_user_id, 'admin'::app_role) THEN NULL
    ELSE coalesce(
      (SELECT s.scopes FROM public.admin_scopes s WHERE s.user_id = p_user_id),
      ARRAY['super']::text[]
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.admin_user_has_scope(p_user_id uuid, p_scope text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(
    'super' = ANY(public.admin_effective_scopes(p_user_id))
      OR p_scope = ANY(public.admin_effective_scopes(p_user_id)),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_has_scope(p_scope text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.admin_user_has_scope(auth.uid(), p_scope);
$$;

CREATE OR REPLACE FUNCTION public.admin_my_scopes()
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.admin_effective_scopes(auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.admin_require_scope(p_scope text)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.admin_has_scope(p_scope) THEN
    RAISE EXCEPTION 'Your admin role does not allow this action (needs %).', p_scope
      USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_count_supers(p_excluding uuid DEFAULT NULL)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT count(*)::int
  FROM public.user_roles ur
  WHERE ur.role = 'admin'::app_role
    AND (p_excluding IS NULL OR ur.user_id <> p_excluding)
    AND 'super' = ANY(public.admin_effective_scopes(ur.user_id));
$$;

CREATE OR REPLACE FUNCTION public.admin_list_team()
RETURNS TABLE (
  user_id uuid,
  email text,
  full_name text,
  scopes text[],
  granted_at timestamptz,
  last_sign_in_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT ur.user_id,
         coalesce(p.email, u.email)::text,
         p.full_name::text,
         public.admin_effective_scopes(ur.user_id),
         ur.created_at,
         u.last_sign_in_at
  FROM public.user_roles ur
  LEFT JOIN public.profiles p ON p.id = ur.user_id
  LEFT JOIN auth.users u ON u.id = ur.user_id
  WHERE ur.role = 'admin'::app_role
  ORDER BY ur.created_at NULLS LAST;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_normalize_scopes(p_scopes text[])
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
DECLARE
  v_scopes text[];
BEGIN
  SELECT array_agg(DISTINCT s ORDER BY s) INTO v_scopes
  FROM unnest(coalesce(p_scopes, ARRAY[]::text[])) AS s
  WHERE s IS NOT NULL AND btrim(s) <> '';

  IF v_scopes IS NULL OR cardinality(v_scopes) = 0 THEN
    RAISE EXCEPTION 'Choose at least one admin role.' USING ERRCODE = '22023';
  END IF;
  IF NOT v_scopes <@ ARRAY['super','operations','finance','support','content']::text[] THEN
    RAISE EXCEPTION 'Unknown admin role.' USING ERRCODE = '22023';
  END IF;
  RETURN v_scopes;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_grant_admin(p_email text, p_scopes text[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_target uuid;
  v_scopes text[];
BEGIN
  PERFORM public.admin_require_scope('super');
  v_scopes := public.admin_normalize_scopes(p_scopes);

  SELECT u.id INTO v_target
  FROM auth.users u
  WHERE lower(u.email) = lower(btrim(coalesce(p_email, '')))
    AND u.email_confirmed_at IS NOT NULL
  LIMIT 1;

  IF v_target IS NULL THEN
    RAISE EXCEPTION 'No confirmed account uses that email. Ask the person to sign up and confirm their email first.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Changing an existing admin's roles goes through admin_set_scopes, which keeps
  -- at least one super admin; granting must never bypass that.
  IF public.has_role(v_target, 'admin'::app_role) THEN
    RAISE EXCEPTION 'That person is already an admin. Use Edit roles to change what they can do.'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_target, 'admin'::app_role)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.admin_scopes (user_id, scopes, updated_at, updated_by)
  VALUES (v_target, v_scopes, now(), v_actor)
  ON CONFLICT (user_id) DO UPDATE
    SET scopes = EXCLUDED.scopes, updated_at = now(), updated_by = v_actor;

  INSERT INTO public.admin_actions (admin_id, target_type, target_id, action, metadata)
  VALUES (v_actor, 'admin_team', v_target, 'grant_admin', jsonb_build_object('scopes', v_scopes));

  RETURN v_target;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_scopes(p_user_id uuid, p_scopes text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_scopes text[];
BEGIN
  PERFORM public.admin_require_scope('super');
  v_scopes := public.admin_normalize_scopes(p_scopes);

  IF NOT public.has_role(p_user_id, 'admin'::app_role) THEN
    RAISE EXCEPTION 'That account is not an admin.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT ('super' = ANY(v_scopes)) AND public.admin_count_supers(p_user_id) = 0 THEN
    RAISE EXCEPTION 'Keep at least one super admin.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.admin_scopes (user_id, scopes, updated_at, updated_by)
  VALUES (p_user_id, v_scopes, now(), v_actor)
  ON CONFLICT (user_id) DO UPDATE
    SET scopes = EXCLUDED.scopes, updated_at = now(), updated_by = v_actor;

  INSERT INTO public.admin_actions (admin_id, target_type, target_id, action, metadata)
  VALUES (v_actor, 'admin_team', p_user_id, 'set_scopes', jsonb_build_object('scopes', v_scopes));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_revoke_admin(p_user_id uuid, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  PERFORM public.admin_require_scope('super');

  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'You cannot remove your own admin access.' USING ERRCODE = '42501';
  END IF;
  IF 'super' = ANY(coalesce(public.admin_effective_scopes(p_user_id), ARRAY[]::text[]))
     AND public.admin_count_supers(p_user_id) = 0 THEN
    RAISE EXCEPTION 'Keep at least one super admin.' USING ERRCODE = '23514';
  END IF;

  DELETE FROM public.user_roles WHERE user_id = p_user_id AND role = 'admin'::app_role;
  DELETE FROM public.admin_scopes WHERE user_id = p_user_id;

  INSERT INTO public.admin_actions (admin_id, target_type, target_id, action, reason)
  VALUES (v_actor, 'admin_team', p_user_id, 'revoke_admin', nullif(btrim(coalesce(p_reason, '')), ''));
END;
$$;

-- Fees: only finance (or super) admins may change platform payment settings or FX rates.
CREATE OR REPLACE FUNCTION public.enforce_finance_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND public.has_role(auth.uid(), 'admin'::app_role)
     AND NOT public.admin_has_scope('finance') THEN
    RAISE EXCEPTION 'Your admin role does not allow changing fees (needs finance).'
      USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS enforce_finance_scope ON public.platform_payment_settings;
CREATE TRIGGER enforce_finance_scope
  BEFORE INSERT OR UPDATE OR DELETE ON public.platform_payment_settings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_finance_scope();

DROP TRIGGER IF EXISTS enforce_finance_scope ON public.fx_rates;
CREATE TRIGGER enforce_finance_scope
  BEFORE INSERT OR UPDATE OR DELETE ON public.fx_rates
  FOR EACH ROW EXECUTE FUNCTION public.enforce_finance_scope();

-- Private messages: admins read other people's messages only with the support scope.
DROP POLICY IF EXISTS "Admins need support scope for others' messages" ON public.messages;
CREATE POLICY "Admins need support scope for others' messages"
  ON public.messages
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    sender_id = auth.uid()
    OR receiver_id = auth.uid()
    OR NOT public.has_role(auth.uid(), 'admin'::app_role)
    OR public.admin_has_scope('support')
  );

-- ---------------------------------------------------------------------------
-- 3. Server-side audit of admin changes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS admin_actions_created_at_idx ON public.admin_actions (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_actions_admin_idx ON public.admin_actions (admin_id, created_at DESC);

-- AFTER UPDATE row trigger. TG_ARGV lists the columns worth recording.
CREATE OR REPLACE FUNCTION public.audit_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_old jsonb;
  v_new jsonb;
  v_col text;
  v_changes jsonb := '{}'::jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'admin'::app_role) THEN
    RETURN NULL;
  END IF;

  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);

  FOREACH v_col IN ARRAY TG_ARGV LOOP
    IF (v_old -> v_col) IS DISTINCT FROM (v_new -> v_col) THEN
      v_changes := v_changes || jsonb_build_object(
        v_col, jsonb_build_object('from', v_old -> v_col, 'to', v_new -> v_col)
      );
    END IF;
  END LOOP;

  IF v_changes = '{}'::jsonb THEN
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO public.admin_actions (admin_id, target_type, target_id, action, reason, metadata)
    VALUES (
      v_actor,
      TG_TABLE_NAME,
      (v_new ->> 'id')::uuid,
      'update',
      nullif(btrim(coalesce(
        v_new ->> 'kyc_rejection_reason',
        v_new ->> 'bond_rejection_reason',
        v_new ->> 'rejection_reason',
        v_new ->> 'reject_reason',
        v_new ->> 'resolution',
        v_new ->> 'action_taken',
        ''
      )), ''),
      jsonb_build_object(
        'changes', v_changes,
        'subject_user_id', coalesce(v_new ->> 'user_id', v_new ->> 'worker_id', v_new ->> 'partner_id')
      )
    );
  EXCEPTION WHEN others THEN
    -- Auditing must never block the admin's change.
    RAISE WARNING 'admin audit skipped for %: %', TG_TABLE_NAME, SQLERRM;
  END;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_admin_change ON public.worker_verification;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.worker_verification
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change(
    'stage','kyc_status','interview_status','interview_score','payment_status','trade_test_status',
    'medical_status','bond_status','pdot_status','deploy_offer_status','deploy_visa_status',
    'deploy_ticket_status','deploy_contract_status','deploy_emigration_status',
    'deploy_insurance_status','job_switch_blocked','journey_job_id'
  );

DROP TRIGGER IF EXISTS audit_admin_change ON public.worker_assessment_payments;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.worker_assessment_payments
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','amount');

DROP TRIGGER IF EXISTS audit_admin_change ON public.worker_bond_security;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.worker_bond_security
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','bond_doc_status','courier_status');

DROP TRIGGER IF EXISTS audit_admin_change ON public.worker_profiles;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.worker_profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('review_status');

DROP TRIGGER IF EXISTS audit_admin_change ON public.partner_profiles;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.partner_profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','tier','commission_rate');

DROP TRIGGER IF EXISTS audit_admin_change ON public.withdrawal_requests;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','amount','payment_reference');

DROP TRIGGER IF EXISTS audit_admin_change ON public.jobs;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','service_charge','hidden_from_public');

DROP TRIGGER IF EXISTS audit_admin_change ON public.disputes;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.disputes
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','priority');

DROP TRIGGER IF EXISTS audit_admin_change ON public.content_flags;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.content_flags
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status');

DROP TRIGGER IF EXISTS audit_admin_change ON public.assessments;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status','outcome');

DROP TRIGGER IF EXISTS audit_admin_change ON public.contact_submissions;
CREATE TRIGGER audit_admin_change AFTER UPDATE ON public.contact_submissions
  FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change('status');

CREATE OR REPLACE FUNCTION public.audit_user_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.user_roles%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'admin'::app_role) THEN
    RETURN NULL;
  END IF;
  v_row := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  BEGIN
    INSERT INTO public.admin_actions (admin_id, target_type, target_id, action, metadata)
    VALUES (
      v_actor, 'user_roles', v_row.user_id,
      CASE WHEN TG_OP = 'DELETE' THEN 'remove_role' ELSE 'add_role' END,
      jsonb_build_object('role', v_row.role)
    );
  EXCEPTION WHEN others THEN
    RAISE WARNING 'admin audit skipped for user_roles: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_user_role_change ON public.user_roles;
CREATE TRIGGER audit_user_role_change AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.audit_user_role_change();

-- Paged audit log with actor names, for the Audit log page.
CREATE OR REPLACE FUNCTION public.admin_list_audit_log(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_target_type text DEFAULT NULL,
  p_admin_id uuid DEFAULT NULL,
  p_target_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  admin_id uuid,
  admin_name text,
  target_type text,
  target_id uuid,
  action text,
  reason text,
  metadata jsonb,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT a.id, a.created_at, a.admin_id,
         coalesce(p.full_name, p.email, 'Admin')::text,
         a.target_type, a.target_id, a.action, a.reason, a.metadata,
         count(*) OVER ()
  FROM public.admin_actions a
  LEFT JOIN public.profiles p ON p.id = a.admin_id
  WHERE (p_target_type IS NULL OR a.target_type = p_target_type)
    AND (p_admin_id IS NULL OR a.admin_id = p_admin_id)
    AND (
      p_target_id IS NULL
      OR a.target_id = p_target_id
      OR a.metadata ->> 'subject_user_id' = p_target_id::text
    )
  ORDER BY a.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Work-queue assignments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_queue_assignments (
  worker_verification_id uuid PRIMARY KEY REFERENCES public.worker_verification(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_queue_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_queue_assignments FROM anon, authenticated;
GRANT SELECT ON public.admin_queue_assignments TO authenticated;
GRANT ALL ON public.admin_queue_assignments TO service_role;

DROP POLICY IF EXISTS "Admins read queue assignments" ON public.admin_queue_assignments;
CREATE POLICY "Admins read queue assignments"
  ON public.admin_queue_assignments FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Assign (or with p_admin_id NULL, unassign) several queue items at once.
CREATE OR REPLACE FUNCTION public.admin_assign_queue_items(p_ids uuid[], p_admin_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_count integer;
BEGIN
  IF NOT public.has_role(v_actor, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RETURN 0;
  END IF;
  IF cardinality(p_ids) > 500 THEN
    RAISE EXCEPTION 'Assign at most 500 items at a time.' USING ERRCODE = '22023';
  END IF;

  IF p_admin_id IS NULL THEN
    DELETE FROM public.admin_queue_assignments WHERE worker_verification_id = ANY(p_ids);
    GET DIAGNOSTICS v_count = ROW_COUNT;
  ELSE
    IF NOT public.has_role(p_admin_id, 'admin'::app_role) THEN
      RAISE EXCEPTION 'Items can only be assigned to an admin.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.admin_queue_assignments (worker_verification_id, admin_id, assigned_by, assigned_at)
    SELECT wv.id, p_admin_id, v_actor, now()
    FROM public.worker_verification wv
    WHERE wv.id = ANY(p_ids)
    ON CONFLICT (worker_verification_id) DO UPDATE
      SET admin_id = EXCLUDED.admin_id, assigned_by = EXCLUDED.assigned_by, assigned_at = now();
    GET DIAGNOSTICS v_count = ROW_COUNT;
  END IF;

  RETURN v_count;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5a. Dashboard summary
-- ---------------------------------------------------------------------------
-- Queue definitions here must match src/lib/adminQueues.ts and the Work queue tabs.
-- Each block is isolated: a failing block returns null for its key instead of
-- failing the whole summary, and its key is listed in "errors".
CREATE OR REPLACE FUNCTION public.admin_dashboard_summary(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_from timestamptz := coalesce(p_from, now() - interval '7 days');
  v_to timestamptz := coalesce(p_to, now());
  v_prev_from timestamptz;
  v_queues jsonb := '{}'::jsonb;
  v_errors text[] := ARRAY[]::text[];
  v_kpis jsonb;
  v_series jsonb;
  v_pipeline jsonb;
  v_partners jsonb;
  v_health jsonb;
  v_count bigint;
  v_oldest timestamptz;
  v_amount numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;
  IF v_to <= v_from THEN
    RAISE EXCEPTION 'The period end must be after its start.' USING ERRCODE = '22023';
  END IF;
  IF v_to - v_from > interval '366 days' THEN
    v_from := v_to - interval '366 days';
  END IF;
  v_prev_from := v_from - (v_to - v_from);

  -- Queues -----------------------------------------------------------------
  BEGIN
    SELECT count(*), min(coalesce(wp.kyc_submitted_at, wv.updated_at)) INTO v_count, v_oldest
    FROM public.worker_verification wv
    LEFT JOIN public.worker_profiles wp ON wp.user_id = wv.user_id
    WHERE wv.kyc_status = 'submitted';
    v_queues := v_queues || jsonb_build_object('kyc', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'kyc'; v_queues := v_queues || jsonb_build_object('kyc', NULL);
  END;

  BEGIN
    SELECT count(*), min(wv.updated_at) INTO v_count, v_oldest
    FROM public.worker_verification wv
    WHERE wv.stage IN ('interview', 'awaiting_interview')
       OR (wv.stage = 'kyc' AND wv.kyc_status IN ('submitted', 'approved'));
    v_queues := v_queues || jsonb_build_object('interview', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'interview'; v_queues := v_queues || jsonb_build_object('interview', NULL);
  END;

  BEGIN
    SELECT count(*), min(p.created_at) INTO v_count, v_oldest
    FROM public.worker_assessment_payments p
    WHERE p.provider = 'bank_transfer' AND p.status = 'submitted';
    v_queues := v_queues || jsonb_build_object('payment', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'payment'; v_queues := v_queues || jsonb_build_object('payment', NULL);
  END;

  BEGIN
    SELECT count(*), min(wv.updated_at) INTO v_count, v_oldest
    FROM public.worker_verification wv
    WHERE wv.stage = 'medical' AND wv.medical_status = 'scheduled';
    v_queues := v_queues || jsonb_build_object('medical', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'medical'; v_queues := v_queues || jsonb_build_object('medical', NULL);
  END;

  BEGIN
    SELECT count(*), min(coalesce(b.submitted_at, b.updated_at)) INTO v_count, v_oldest
    FROM public.worker_bond_security b
    WHERE b.status = 'submitted';
    v_queues := v_queues || jsonb_build_object('bond', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'bond'; v_queues := v_queues || jsonb_build_object('bond', NULL);
  END;

  BEGIN
    SELECT count(*), min(a.updated_at) INTO v_count, v_oldest
    FROM public.assessments a
    WHERE a.status = 'allocated';
    v_queues := v_queues || jsonb_build_object('trade_test', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'trade_test'; v_queues := v_queues || jsonb_build_object('trade_test', NULL);
  END;

  BEGIN
    -- Same visibility rule as the admin eMitra list (src/lib/adminEmitraVisibility.ts).
    SELECT count(*), min(coalesce(pp.submitted_at, pp.lsp_verified_at, pp.created_at)) INTO v_count, v_oldest
    FROM public.partner_profiles pp
    WHERE pp.status IN ('applied', 'under_review')
      AND (pp.submitted_at IS NOT NULL OR (pp.lsp_verified_at IS NOT NULL AND pp.source_lsp_id IS NOT NULL));
    v_queues := v_queues || jsonb_build_object('partners', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'partners'; v_queues := v_queues || jsonb_build_object('partners', NULL);
  END;

  BEGIN
    SELECT count(*), min(wp.created_at) INTO v_count, v_oldest
    FROM public.worker_profiles wp
    WHERE wp.source_type = 'emitra' AND wp.review_status = 'pending';
    v_queues := v_queues || jsonb_build_object('emitra_workers', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'emitra_workers'; v_queues := v_queues || jsonb_build_object('emitra_workers', NULL);
  END;

  BEGIN
    SELECT count(*), min(w.created_at), coalesce(sum(w.amount), 0) INTO v_count, v_oldest, v_amount
    FROM (SELECT created_at, amount FROM public.withdrawal_requests WHERE status = 'pending') w;
    v_queues := v_queues || jsonb_build_object('withdrawals', jsonb_build_object('count', v_count, 'oldest_at', v_oldest, 'amount', v_amount));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'withdrawals'; v_queues := v_queues || jsonb_build_object('withdrawals', NULL);
  END;

  BEGIN
    SELECT count(*), min(j.created_at) INTO v_count, v_oldest
    FROM public.jobs j WHERE j.status = 'PENDING';
    v_queues := v_queues || jsonb_build_object('jobs', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'jobs'; v_queues := v_queues || jsonb_build_object('jobs', NULL);
  END;

  BEGIN
    SELECT count(*), min(d.created_at) INTO v_count, v_oldest
    FROM public.disputes d WHERE d.status = 'open';
    v_queues := v_queues || jsonb_build_object('disputes', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'disputes'; v_queues := v_queues || jsonb_build_object('disputes', NULL);
  END;

  BEGIN
    SELECT count(*), min(f.created_at) INTO v_count, v_oldest
    FROM public.content_flags f WHERE f.status = 'pending';
    v_queues := v_queues || jsonb_build_object('flags', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'flags'; v_queues := v_queues || jsonb_build_object('flags', NULL);
  END;

  BEGIN
    SELECT count(*), min(c.created_at) INTO v_count, v_oldest
    FROM public.contact_submissions c WHERE c.status = 'new';
    v_queues := v_queues || jsonb_build_object('contacts', jsonb_build_object('count', v_count, 'oldest_at', v_oldest));
  EXCEPTION WHEN others THEN v_errors := v_errors || 'contacts'; v_queues := v_queues || jsonb_build_object('contacts', NULL);
  END;

  -- KPIs (current period vs the same-length period before it) ---------------
  BEGIN
    SELECT jsonb_build_object(
      'fees_collected', jsonb_build_object(
        'current', (SELECT coalesce(sum(amount), 0) FROM public.worker_assessment_payments
                    WHERE status = 'paid' AND paid_at >= v_from AND paid_at < v_to),
        'previous', (SELECT coalesce(sum(amount), 0) FROM public.worker_assessment_payments
                     WHERE status = 'paid' AND paid_at >= v_prev_from AND paid_at < v_from)
      ),
      'worker_signups', jsonb_build_object(
        'current', (SELECT count(*) FROM public.user_roles
                    WHERE role = 'worker'::app_role AND created_at >= v_from AND created_at < v_to),
        'previous', (SELECT count(*) FROM public.user_roles
                     WHERE role = 'worker'::app_role AND created_at >= v_prev_from AND created_at < v_from),
        'assisted', (SELECT count(*) FROM public.worker_profiles
                     WHERE source_type IS NOT NULL AND source_type <> 'organic'
                       AND created_at >= v_from AND created_at < v_to)
      ),
      'deployed', jsonb_build_object(
        'current', (SELECT count(*) FROM public.worker_verification
                    WHERE deployed_at >= v_from AND deployed_at < v_to),
        'previous', (SELECT count(*) FROM public.worker_verification
                     WHERE deployed_at >= v_prev_from AND deployed_at < v_from)
      ),
      'jobs', jsonb_build_object(
        'active', (SELECT count(*) FROM public.jobs WHERE status = 'ACTIVE'),
        'pending', (SELECT count(*) FROM public.jobs WHERE status = 'PENDING'),
        'draft', (SELECT count(*) FROM public.jobs WHERE status = 'DRAFT')
      ),
      'totals', jsonb_build_object(
        'users', (SELECT count(*) FROM public.profiles),
        'workers', (SELECT count(*) FROM public.user_roles WHERE role = 'worker'::app_role),
        'employers', (SELECT count(*) FROM public.user_roles WHERE role = 'employer'::app_role),
        'admins', (SELECT count(*) FROM public.user_roles WHERE role = 'admin'::app_role)
      )
    ) INTO v_kpis;
  EXCEPTION WHEN others THEN v_errors := v_errors || 'kpis'; v_kpis := NULL;
  END;

  -- Daily series for sparklines --------------------------------------------
  BEGIN
    WITH days AS (
      SELECT generate_series(date_trunc('day', v_from), date_trunc('day', v_to - interval '1 microsecond'), interval '1 day') AS day
    )
    SELECT jsonb_agg(jsonb_build_object(
      'day', to_char(d.day, 'YYYY-MM-DD'),
      'fees', (SELECT coalesce(sum(amount), 0) FROM public.worker_assessment_payments
               WHERE status = 'paid' AND paid_at >= d.day AND paid_at < d.day + interval '1 day'),
      'signups', (SELECT count(*) FROM public.user_roles
                  WHERE role = 'worker'::app_role AND created_at >= d.day AND created_at < d.day + interval '1 day'),
      'deployed', (SELECT count(*) FROM public.worker_verification
                   WHERE deployed_at >= d.day AND deployed_at < d.day + interval '1 day')
    ) ORDER BY d.day)
    INTO v_series
    FROM days d;
  EXCEPTION WHEN others THEN v_errors := v_errors || 'series'; v_series := NULL;
  END;

  -- Pipeline by stage, with items not updated for 7 days ---------------------
  BEGIN
    SELECT jsonb_agg(jsonb_build_object('stage', s.stage, 'count', s.cnt, 'stuck', s.stuck) ORDER BY s.ord)
    INTO v_pipeline
    FROM (
      SELECT st.stage, st.ord,
             count(wv.id) AS cnt,
             count(wv.id) FILTER (WHERE wv.updated_at < now() - interval '7 days') AS stuck
      FROM (VALUES
        ('kyc', 1), ('awaiting_interview', 2), ('awaiting_offer', 3), ('awaiting_payment', 4),
        ('trade_test', 5), ('medical', 6), ('bond', 7), ('pdot', 8), ('deployment', 9)
      ) AS st(stage, ord)
      LEFT JOIN public.worker_verification wv
        ON CASE
             WHEN st.stage = 'kyc' THEN wv.kyc_status = 'submitted'
             WHEN st.stage = 'awaiting_interview' THEN wv.stage IN ('interview', 'awaiting_interview')
             ELSE wv.stage = st.stage
           END
      GROUP BY st.stage, st.ord
    ) s;
  EXCEPTION WHEN others THEN v_errors := v_errors || 'pipeline'; v_pipeline := NULL;
  END;

  -- Partner network ------------------------------------------------------------
  BEGIN
    SELECT jsonb_build_object(
      'emitra_active', (SELECT count(*) FROM public.partner_profiles pp WHERE pp.status IN ('active', 'approved') AND (pp.submitted_at IS NOT NULL OR (pp.lsp_verified_at IS NOT NULL AND pp.source_lsp_id IS NOT NULL))),
      'emitra_pending', (SELECT count(*) FROM public.partner_profiles pp WHERE pp.status IN ('applied', 'under_review') AND (pp.submitted_at IS NOT NULL OR (pp.lsp_verified_at IS NOT NULL AND pp.source_lsp_id IS NOT NULL))),
      'emitra_suspended', (SELECT count(*) FROM public.partner_profiles pp WHERE pp.status = 'suspended' AND (pp.submitted_at IS NOT NULL OR (pp.lsp_verified_at IS NOT NULL AND pp.source_lsp_id IS NOT NULL))),
      'lsps_active', (SELECT count(*) FROM public.lsp_partners WHERE status = 'active'),
      'centres_active', (SELECT count(*) FROM public.trade_test_centers WHERE is_active)
    ) INTO v_partners;
  EXCEPTION WHEN others THEN v_errors := v_errors || 'partners_network'; v_partners := NULL;
  END;

  -- Health signals that the database can actually observe ---------------------
  BEGIN
    SELECT jsonb_build_object(
      'server_time', now(),
      'last_paid_payment_at', (SELECT max(paid_at) FROM public.worker_assessment_payments WHERE status = 'paid'),
      'aksh_failed', (SELECT count(*) FROM public.lsp_payment_webhook_deliveries WHERE status = 'failed'),
      'aksh_pending', (SELECT count(*) FROM public.lsp_payment_webhook_deliveries WHERE status = 'pending'),
      'aksh_last_sent_at', (SELECT max(sent_at) FROM public.lsp_payment_webhook_deliveries WHERE status = 'sent'),
      'last_admin_action_at', (SELECT max(created_at) FROM public.admin_actions)
    ) INTO v_health;
  EXCEPTION WHEN others THEN v_errors := v_errors || 'health'; v_health := jsonb_build_object('server_time', now());
  END;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'period', jsonb_build_object('from', v_from, 'to', v_to, 'previous_from', v_prev_from),
    'queues', v_queues,
    'kpis', v_kpis,
    'series', coalesce(v_series, '[]'::jsonb),
    'pipeline', coalesce(v_pipeline, '[]'::jsonb),
    'partners', v_partners,
    'health', v_health,
    'errors', to_jsonb(v_errors)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5b. Global search
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_search(p_query text, p_limit integer DEFAULT 8)
RETURNS TABLE (kind text, id uuid, title text, subtitle text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_q text := btrim(coalesce(p_query, ''));
  v_like text;
  v_digits text;
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 25);
  v_uuid uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;
  IF length(v_q) < 2 THEN
    RETURN;
  END IF;

  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_digits := regexp_replace(v_q, '\D', '', 'g');
  BEGIN
    v_uuid := v_q::uuid;
  EXCEPTION WHEN others THEN
    v_uuid := NULL;
  END;

  RETURN QUERY
  (
    SELECT 'worker'::text, p.id, coalesce(p.full_name, p.email, 'Worker')::text,
           concat_ws(' · ', p.phone, p.email)::text
    FROM public.profiles p
    WHERE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role = 'worker'::app_role)
      AND (
        p.id = v_uuid
        OR p.full_name ILIKE v_like
        OR p.email ILIKE v_like
        OR (length(v_digits) >= 4 AND regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') LIKE '%' || v_digits || '%')
      )
    ORDER BY p.created_at DESC
    LIMIT v_limit
  )
  UNION ALL
  (
    SELECT 'partner'::text, pp.id, coalesce(pp.center_name, pp.agency_name, pp.owner_name, 'Partner')::text,
           concat_ws(' · ', pp.partner_code, pp.emitra_id, pp.district, pp.status::text)::text
    FROM public.partner_profiles pp
    WHERE pp.id = v_uuid
       OR pp.center_name ILIKE v_like
       OR pp.agency_name ILIKE v_like
       OR pp.owner_name ILIKE v_like
       OR pp.partner_code ILIKE v_like
       OR pp.emitra_id ILIKE v_like
       OR (length(v_digits) >= 4 AND regexp_replace(coalesce(pp.mobile, ''), '\D', '', 'g') LIKE '%' || v_digits || '%')
    ORDER BY pp.created_at DESC NULLS LAST
    LIMIT v_limit
  )
  UNION ALL
  (
    SELECT 'job'::text, j.id, j.title::text, concat_ws(' · ', j.country, j.location, j.status)::text
    FROM public.jobs j
    WHERE j.id = v_uuid OR j.title ILIKE v_like OR j.slug ILIKE v_like
    ORDER BY j.created_at DESC NULLS LAST
    LIMIT v_limit
  )
  UNION ALL
  (
    SELECT 'payment'::text, pay.id, ('₹' || pay.amount::text || ' · ' || pay.status)::text,
           concat_ws(' · ', pay.provider, pay.provider_ref, p.full_name)::text
    FROM public.worker_assessment_payments pay
    LEFT JOIN public.profiles p ON p.id = pay.user_id
    WHERE pay.id = v_uuid OR (length(v_q) >= 4 AND pay.provider_ref ILIKE v_like)
    ORDER BY pay.created_at DESC
    LIMIT v_limit
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admin_effective_scopes(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_user_has_scope(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_count_supers(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_normalize_scopes(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_effective_scopes(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_user_has_scope(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_count_supers(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.admin_has_scope(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_my_scopes() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_require_scope(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_team() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_grant_admin(text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_scopes(uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_revoke_admin(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_audit_log(integer, integer, text, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_assign_queue_items(uuid[], uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_dashboard_summary(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_search(text, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.admin_has_scope(text),
  public.admin_my_scopes(),
  public.admin_require_scope(text),
  public.admin_list_team(),
  public.admin_grant_admin(text, text[]),
  public.admin_set_scopes(uuid, text[]),
  public.admin_revoke_admin(uuid, text),
  public.admin_list_audit_log(integer, integer, text, uuid, uuid),
  public.admin_assign_queue_items(uuid[], uuid),
  public.admin_dashboard_summary(timestamptz, timestamptz),
  public.admin_search(text, integer)
TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.audit_admin_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_user_role_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_finance_scope() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Deleting a user requires the super scope. Body copied from
-- 20261011180000_admin_user_access.sql with only the scope check added.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_id uuid := auth.uid();
  v_partner_id uuid;
  v_profile_id uuid;
BEGIN
  IF NOT public.has_role(admin_id, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: admin role required';
  END IF;

  IF NOT public.admin_has_scope('super') THEN
    RAISE EXCEPTION 'Only a super admin can delete users.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User id is required';
  END IF;

  IF p_user_id = admin_id THEN
    RAISE EXCEPTION 'Cannot delete your own account';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = p_user_id AND role = 'admin'::app_role
  ) THEN
    RAISE EXCEPTION 'Cannot delete admin users';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF to_regclass('public.employer_worker_assignments') IS NOT NULL THEN
    DELETE FROM public.employer_worker_assignments
    WHERE worker_user_id = p_user_id OR assigned_by = p_user_id;
  END IF;

  IF to_regclass('public.employer_org_members') IS NOT NULL THEN
    DELETE FROM public.employer_org_members WHERE user_id = p_user_id;
  END IF;

  IF to_regclass('public.employer_organizations') IS NOT NULL THEN
    DELETE FROM public.employer_organizations
    WHERE owner_user_id = p_user_id
      AND NOT EXISTS (
        SELECT 1 FROM public.employer_org_members m
        WHERE m.org_id = employer_organizations.id
      );
    UPDATE public.employer_organizations
    SET owner_user_id = NULL
    WHERE owner_user_id = p_user_id;
  END IF;

  IF to_regclass('public.employer_worker_access_rules') IS NOT NULL THEN
    UPDATE public.employer_worker_access_rules
    SET created_by = NULL
    WHERE created_by = p_user_id;
  END IF;

  BEGIN
    UPDATE storage.objects
    SET owner = NULL
    WHERE owner = p_user_id;
  EXCEPTION
    WHEN undefined_column THEN
      NULL;
    WHEN undefined_table THEN
      NULL;
  END;

  -- Partner orgs (e-Mitra, trade test, RA) cascade from auth.users.
  -- Clear NO ACTION links first so assessments and similar rows do not block delete.
  IF to_regclass('public.partners') IS NOT NULL THEN
    FOR v_partner_id IN
      SELECT id FROM public.partners WHERE user_id = p_user_id
    LOOP
      PERFORM public.admin_clear_blocking_fks('public', 'partners', v_partner_id);
    END LOOP;
  END IF;

  IF to_regclass('public.partner_profiles') IS NOT NULL THEN
    FOR v_profile_id IN
      SELECT id FROM public.partner_profiles WHERE user_id = p_user_id
    LOOP
      PERFORM public.admin_clear_blocking_fks('public', 'partner_profiles', v_profile_id);
    END LOOP;
  END IF;

  PERFORM public.admin_clear_blocking_fks('auth', 'users', p_user_id);

  BEGIN
    DELETE FROM auth.refresh_tokens WHERE user_id::text = p_user_id::text;
  EXCEPTION
    WHEN undefined_table OR undefined_column THEN
      NULL;
  END;

  BEGIN
    DELETE FROM auth.sessions WHERE user_id = p_user_id;
  EXCEPTION
    WHEN undefined_table OR undefined_column THEN
      NULL;
  END;

  DELETE FROM auth.users WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;
END;
$$;


REVOKE EXECUTE ON FUNCTION public.admin_delete_user(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Job-change bank transfer rejection keeps the admin's reason.
-- p_reason is optional so existing two-argument callers keep working.
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_review_job_change_payment(uuid, text);

CREATE OR REPLACE FUNCTION public.admin_review_job_change_payment(
  p_payment_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pay public.worker_job_change_payments%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin only';
  END IF;
  PERFORM public.admin_require_scope('finance');
  SELECT * INTO v_pay FROM public.worker_job_change_payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment was not found';
  END IF;

  IF p_action = 'approve' THEN
    UPDATE public.worker_job_change_payments
    SET status = 'paid', paid_at = now(), reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_payment_id;
    PERFORM set_config('app.verification_guard_bypass', '1', true);
    UPDATE public.worker_verification
    SET job_change_fee_paid_at = now(), updated_at = now()
    WHERE user_id = v_pay.user_id;
  ELSIF p_action = 'reject' THEN
    UPDATE public.worker_job_change_payments
    SET status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
        rejection_reason = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Transfer could not be matched')
    WHERE id = p_payment_id;
  ELSE
    RAISE EXCEPTION 'Unknown review action';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_job_change_payment(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_job_change_payment(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Scope checks on the tables admins change, so every path (RPC or direct update)
-- is covered. TG_ARGV[0] lists the allowed scopes (comma-separated, super always
-- allowed); the remaining arguments are the columns that need them, or '*' for
-- any insert, update or delete. Workers, partners, webhooks and service-role
-- writes are not affected: the check only applies when the caller is an admin.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_admin_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_scopes text[] := string_to_array(TG_ARGV[0], ',');
  v_scope text;
  v_old jsonb;
  v_new jsonb;
  v_changed boolean := false;
  i integer;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'admin'::app_role) THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  IF TG_OP <> 'UPDATE' OR TG_ARGV[1] = '*' THEN
    v_changed := true;
  ELSE
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    FOR i IN 1 .. TG_NARGS - 1 LOOP
      IF (v_old -> TG_ARGV[i]) IS DISTINCT FROM (v_new -> TG_ARGV[i]) THEN
        v_changed := true;
        EXIT;
      END IF;
    END LOOP;
  END IF;

  IF NOT v_changed THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  FOREACH v_scope IN ARRAY v_scopes LOOP
    IF public.admin_user_has_scope(v_actor, v_scope) THEN
      RETURN coalesce(NEW, OLD);
    END IF;
  END LOOP;

  RAISE EXCEPTION 'Your admin role does not allow this change (needs %).', replace(TG_ARGV[0], ',', ' or ')
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_admin_scope() FROM PUBLIC, anon, authenticated;

-- Finance: money in and out.
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.worker_assessment_payments;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.worker_assessment_payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', 'status', 'amount', 'paid_at');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.worker_job_change_payments;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.worker_job_change_payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', 'status', 'amount', 'paid_at');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.withdrawal_requests;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', 'status', 'amount', 'paid_at', 'payment_reference');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.partner_payout_requests;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.partner_payout_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', 'status', 'amount');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.reward_transactions;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.reward_transactions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', 'status', 'amount');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.lsp_payout_ledger;
CREATE TRIGGER enforce_admin_scope BEFORE INSERT OR UPDATE OR DELETE ON public.lsp_payout_ledger
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', '*');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.lsp_payout_rules;
CREATE TRIGGER enforce_admin_scope BEFORE INSERT OR UPDATE OR DELETE ON public.lsp_payout_rules
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('finance', '*');

-- Worker journey: operations runs it; confirming a payment (finance) also advances it.
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.worker_verification;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.worker_verification
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope(
    'operations,finance',
    'stage', 'kyc_status', 'interview_status', 'interview_score', 'payment_status', 'trade_test_status',
    'medical_status', 'bond_status', 'pdot_status', 'deploy_offer_status', 'deploy_visa_status',
    'deploy_ticket_status', 'deploy_contract_status', 'deploy_emigration_status',
    'deploy_insurance_status', 'job_switch_blocked', 'journey_job_id', 'job_change_fee_due'
  );
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.worker_bond_security;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.worker_bond_security
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('operations', 'status', 'bond_doc_status', 'courier_status');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.worker_profiles;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.worker_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('operations', 'review_status');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.partner_profiles;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.partner_profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('operations', 'status', 'tier', 'commission_rate');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.assessments;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('operations', 'status', 'outcome');

-- Jobs: content publishes listings; a listing's price is content or finance.
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.jobs;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('content', 'status', 'hidden_from_public');
DROP TRIGGER IF EXISTS enforce_admin_scope_price ON public.jobs;
CREATE TRIGGER enforce_admin_scope_price BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('content,finance', 'service_charge');

-- Support: disputes, moderation, contact inbox.
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.disputes;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.disputes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('support', 'status', 'priority', 'resolution');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.content_flags;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.content_flags
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('support', 'status', 'action_taken');
DROP TRIGGER IF EXISTS enforce_admin_scope ON public.contact_submissions;
CREATE TRIGGER enforce_admin_scope BEFORE UPDATE ON public.contact_submissions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_admin_scope('support', 'status');
