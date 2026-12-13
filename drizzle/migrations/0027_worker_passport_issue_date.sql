ALTER TABLE public.worker_profiles ADD COLUMN IF NOT EXISTS passport_issue_date date;
COMMENT ON COLUMN public.worker_profiles.passport_issue_date IS 'Passport issue date provided by the worker; no historical date inferred.';
CREATE OR REPLACE FUNCTION public.validate_worker_passport_details() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.passport_issue_date IS NOT NULL THEN
  IF NEW.passport_issue_date > CURRENT_DATE THEN RAISE EXCEPTION 'Passport issue date cannot be in the future'; END IF;
  IF NEW.passport_expiry IS NULL OR NEW.passport_issue_date >= NEW.passport_expiry THEN RAISE EXCEPTION 'Passport expiry must be after issue date'; END IF;
  IF NEW.ecr_category IS NULL OR NEW.ecr_category NOT IN ('ECR','ECNR') THEN RAISE EXCEPTION 'Select passport category ECR or ECNR'; END IF;
  IF NEW.passport_number IS NULL OR NEW.passport_number !~ '^[A-Z0-9]{6,9}$' THEN RAISE EXCEPTION 'Enter a valid passport number'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_worker_passport_details() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_worker_passport_details BEFORE INSERT OR UPDATE OF passport_issue_date, passport_expiry, passport_number, ecr_category ON public.worker_profiles FOR EACH ROW EXECUTE FUNCTION public.validate_worker_passport_details();