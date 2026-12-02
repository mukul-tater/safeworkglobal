CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  admin_id uuid := auth.uid();
BEGIN
  IF NOT public.has_role(admin_id, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: admin role required';
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User id is required';
  END IF;
  IF p_user_id = admin_id THEN
    RAISE EXCEPTION 'Cannot delete your own account';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user_id AND role = 'admin'::app_role) THEN
    RAISE EXCEPTION 'Cannot delete admin users';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  DELETE FROM public.employer_worker_assignments
  WHERE worker_user_id = p_user_id OR assigned_by = p_user_id;

  DELETE FROM public.employer_org_members WHERE user_id = p_user_id;

  DELETE FROM public.employer_organizations
  WHERE owner_user_id = p_user_id
    AND NOT EXISTS (SELECT 1 FROM public.employer_org_members m WHERE m.org_id = employer_organizations.id);
  UPDATE public.employer_organizations SET owner_user_id = NULL WHERE owner_user_id = p_user_id;

  UPDATE public.employer_worker_access_rules SET created_by = NULL WHERE created_by = p_user_id;

  BEGIN
    UPDATE storage.objects SET owner = NULL WHERE owner = p_user_id;
  EXCEPTION
    WHEN undefined_column THEN NULL;
    WHEN undefined_table THEN NULL;
  END;

  -- Only remaining blocking reference to auth.users (NOT NULL, no cascade).
  DELETE FROM public.worker_job_offer_letters WHERE uploaded_by = p_user_id;

  DELETE FROM auth.users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS site_content_public_read ON public.site_content;
CREATE POLICY site_content_public_read ON public.site_content
  FOR SELECT TO anon, authenticated
  USING (id = 1);