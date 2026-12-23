CREATE OR REPLACE FUNCTION public.worker_can_apply_to_jobs(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    p_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = p_user_id
        AND ur.role = 'worker'::app_role
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = p_user_id
        AND ur.role IN (
          'partner'::app_role,
          'employer'::app_role,
          'admin'::app_role,
          'agent'::app_role,
          'interviewer'::app_role
        )
    )
    AND EXISTS (
      SELECT 1
      FROM public.worker_verification wv
      WHERE wv.user_id = p_user_id
        AND wv.essentials_completed_at IS NOT NULL
        AND wv.stage IS DISTINCT FROM 'essentials'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.worker_profiles wp
      WHERE wp.user_id = p_user_id
        AND wp.source_type = 'emitra'
        AND COALESCE(wp.review_status, 'not_required') IN ('pending', 'rejected')
    );
$function$;

COMMENT ON FUNCTION public.worker_can_apply_to_jobs(uuid) IS
  'Job-application eligibility. Only an account whose role is worker may be an application subject; partner, employer, admin, agent and interviewer accounts are never eligible. Partners may still apply on behalf of a worker they manage, and that worker''s own eligibility is what is checked. eMitra-created workers stay eligible once Essentials are finished and centre review is not pending or rejected.';