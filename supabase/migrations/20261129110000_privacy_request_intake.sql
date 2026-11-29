CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  request_type text NOT NULL CHECK (request_type IN ('access', 'correction', 'erasure', 'withdraw_consent', 'grievance', 'nomination')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 2000),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_review', 'waiting_for_requester', 'completed', 'declined')),
  response_summary text CHECK (char_length(response_summary) <= 2000),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

COMMENT ON TABLE public.privacy_requests IS
  'Authenticated Data Principal rights and grievance requests; access is limited to the requester and admins.';
COMMENT ON COLUMN public.privacy_requests.details IS
  'Short description only. Do not submit passwords, Aadhaar/PAN values, or document images.';

CREATE INDEX IF NOT EXISTS privacy_requests_status_created_idx
  ON public.privacy_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS privacy_requests_requester_created_idx
  ON public.privacy_requests (requester_id, created_at DESC);

ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Requesters create own privacy requests" ON public.privacy_requests;
CREATE POLICY "Requesters create own privacy requests"
  ON public.privacy_requests FOR INSERT TO authenticated
  WITH CHECK (
    requester_id = auth.uid()
    AND status = 'received'
    AND response_summary IS NULL
    AND assigned_to IS NULL
    AND closed_at IS NULL
  );

DROP POLICY IF EXISTS "Requesters view own privacy requests" ON public.privacy_requests;
CREATE POLICY "Requesters view own privacy requests"
  ON public.privacy_requests FOR SELECT TO authenticated
  USING (requester_id = auth.uid());

DROP POLICY IF EXISTS "Admins manage privacy requests" ON public.privacy_requests;
CREATE POLICY "Admins manage privacy requests"
  ON public.privacy_requests FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

REVOKE ALL ON public.privacy_requests FROM anon, authenticated, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.privacy_requests TO authenticated;
GRANT ALL ON public.privacy_requests TO service_role;

CREATE OR REPLACE FUNCTION public.set_privacy_request_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IN ('completed', 'declined') AND OLD.status NOT IN ('completed', 'declined') THEN
    NEW.closed_at := now();
  ELSIF NEW.status NOT IN ('completed', 'declined') THEN
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_privacy_request_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    IF TG_OP <> 'INSERT' OR auth.uid() IS NULL OR NEW.requester_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Only admins may update privacy requests';
    END IF;
    NEW.status := 'received';
    NEW.response_summary := NULL;
    NEW.assigned_to := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_privacy_request_guard_write ON public.privacy_requests;
CREATE TRIGGER trg_privacy_request_guard_write
  BEFORE INSERT OR UPDATE ON public.privacy_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_privacy_request_write();

DROP TRIGGER IF EXISTS trg_privacy_request_updated_at ON public.privacy_requests;
CREATE TRIGGER trg_privacy_request_updated_at
  BEFORE UPDATE ON public.privacy_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_privacy_request_updated_at();

NOTIFY pgrst, 'reload schema';
