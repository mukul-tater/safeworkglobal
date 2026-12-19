-- Add Worker access follows the shared eMitra status rule (see emitraCanAddWorkers):
-- every centre status except suspended/rejected may add workers. Registration or approval
-- is not a prerequisite, but admin restrictions are enforced server-side, not just in the UI.

DROP POLICY IF EXISTS "Partners insert own workers" ON public.partner_workers;
CREATE POLICY "Partners insert own workers"
  ON public.partner_workers FOR INSERT TO authenticated
  WITH CHECK (
    partner_profile_id IN (
      SELECT id FROM public.partner_profiles
      WHERE user_id = auth.uid() AND status NOT IN ('suspended', 'rejected')
    )
  );

DROP POLICY IF EXISTS "Partners update own workers" ON public.partner_workers;
CREATE POLICY "Partners update own workers"
  ON public.partner_workers FOR UPDATE TO authenticated
  USING (
    partner_profile_id IN (
      SELECT id FROM public.partner_profiles
      WHERE user_id = auth.uid() AND status NOT IN ('suspended', 'rejected')
    )
  )
  WITH CHECK (
    partner_profile_id IN (
      SELECT id FROM public.partner_profiles
      WHERE user_id = auth.uid() AND status NOT IN ('suspended', 'rejected')
    )
  );

DROP POLICY IF EXISTS "Partners manage own worker drafts" ON public.partner_worker_drafts;
CREATE POLICY "Partners manage own worker drafts"
  ON public.partner_worker_drafts FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    AND partner_profile_id IN (
      SELECT id FROM public.partner_profiles
      WHERE user_id = auth.uid() AND status NOT IN ('suspended', 'rejected')
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND partner_profile_id IN (
      SELECT id FROM public.partner_profiles
      WHERE user_id = auth.uid() AND status NOT IN ('suspended', 'rejected')
    )
  );

CREATE OR REPLACE FUNCTION public.partner_attach_registered_worker(
  p_worker_user_id uuid,
  p_full_name text,
  p_mobile text,
  p_email text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pp_id uuid;
  v_pp_status public.partner_status;
  v_org_id uuid;
  v_org_code text;
  v_can_add boolean;
  v_source text;
  v_digits text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.has_role(auth.uid(), 'partner') THEN
    RAISE EXCEPTION 'Only partners can attach registered workers';
  END IF;
  IF p_worker_user_id IS NULL THEN
    RAISE EXCEPTION 'Worker id is required';
  END IF;

  v_digits := regexp_replace(COALESCE(p_mobile, ''), '\D', '', 'g');
  IF length(v_digits) >= 10 THEN
    v_digits := right(v_digits, 10);
  END IF;

  SELECT id, status INTO v_pp_id, v_pp_status
  FROM public.partner_profiles
  WHERE user_id = auth.uid()
  LIMIT 1;

  IF v_pp_id IS NOT NULL AND v_pp_status IN ('suspended', 'rejected') THEN
    RAISE EXCEPTION 'This centre is not allowed to add workers';
  END IF;

  SELECT p.id, p.can_add_workers, pt.code
    INTO v_org_id, v_can_add, v_org_code
  FROM public.partners p
  JOIN public.partner_types pt ON pt.id = p.partner_type_id
  WHERE p.user_id = auth.uid()
  ORDER BY p.created_at DESC
  LIMIT 1;

  IF v_pp_id IS NULL AND v_org_id IS NULL THEN
    RAISE EXCEPTION 'No partner organisation found for this account';
  END IF;

  IF v_org_id IS NOT NULL AND COALESCE(v_can_add, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Adding workers is turned off for this centre';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.worker_profiles wp
    WHERE wp.user_id = p_worker_user_id
      AND (
        (wp.source_partner_id IS NOT NULL AND wp.source_partner_id IS DISTINCT FROM v_pp_id)
        OR (wp.added_by_org_id IS NOT NULL AND wp.added_by_org_id IS DISTINCT FROM v_org_id)
      )
  ) THEN
    RAISE EXCEPTION 'Worker is already attributed to another partner';
  END IF;

  IF v_org_id IS NOT NULL AND v_org_code IS DISTINCT FROM 'SEN' THEN
    v_source := 'partner';
    v_pp_id := NULL;
  ELSIF v_pp_id IS NOT NULL THEN
    v_source := 'emitra';
  ELSE
    v_source := 'partner';
  END IF;

  PERFORM set_config('safework.allow_partner_worker_attach', 'on', true);

  INSERT INTO public.worker_profiles (
    user_id, country, nationality, source_type, source_partner_id, added_by_org_id,
    onboarded_at, review_status
  )
  VALUES (
    p_worker_user_id,
    'India',
    'India',
    v_source,
    v_pp_id,
    v_org_id,
    now(),
    CASE WHEN v_source = 'emitra' THEN 'approved' ELSE 'not_required' END
  )
  ON CONFLICT (user_id) DO UPDATE SET
    source_type = CASE
      WHEN public.worker_profiles.source_type IN ('organic') THEN EXCLUDED.source_type
      ELSE public.worker_profiles.source_type
    END,
    source_partner_id = COALESCE(public.worker_profiles.source_partner_id, EXCLUDED.source_partner_id),
    added_by_org_id = COALESCE(public.worker_profiles.added_by_org_id, EXCLUDED.added_by_org_id),
    onboarded_at = COALESCE(public.worker_profiles.onboarded_at, EXCLUDED.onboarded_at),
    review_status = CASE
      WHEN public.worker_profiles.review_status IN ('not_required', 'pending')
        THEN EXCLUDED.review_status
      ELSE public.worker_profiles.review_status
    END;

  UPDATE public.profiles
     SET full_name = COALESCE(NULLIF(TRIM(p_full_name), ''), full_name),
         phone = COALESCE(NULLIF(v_digits, ''), phone),
         email = COALESCE(NULLIF(lower(TRIM(p_email)), ''), email),
         mobile_verified = true
   WHERE id = p_worker_user_id;
END;
$$;
