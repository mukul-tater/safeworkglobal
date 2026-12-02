-- LSP portal access and an auditable, admin-configured payout ledger.

CREATE TABLE IF NOT EXISTS public.lsp_portal_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lsp_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.lsp_payout_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('worker_registered', 'worker_placed')),
  amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lsp_id, event_type)
);

CREATE TABLE IF NOT EXISTS public.lsp_payout_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE RESTRICT,
  partner_profile_id uuid REFERENCES public.partner_profiles(id) ON DELETE SET NULL,
  worker_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('worker_registered', 'worker_placed')),
  source_table text NOT NULL CHECK (source_table IN ('worker_profiles', 'job_applications')),
  source_record_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'void')),
  payment_reference text,
  paid_at timestamptz,
  paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_table, source_record_id, event_type)
);

CREATE INDEX IF NOT EXISTS lsp_portal_members_user_idx ON public.lsp_portal_members(user_id);
CREATE INDEX IF NOT EXISTS lsp_payout_ledger_lsp_created_idx ON public.lsp_payout_ledger(lsp_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lsp_payout_ledger_partner_idx ON public.lsp_payout_ledger(partner_profile_id, created_at DESC);

ALTER TABLE public.lsp_portal_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lsp_payout_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lsp_payout_ledger ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.lsp_portal_members, public.lsp_payout_rules, public.lsp_payout_ledger FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.lsp_portal_members TO authenticated;
GRANT SELECT ON public.lsp_payout_rules, public.lsp_payout_ledger TO authenticated;
GRANT ALL ON public.lsp_portal_members, public.lsp_payout_rules, public.lsp_payout_ledger TO service_role;

DROP POLICY IF EXISTS "LSP members view own access" ON public.lsp_portal_members;
CREATE POLICY "LSP members view own access" ON public.lsp_portal_members
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Admins view LSP portal members" ON public.lsp_portal_members;
CREATE POLICY "Admins view LSP portal members" ON public.lsp_portal_members
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "Admins view LSP payout rules" ON public.lsp_payout_rules;
CREATE POLICY "Admins view LSP payout rules" ON public.lsp_payout_rules
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "LSP members view own payout rules" ON public.lsp_payout_rules;
CREATE POLICY "LSP members view own payout rules" ON public.lsp_payout_rules
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.lsp_portal_members m JOIN public.lsp_partners l ON l.id = m.lsp_id
    WHERE m.lsp_id = lsp_payout_rules.lsp_id AND m.user_id = auth.uid() AND l.status = 'active'
  ));
DROP POLICY IF EXISTS "Admins view LSP payout ledger" ON public.lsp_payout_ledger;
CREATE POLICY "Admins view LSP payout ledger" ON public.lsp_payout_ledger
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "LSP members view own payout ledger" ON public.lsp_payout_ledger;
CREATE POLICY "LSP members view own payout ledger" ON public.lsp_payout_ledger
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.lsp_portal_members m JOIN public.lsp_partners l ON l.id = m.lsp_id
    WHERE m.lsp_id = lsp_payout_ledger.lsp_id AND m.user_id = auth.uid() AND l.status = 'active'
  ));

