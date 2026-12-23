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
