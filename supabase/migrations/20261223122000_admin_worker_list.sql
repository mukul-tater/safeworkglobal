-- Paged admin worker list. Lists accounts holding the worker role (with or without a
-- worker_profiles row, which shows as pending onboarding), so the admin Workers page
-- keeps listing exactly the accounts it listed before server-side paging.

CREATE OR REPLACE FUNCTION public.admin_list_workers_page(
  p_search text DEFAULT NULL,
  p_status text DEFAULT 'all',
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (user_id uuid, total bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_q text := btrim(coalesce(p_search, ''));
  v_like text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(p_status, 'all') NOT IN ('all', 'onboarded', 'pending') THEN
    RAISE EXCEPTION 'Unknown status filter.' USING ERRCODE = '22023';
  END IF;

  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  RETURN QUERY
  SELECT ur.user_id, count(*) OVER ()
  FROM public.user_roles ur
  LEFT JOIN public.worker_profiles wp ON wp.user_id = ur.user_id
  LEFT JOIN public.profiles p ON p.id = ur.user_id
  WHERE ur.role = 'worker'::app_role
    AND (
      coalesce(p_status, 'all') = 'all'
      OR (p_status = 'onboarded' AND wp.onboarding_completed IS TRUE)
      OR (p_status = 'pending' AND wp.onboarding_completed IS NOT TRUE)
    )
    AND (
      v_q = ''
      OR p.full_name ILIKE v_like
      OR p.email ILIKE v_like
      OR p.phone ILIKE v_like
      OR wp.primary_work_type ILIKE v_like
      OR wp.primary_skill ILIKE v_like
      OR wp.source_type ILIKE v_like
      OR EXISTS (
        SELECT 1 FROM public.partner_profiles pp
        WHERE pp.id = wp.source_partner_id
          AND (pp.center_name ILIKE v_like OR pp.agency_name ILIKE v_like OR pp.owner_name ILIKE v_like
               OR pp.partner_code ILIKE v_like OR pp.emitra_id ILIKE v_like)
      )
      OR EXISTS (
        SELECT 1 FROM public.partners o
        WHERE o.id = wp.added_by_org_id AND o.partner_code ILIKE v_like
      )
    )
  ORDER BY coalesce(p.created_at, ur.created_at) DESC NULLS LAST, ur.user_id
  LIMIT least(greatest(coalesce(p_limit, 25), 1), 500)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_worker_counts()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'total', count(*),
      'onboarded', count(*) FILTER (WHERE wp.onboarding_completed IS TRUE),
      'pending', count(*) FILTER (WHERE wp.onboarding_completed IS NOT TRUE)
    )
    FROM public.user_roles ur
    LEFT JOIN public.worker_profiles wp ON wp.user_id = ur.user_id
    WHERE ur.role = 'worker'::app_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_workers_page(text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_worker_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_workers_page(text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_worker_counts() TO authenticated, service_role;

-- Paged admin user list. The account type is worked out exactly as the Users page
-- labels it (partner organisation type first, then role, default worker), so the
-- type filter always matches the label on each row.
CREATE OR REPLACE FUNCTION public.admin_account_kind(p_role text, p_partner_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN upper(coalesce(p_partner_code, '')) = 'SEN' THEN 'emitra'
    WHEN upper(coalesce(p_partner_code, '')) = 'SSVN' THEN 'trade_test'
    WHEN upper(coalesce(p_partner_code, '')) = 'SRN' THEN 'ra'
    WHEN upper(coalesce(p_partner_code, '')) IN ('ITI', 'CONSULTANT', 'SEN_GLOBAL') THEN 'partner'
    WHEN p_role IN ('partner', 'employer', 'admin', 'agent', 'interviewer') THEN p_role
    ELSE 'worker'
  END;
$$;

-- Every account with its role, partner type, account kind and disabled flag.
-- Internal: called only by the admin functions below, which check the caller.
CREATE OR REPLACE FUNCTION public.admin_user_kind_rows(p_search text DEFAULT NULL)
RETURNS TABLE (user_id uuid, created_at timestamptz, role text, partner_code text, kind text, is_disabled boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH q AS (
    SELECT btrim(coalesce(p_search, '')) AS term
  ), base AS (
    SELECT p.id AS uid, p.created_at AS created,
      (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = p.id
        ORDER BY CASE ur.role::text
          WHEN 'admin' THEN 1 WHEN 'employer' THEN 2 WHEN 'partner' THEN 3
          WHEN 'agent' THEN 4 WHEN 'interviewer' THEN 5 ELSE 6 END
        LIMIT 1) AS urole,
      (SELECT upper(pt.code) FROM public.partners pa
        JOIN public.partner_types pt ON pt.id = pa.partner_type_id
        WHERE pa.user_id = p.id
        ORDER BY pa.created_at, pa.id
        LIMIT 1) AS pcode,
      EXISTS (
        SELECT 1 FROM public.user_moderation m
        WHERE m.user_id = p.id AND m.is_active IS TRUE AND m.action IN ('banned', 'blocked', 'suspended')
      ) AS disabled
    FROM public.profiles p, q
    WHERE q.term = ''
       OR p.full_name ILIKE '%' || replace(replace(replace(q.term, '\', '\\'), '%', '\%'), '_', '\_') || '%'
       OR p.email ILIKE '%' || replace(replace(replace(q.term, '\', '\\'), '%', '\%'), '_', '\_') || '%'
       OR p.phone ILIKE '%' || replace(replace(replace(q.term, '\', '\\'), '%', '\%'), '_', '\_') || '%'
  )
  SELECT b.uid, b.created, b.urole, b.pcode, public.admin_account_kind(b.urole, b.pcode), b.disabled
  FROM base b;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_users_page(
  p_search text DEFAULT NULL,
  p_kind text DEFAULT 'all',
  p_status text DEFAULT 'all',
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (user_id uuid, role text, partner_code text, kind text, is_disabled boolean, total bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(p_status, 'all') NOT IN ('all', 'active', 'banned') THEN
    RAISE EXCEPTION 'Unknown status filter.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT r.user_id, r.role, r.partner_code, r.kind, r.is_disabled, count(*) OVER ()
  FROM public.admin_user_kind_rows(p_search) r
  WHERE (coalesce(p_kind, 'all') = 'all' OR r.kind = p_kind)
    AND (coalesce(p_status, 'all') = 'all'
         OR (p_status = 'banned' AND r.is_disabled)
         OR (p_status = 'active' AND NOT r.is_disabled))
  ORDER BY r.created_at DESC NULLS LAST, r.user_id
  LIMIT least(greatest(coalesce(p_limit, 25), 1), 500)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_user_kind_counts()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;
  WITH r AS (SELECT * FROM public.admin_user_kind_rows(NULL))
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM r),
    'disabled', (SELECT count(*) FROM r WHERE r.is_disabled),
    'by_kind', coalesce((SELECT jsonb_object_agg(x.kind, x.cnt) FROM (SELECT r.kind, count(*) AS cnt FROM r GROUP BY r.kind) x), '{}'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_account_kind(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_user_kind_rows(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_users_page(text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_user_kind_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_account_kind(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_user_kind_rows(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_users_page(text, text, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_user_kind_counts() TO authenticated, service_role;