CREATE OR REPLACE FUNCTION public.admin_grant_lsp_portal_access(p_lsp_id uuid, p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'admin only'; END IF;
  SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(btrim(p_email)) LIMIT 1;
  IF v_user_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'user_not_found'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lsp_partners WHERE id = p_lsp_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lsp_not_found');
  END IF;
  INSERT INTO public.lsp_portal_members(lsp_id, user_id, granted_by)
  VALUES (p_lsp_id, v_user_id, auth.uid()) ON CONFLICT (lsp_id, user_id) DO NOTHING;
  RETURN jsonb_build_object('ok', true, 'user_id', v_user_id);
END $$;

CREATE OR REPLACE FUNCTION public.admin_revoke_lsp_portal_access(p_lsp_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'admin only'; END IF;
  DELETE FROM public.lsp_portal_members WHERE lsp_id = p_lsp_id AND user_id = p_user_id;
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_lsp_payout_rule(
  p_lsp_id uuid, p_event_type text, p_amount numeric, p_enabled boolean DEFAULT true
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'admin only'; END IF;
  IF p_event_type NOT IN ('worker_registered', 'worker_placed') OR p_amount IS NULL OR p_amount < 0 THEN
    RAISE EXCEPTION 'invalid payout rule';
  END IF;
  INSERT INTO public.lsp_payout_rules(lsp_id, event_type, amount, enabled, updated_by, updated_at)
  VALUES (p_lsp_id, p_event_type, p_amount, p_enabled, auth.uid(), now())
  ON CONFLICT (lsp_id, event_type) DO UPDATE
    SET amount = EXCLUDED.amount, enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.admin_mark_lsp_period_paid(
  p_lsp_id uuid, p_from timestamptz, p_to timestamptz, p_payment_reference text DEFAULT NULL
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'admin only'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN RAISE EXCEPTION 'invalid date range'; END IF;
  UPDATE public.lsp_payout_ledger SET status = 'paid', paid_at = now(),
    payment_reference = NULLIF(btrim(p_payment_reference), ''), paid_by = auth.uid()
  WHERE lsp_id = p_lsp_id AND status = 'pending' AND created_at >= p_from AND created_at < p_to;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

CREATE OR REPLACE FUNCTION public.lsp_my_portal_access()
RETURNS TABLE (lsp_id uuid, code text, name text, state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id, l.code, l.name, l.state
  FROM public.lsp_portal_members m JOIN public.lsp_partners l ON l.id = m.lsp_id
  WHERE m.user_id = auth.uid() AND l.status = 'active'
  ORDER BY l.name
$$;

CREATE OR REPLACE FUNCTION public.lsp_portal_report(p_lsp_id uuid, p_from timestamptz, p_to timestamptz)
RETURNS TABLE (
  partner_profile_id uuid, emitra_id text, center_name text, district text,
  registered_workers bigint, placed_workers bigint,
  pending_payout numeric, paid_payout numeric, total_earned numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.lsp_portal_members m JOIN public.lsp_partners l ON l.id = m.lsp_id
    WHERE m.user_id = auth.uid() AND m.lsp_id = p_lsp_id AND l.status = 'active'
  ) THEN RAISE EXCEPTION 'LSP portal access required'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN RAISE EXCEPTION 'invalid date range'; END IF;
  RETURN QUERY
  SELECT pp.id, pp.emitra_id, COALESCE(pp.center_name, pp.shop_name), pp.district,
    (SELECT count(*) FROM public.worker_profiles wp
      WHERE wp.source_type = 'emitra' AND wp.source_partner_id = pp.id
        AND wp.onboarded_at >= p_from AND wp.onboarded_at < p_to),
    (SELECT count(DISTINCT pl.worker_user_id) FROM public.lsp_payout_ledger pl
      WHERE pl.lsp_id = p_lsp_id AND pl.partner_profile_id = pp.id AND pl.event_type = 'worker_placed'
        AND pl.created_at >= p_from AND pl.created_at < p_to AND pl.status <> 'void'),
    COALESCE(sum(pl.amount) FILTER (WHERE pl.status = 'pending'), 0),
    COALESCE(sum(pl.amount) FILTER (WHERE pl.status = 'paid'), 0),
    COALESCE(sum(pl.amount) FILTER (WHERE pl.status <> 'void'), 0)
  FROM public.partner_profiles pp
  JOIN public.lsp_partners l ON l.id = pp.source_lsp_id AND l.id = p_lsp_id
  LEFT JOIN public.lsp_payout_ledger pl ON pl.lsp_id = p_lsp_id AND pl.partner_profile_id = pp.id
    AND pl.created_at >= p_from AND pl.created_at < p_to
  GROUP BY pp.id, pp.emitra_id, pp.center_name, pp.shop_name, pp.district
  ORDER BY COALESCE(pp.center_name, pp.shop_name), pp.emitra_id;
END $$;

CREATE OR REPLACE FUNCTION public.lsp_portal_rules(p_lsp_id uuid)
RETURNS TABLE (event_type text, amount numeric, enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.event_type, r.amount, r.enabled FROM public.lsp_payout_rules r
  WHERE r.lsp_id = p_lsp_id AND EXISTS (
    SELECT 1 FROM public.lsp_portal_members m JOIN public.lsp_partners l ON l.id = m.lsp_id
    WHERE m.user_id = auth.uid() AND m.lsp_id = r.lsp_id AND l.status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION public.record_lsp_worker_registration_payout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lsp_id uuid; v_amount numeric;
BEGIN
  IF NEW.source_type <> 'emitra' OR NEW.source_partner_id IS NULL THEN RETURN NEW; END IF;
  SELECT source_lsp_id INTO v_lsp_id FROM public.partner_profiles WHERE id = NEW.source_partner_id;
  IF v_lsp_id IS NULL THEN RETURN NEW; END IF;
  SELECT amount INTO v_amount FROM public.lsp_payout_rules
    WHERE lsp_id = v_lsp_id AND event_type = 'worker_registered' AND enabled;
  IF NOT FOUND THEN RETURN NEW; END IF;
  INSERT INTO public.lsp_payout_ledger(lsp_id, partner_profile_id, worker_user_id, event_type, source_table, source_record_id, amount)
  VALUES (v_lsp_id, NEW.source_partner_id, NEW.user_id, 'worker_registered', 'worker_profiles', NEW.id, v_amount)
  ON CONFLICT (source_table, source_record_id, event_type) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_record_lsp_worker_registration_payout ON public.worker_profiles;
CREATE TRIGGER trg_record_lsp_worker_registration_payout
  AFTER INSERT ON public.worker_profiles FOR EACH ROW EXECUTE FUNCTION public.record_lsp_worker_registration_payout();

CREATE OR REPLACE FUNCTION public.record_lsp_worker_placement_payout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lsp_id uuid; v_partner_id uuid; v_amount numeric;
BEGIN
  IF NEW.status IS DISTINCT FROM 'HIRED' OR (TG_OP = 'UPDATE' AND OLD.status = 'HIRED') THEN RETURN NEW; END IF;
  SELECT wp.source_partner_id, pp.source_lsp_id INTO v_partner_id, v_lsp_id
  FROM public.worker_profiles wp JOIN public.partner_profiles pp ON pp.id = wp.source_partner_id
  WHERE wp.user_id = NEW.worker_id AND wp.source_type = 'emitra';
  IF v_lsp_id IS NULL THEN RETURN NEW; END IF;
  SELECT amount INTO v_amount FROM public.lsp_payout_rules
    WHERE lsp_id = v_lsp_id AND event_type = 'worker_placed' AND enabled;
  IF NOT FOUND THEN RETURN NEW; END IF;
  INSERT INTO public.lsp_payout_ledger(lsp_id, partner_profile_id, worker_user_id, event_type, source_table, source_record_id, amount)
  VALUES (v_lsp_id, v_partner_id, NEW.worker_id, 'worker_placed', 'job_applications', NEW.id, v_amount)
  ON CONFLICT (source_table, source_record_id, event_type) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_record_lsp_worker_placement_payout ON public.job_applications;
CREATE TRIGGER trg_record_lsp_worker_placement_payout
  AFTER INSERT OR UPDATE OF status ON public.job_applications FOR EACH ROW EXECUTE FUNCTION public.record_lsp_worker_placement_payout();

REVOKE ALL ON FUNCTION public.admin_grant_lsp_portal_access(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_revoke_lsp_portal_access(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_lsp_payout_rule(uuid, text, numeric, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_mark_lsp_period_paid(uuid, timestamptz, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lsp_my_portal_access() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lsp_portal_report(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lsp_portal_rules(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_grant_lsp_portal_access(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_lsp_portal_access(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_lsp_payout_rule(uuid, text, numeric, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_mark_lsp_period_paid(uuid, timestamptz, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lsp_my_portal_access() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lsp_portal_report(uuid, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lsp_portal_rules(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
