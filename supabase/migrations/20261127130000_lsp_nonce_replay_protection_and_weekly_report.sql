-- Harden signed LSP launches against replay and provide an admin export for
-- weekly worker registrations attributed to an LSP's e-Mitra partners.

CREATE TABLE IF NOT EXISTS public.lsp_launch_nonces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lsp_id, nonce)
);

ALTER TABLE public.lsp_launch_nonces
  ADD COLUMN IF NOT EXISTS emitra_id text,
  ADD COLUMN IF NOT EXISTS claimed_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS lsp_launch_nonces_expiry_idx
  ON public.lsp_launch_nonces(expires_at);

ALTER TABLE public.lsp_launch_nonces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lsp_launch_nonces FROM anon, authenticated;
GRANT ALL ON public.lsp_launch_nonces TO service_role;

CREATE OR REPLACE FUNCTION public.verify_lsp_launch(
  p_lsp text,
  p_exp bigint,
  p_nonce text,
  p_sig text,
  p_emitra_id text DEFAULT '',
  p_mobile text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.lsp_partners%ROWTYPE;
  v_payload text;
  v_expected text;
  v_now bigint;
  v_rows integer;
BEGIN
  IF p_lsp IS NULL OR btrim(p_lsp) = '' OR p_sig IS NULL OR p_nonce IS NULL
     OR p_nonce !~ '^[A-Za-z0-9_-]{16,128}$' OR p_exp IS NULL THEN
    PERFORM public.lsp_log_launch(NULL, p_lsp, false, 'missing_params');
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_params');
  END IF;

  v_now := floor(extract(epoch FROM now()))::bigint;
  IF p_exp < v_now THEN
    PERFORM public.lsp_log_launch(NULL, p_lsp, false, 'expired');
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  IF p_exp > v_now + 900 THEN
    PERFORM public.lsp_log_launch(NULL, p_lsp, false, 'exp_too_far');
    RETURN jsonb_build_object('ok', false, 'reason', 'exp_too_far');
  END IF;

  SELECT * INTO v_row FROM public.lsp_partners WHERE code = upper(btrim(p_lsp));
  IF NOT FOUND THEN
    PERFORM public.lsp_log_launch(NULL, p_lsp, false, 'unknown_lsp');
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_lsp');
  END IF;
  IF v_row.status <> 'active' THEN
    PERFORM public.lsp_log_launch(v_row.id, v_row.code, false, 'lsp_not_active');
    RETURN jsonb_build_object('ok', false, 'reason', 'lsp_not_active');
  END IF;

  v_payload := v_row.code || '|' || p_exp::text || '|' || p_nonce || '|'
    || coalesce(p_emitra_id, '') || '|' || coalesce(p_mobile, '');
  v_expected := public.lsp_hmac_hex(v_payload, v_row.token_secret);
  IF lower(p_sig) <> lower(v_expected) THEN
    PERFORM public.lsp_log_launch(v_row.id, v_row.code, false, 'bad_signature');
    RETURN jsonb_build_object('ok', false, 'reason', 'bad_signature');
  END IF;

  -- Atomic insert makes nonce consumption single-use even for concurrent requests.
  INSERT INTO public.lsp_launch_nonces (lsp_id, nonce, expires_at, emitra_id)
  VALUES (v_row.id, p_nonce, now() + interval '24 hours', nullif(p_emitra_id, ''))
  ON CONFLICT (lsp_id, nonce) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    PERFORM public.lsp_log_launch(v_row.id, v_row.code, false, 'nonce_replayed');
    RETURN jsonb_build_object('ok', false, 'reason', 'nonce_replayed');
  END IF;

  DELETE FROM public.lsp_launch_nonces WHERE expires_at < now() - interval '1 day';
  PERFORM public.lsp_log_launch(v_row.id, v_row.code, true, 'hmac_ok');
  RETURN jsonb_build_object(
    'ok', true,
    'lsp_id', v_row.id,
    'code', v_row.code,
    'name', v_row.name,
    'state', v_row.state,
    'emitra_id', nullif(p_emitra_id, ''),
    'mobile', nullif(p_mobile, ''),
    'launch_nonce', p_nonce,
    'session_exp', v_now + 86400
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_lsp_launch(text, bigint, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_lsp_launch(text, bigint, text, text, text, text) TO anon, authenticated;

-- One-time launch tokens remain supported for UAT and existing LSP partners.
CREATE OR REPLACE FUNCTION public.consume_lsp_launch_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash text;
  v_tok public.lsp_launch_tokens%ROWTYPE;
  v_row public.lsp_partners%ROWTYPE;
  v_now bigint;
  v_launch_nonce text;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_token');
  END IF;
  v_hash := encode(digest(convert_to(btrim(p_token), 'UTF8'), 'sha256'), 'hex');
  SELECT * INTO v_tok FROM public.lsp_launch_tokens WHERE token_hash = v_hash FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.lsp_log_launch(NULL, NULL, false, 'unknown_token');
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_token');
  END IF;
  IF v_tok.used_at IS NOT NULL THEN
    PERFORM public.lsp_log_launch(v_tok.lsp_id, NULL, false, 'token_used');
    RETURN jsonb_build_object('ok', false, 'reason', 'token_used');
  END IF;
  IF v_tok.expires_at < now() THEN
    PERFORM public.lsp_log_launch(v_tok.lsp_id, NULL, false, 'expired');
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  SELECT * INTO v_row FROM public.lsp_partners WHERE id = v_tok.lsp_id;
  IF NOT FOUND THEN
    PERFORM public.lsp_log_launch(v_tok.lsp_id, NULL, false, 'lsp_missing');
    RETURN jsonb_build_object('ok', false, 'reason', 'lsp_missing');
  END IF;
  IF v_row.status <> 'active' THEN
    PERFORM public.lsp_log_launch(v_tok.lsp_id, v_row.code, false, 'lsp_not_active');
    RETURN jsonb_build_object('ok', false, 'reason', 'lsp_not_active');
  END IF;

  UPDATE public.lsp_launch_tokens SET used_at = now() WHERE id = v_tok.id;
  v_now := floor(extract(epoch FROM now()))::bigint;
  v_launch_nonce := encode(gen_random_bytes(16), 'hex');
  INSERT INTO public.lsp_launch_nonces (lsp_id, nonce, expires_at, emitra_id)
  VALUES (v_row.id, v_launch_nonce, now() + interval '24 hours', v_tok.payload->>'emitra_id');
  PERFORM public.lsp_log_launch(v_row.id, v_row.code, true, 'token_ok');

  RETURN jsonb_build_object(
    'ok', true,
    'lsp_id', v_row.id,
    'code', v_row.code,
    'name', v_row.name,
    'state', v_row.state,
    'emitra_id', v_tok.payload->>'emitra_id',
    'mobile', v_tok.payload->>'mobile',
    'launch_nonce', v_launch_nonce,
    'session_exp', v_now + 86400
  );
END;
$$;

-- A browser-provided LSP id is not attribution. Bind only from a launch nonce
-- that SafeWork verified and recorded, and claim it to the authenticated partner.
CREATE OR REPLACE FUNCTION public.bind_partner_to_lsp_launch(p_nonce text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_launch public.lsp_launch_nonces%ROWTYPE;
  v_profile public.partner_profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'partner'::app_role) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'partner_login_required');
  END IF;

  SELECT * INTO v_launch
  FROM public.lsp_launch_nonces
  WHERE nonce = p_nonce
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_launch');
  END IF;
  IF v_launch.expires_at < now() AND v_launch.claimed_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  IF v_launch.claimed_user_id IS NOT NULL AND v_launch.claimed_user_id <> auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'launch_already_claimed');
  END IF;

  SELECT * INTO v_profile
  FROM public.partner_profiles
  WHERE user_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_profile');
  END IF;
  IF v_profile.source_lsp_id IS NOT NULL AND v_profile.source_lsp_id <> v_launch.lsp_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_attributed');
  END IF;
  IF v_launch.emitra_id IS NOT NULL AND v_profile.emitra_id IS NOT NULL
     AND lower(btrim(v_profile.emitra_id)) <> lower(btrim(v_launch.emitra_id)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'emitra_mismatch');
  END IF;

  PERFORM set_config('safework.lsp_launch_bind', 'on', true);
  UPDATE public.partner_profiles
  SET source_lsp_id = v_launch.lsp_id,
      lsp_verified_at = COALESCE(lsp_verified_at, now()),
      emitra_id = COALESCE(NULLIF(btrim(emitra_id), ''), v_launch.emitra_id),
      mobile_verified = true
  WHERE user_id = auth.uid();

  UPDATE public.lsp_launch_nonces
  SET claimed_user_id = auth.uid()
  WHERE id = v_launch.id;

  RETURN jsonb_build_object('ok', true, 'lsp_id', v_launch.lsp_id);
END;
$$;

REVOKE ALL ON FUNCTION public.bind_partner_to_lsp_launch(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bind_partner_to_lsp_launch(text) TO authenticated;

-- Remove the legacy RPC that let any authenticated partner bind itself to an
-- active LSP by supplying the public LSP id.
REVOKE ALL ON FUNCTION public.bind_partner_to_lsp(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prevent_unverified_partner_lsp_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.source_lsp_id IS NOT NULL
     AND NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND current_setting('safework.lsp_launch_bind', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'LSP attribution requires a verified launch';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_unverified_partner_lsp_insert ON public.partner_profiles;
CREATE TRIGGER trg_prevent_unverified_partner_lsp_insert
BEFORE INSERT ON public.partner_profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_unverified_partner_lsp_insert();

CREATE OR REPLACE FUNCTION public.prevent_partner_sensitive_field_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_self_activate boolean;
  v_lsp_launch_bind boolean := current_setting('safework.lsp_launch_bind', true) = 'on';
BEGIN
  IF public.has_role(auth.uid(), 'admin'::app_role) THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  v_self_activate := current_setting('emitra.self_activate', true) = '1'
    AND auth.uid() = OLD.user_id
    AND OLD.status IN ('applied'::partner_status, 'under_review'::partner_status)
    AND NEW.status = 'active'::partner_status
    AND (NEW.partner_code IS NOT DISTINCT FROM OLD.partner_code OR OLD.partner_code IS NULL)
    AND (NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at OR OLD.reviewed_at IS NULL);

  IF NOT v_self_activate AND (
       NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.tier IS DISTINCT FROM OLD.tier
       OR NEW.commission_rate IS DISTINCT FROM OLD.commission_rate
       OR NEW.partner_code IS DISTINCT FROM OLD.partner_code
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approval_notes IS DISTINCT FROM OLD.approval_notes
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
       OR NEW.info_request_message IS DISTINCT FROM OLD.info_request_message
       OR (NEW.lsp_verified_at IS DISTINCT FROM OLD.lsp_verified_at AND NOT v_lsp_launch_bind)
       OR (NEW.source_lsp_id IS DISTINCT FROM OLD.source_lsp_id AND NOT v_lsp_launch_bind)
       OR NEW.total_incentives_earned IS DISTINCT FROM OLD.total_incentives_earned
       OR NEW.workers_placed IS DISTINCT FROM OLD.workers_placed
       OR NEW.workers_registered IS DISTINCT FROM OLD.workers_registered
       OR NEW.total_placements IS DISTINCT FROM OLD.total_placements
       OR NEW.leaderboard_rank IS DISTINCT FROM OLD.leaderboard_rank
     ) THEN
    RAISE EXCEPTION 'Cannot modify approval, review, tier, commission, incentive, or leaderboard fields. Contact SafeWork support.';
  END IF;

  IF v_self_activate AND (
       NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.tier IS DISTINCT FROM OLD.tier
       OR NEW.commission_rate IS DISTINCT FROM OLD.commission_rate
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approval_notes IS DISTINCT FROM OLD.approval_notes
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
       OR NEW.info_request_message IS DISTINCT FROM OLD.info_request_message
       OR (NEW.lsp_verified_at IS DISTINCT FROM OLD.lsp_verified_at AND NOT v_lsp_launch_bind)
       OR (NEW.source_lsp_id IS DISTINCT FROM OLD.source_lsp_id AND NOT v_lsp_launch_bind)
       OR NEW.total_incentives_earned IS DISTINCT FROM OLD.total_incentives_earned
       OR NEW.workers_placed IS DISTINCT FROM OLD.workers_placed
       OR NEW.workers_registered IS DISTINCT FROM OLD.workers_registered
       OR NEW.total_placements IS DISTINCT FROM OLD.total_placements
       OR NEW.leaderboard_rank IS DISTINCT FROM OLD.leaderboard_rank
     ) THEN
    RAISE EXCEPTION 'Cannot modify approval, review, tier, commission, incentive, or leaderboard fields. Contact SafeWork support.';
  END IF;

  IF (OLD.aadhaar_number IS NOT NULL AND NEW.aadhaar_number IS DISTINCT FROM OLD.aadhaar_number)
     OR (OLD.pan_number IS NOT NULL AND NEW.pan_number IS DISTINCT FROM OLD.pan_number)
     OR (OLD.account_number IS NOT NULL AND NEW.account_number IS DISTINCT FROM OLD.account_number)
     OR (OLD.ifsc IS NOT NULL AND NEW.ifsc IS DISTINCT FROM OLD.ifsc)
     OR (OLD.account_holder IS NOT NULL AND NEW.account_holder IS DISTINCT FROM OLD.account_holder)
     OR (OLD.aadhaar_front_url IS NOT NULL AND NEW.aadhaar_front_url IS DISTINCT FROM OLD.aadhaar_front_url)
     OR (OLD.aadhaar_back_url IS NOT NULL AND NEW.aadhaar_back_url IS DISTINCT FROM OLD.aadhaar_back_url)
     OR (OLD.pan_card_url IS NOT NULL AND NEW.pan_card_url IS DISTINCT FROM OLD.pan_card_url)
  THEN
    RAISE EXCEPTION 'Cannot modify identity or bank details after initial submission. Contact support to update these.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_lsp_weekly_registrations(
  p_lsp_code text,
  p_from timestamptz,
  p_to timestamptz
)
RETURNS TABLE (
  partner_profile_id uuid,
  emitra_id text,
  center_name text,
  owner_name text,
  district text,
  state text,
  partner_status text,
  registered_users bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'admin only';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN
    RAISE EXCEPTION 'invalid date range';
  END IF;

  RETURN QUERY
  SELECT pp.id,
         pp.emitra_id,
         COALESCE(pp.center_name, pp.shop_name),
         pp.owner_name,
         pp.district,
         pp.state,
         pp.status::text,
         count(wp.user_id)::bigint
  FROM public.partner_profiles pp
  JOIN public.lsp_partners lsp ON lsp.id = pp.source_lsp_id
  LEFT JOIN public.worker_profiles wp
    ON wp.source_partner_id = pp.id
   AND wp.source_type = 'emitra'
   AND wp.onboarded_at >= p_from
   AND wp.onboarded_at < p_to
  WHERE lsp.code = upper(btrim(p_lsp_code))
  GROUP BY pp.id, pp.emitra_id, pp.center_name, pp.shop_name, pp.owner_name,
           pp.district, pp.state, pp.status
  ORDER BY COALESCE(pp.center_name, pp.shop_name), pp.emitra_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_lsp_weekly_registrations(text, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_lsp_weekly_registrations(text, timestamptz, timestamptz) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
