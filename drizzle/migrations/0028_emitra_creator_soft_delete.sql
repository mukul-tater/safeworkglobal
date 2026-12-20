CREATE TABLE public.emitra_worker_archives (
 partner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 worker_id uuid NOT NULL,
 record_type text NOT NULL CHECK (record_type IN ('account','legacy')),
 archived boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (partner_user_id,worker_id,record_type)
);
GRANT SELECT ON public.emitra_worker_archives TO authenticated;
GRANT ALL ON public.emitra_worker_archives TO service_role;
ALTER TABLE public.emitra_worker_archives ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Centres read own removal markers" ON public.emitra_worker_archives FOR SELECT TO authenticated USING (partner_user_id = (select auth.uid()));
CREATE OR REPLACE FUNCTION public.emitra_set_worker_archived(p_worker_id uuid,p_record_type text DEFAULT 'account',p_archived boolean DEFAULT true) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE caller uuid := auth.uid(); owned boolean := false;
BEGIN
 IF caller IS NULL OR NOT public.has_role(caller,'partner'::app_role) THEN RAISE EXCEPTION 'eMitra access required'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.partner_profiles WHERE user_id=caller)
 AND NOT EXISTS (SELECT 1 FROM public.partners p JOIN public.partner_types t ON t.id=p.partner_type_id WHERE p.user_id=caller AND t.code='SEN') THEN RAISE EXCEPTION 'eMitra access required'; END IF;
 IF p_worker_id IS NULL OR p_record_type IS NULL OR p_record_type NOT IN ('account','legacy') OR p_archived IS NULL THEN RAISE EXCEPTION 'Invalid worker request'; END IF;
 IF p_record_type='account' THEN
  SELECT EXISTS (SELECT 1 FROM public.worker_profiles w WHERE w.user_id=p_worker_id AND (w.source_partner_id IN (SELECT id FROM public.partner_profiles WHERE user_id=caller) OR w.added_by_org_id IN (SELECT id FROM public.partners WHERE user_id=caller))) INTO owned;
  IF p_worker_id=caller OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=p_worker_id AND role IN ('admin','employer','partner','agent','interviewer')) THEN RAISE EXCEPTION 'Only created worker accounts can be removed'; END IF;
 ELSE
  SELECT EXISTS (SELECT 1 FROM public.partner_workers WHERE id=p_worker_id AND partner_profile_id IN (SELECT id FROM public.partner_profiles WHERE user_id=caller)) INTO owned;
 END IF;
 IF NOT owned THEN RAISE EXCEPTION 'You can only remove workers created by your centre'; END IF;
 INSERT INTO public.emitra_worker_archives(partner_user_id,worker_id,record_type,archived) VALUES(caller,p_worker_id,p_record_type,p_archived)
 ON CONFLICT(partner_user_id,worker_id,record_type) DO UPDATE SET archived=excluded.archived,updated_at=now();
END; $$;
REVOKE ALL ON FUNCTION public.emitra_set_worker_archived(uuid,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.emitra_set_worker_archived(uuid,text,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.partner_list_my_workers() RETURNS TABLE(user_id uuid,full_name text,phone text,email text,primary_work_type text,current_location text,current_city text,review_status text,review_rejection_reason text,review_notes text,source_partner_id uuid,added_by_org_id uuid,created_at timestamptz,updated_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT wp.user_id,pr.full_name,pr.phone,pr.email,wp.primary_work_type,wp.current_location,wp.current_city,wp.review_status,wp.review_rejection_reason,wp.review_notes,wp.source_partner_id,wp.added_by_org_id,wp.created_at,wp.updated_at FROM public.worker_profiles wp LEFT JOIN public.profiles pr ON pr.id=wp.user_id
 WHERE (wp.source_partner_id IN (SELECT id FROM public.partner_profiles WHERE user_id=auth.uid()) OR wp.added_by_org_id IN (SELECT id FROM public.partners WHERE user_id=auth.uid()))
 AND NOT EXISTS (SELECT 1 FROM public.emitra_worker_archives a WHERE a.partner_user_id=auth.uid() AND a.worker_id=wp.user_id AND a.record_type='account' AND a.archived);
$$;
CREATE OR REPLACE FUNCTION public.partner_manages_worker(_worker_user_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF _worker_user_id IS NULL OR NOT public.has_role(auth.uid(),'partner'::app_role) THEN RETURN false; END IF;
 RETURN EXISTS (SELECT 1 FROM public.worker_profiles wp WHERE wp.user_id=_worker_user_id AND (wp.source_partner_id IN (SELECT id FROM public.partner_profiles WHERE user_id=auth.uid()) OR wp.added_by_org_id IN (SELECT id FROM public.partners WHERE user_id=auth.uid())))
 AND NOT EXISTS (SELECT 1 FROM public.emitra_worker_archives a WHERE a.partner_user_id=auth.uid() AND a.worker_id=_worker_user_id AND a.record_type='account' AND a.archived);
END; $$;