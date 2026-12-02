-- Preserve the service charge that applied when a worker submitted each job application.
ALTER TABLE public.job_applications
  ADD COLUMN IF NOT EXISTS applied_service_charge numeric(12,2);

COMMENT ON COLUMN public.job_applications.applied_service_charge IS
  'Service charge captured from the job when this application was created; immutable afterward.';

-- Recover the best available historical amount. A paid journey has an authoritative
-- recorded amount; other rows use the job price still available at migration time.
UPDATE public.job_applications ja
SET applied_service_charge = COALESCE(
  (
    SELECT wv.payment_amount
    FROM public.worker_verification wv
    WHERE wv.user_id = ja.worker_id
      AND wv.journey_job_id = ja.job_id
      AND wv.payment_status = 'paid'
      AND wv.payment_amount > 0
    LIMIT 1
  ),
  (SELECT j.service_charge FROM public.jobs j WHERE j.id = ja.job_id),
  0
)
WHERE ja.applied_service_charge IS NULL;

CREATE OR REPLACE FUNCTION public.freeze_job_application_service_charge()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fee numeric;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT j.service_charge INTO v_fee
    FROM public.jobs j
    WHERE j.id = NEW.job_id;
    NEW.applied_service_charge := COALESCE(v_fee, 0);
  ELSE
    NEW.applied_service_charge := OLD.applied_service_charge;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_freeze_job_application_service_charge ON public.job_applications;
CREATE TRIGGER trg_freeze_job_application_service_charge
BEFORE INSERT OR UPDATE OF applied_service_charge, job_id ON public.job_applications
FOR EACH ROW EXECUTE FUNCTION public.freeze_job_application_service_charge();

-- Assessment checkout uses the application snapshot, never the mutable job price.
CREATE OR REPLACE FUNCTION public.assessment_fee_for_worker(p_user_id uuid)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_fee numeric;
BEGIN
  SELECT COALESCE(application.applied_service_charge, j.service_charge)
    INTO v_fee
    FROM public.worker_verification wv
    LEFT JOIN public.jobs j ON j.id = wv.journey_job_id
    LEFT JOIN LATERAL (
      SELECT ja.applied_service_charge
      FROM public.job_applications ja
      WHERE ja.worker_id = wv.user_id
        AND ja.job_id = wv.journey_job_id
      ORDER BY ja.applied_at DESC NULLS LAST
      LIMIT 1
    ) application ON true
   WHERE wv.user_id = p_user_id;

  IF v_fee IS NULL OR v_fee < 1 THEN
    RETURN 0;
  END IF;
  RETURN round(v_fee);
END;
$$;

NOTIFY pgrst, 'reload schema';
