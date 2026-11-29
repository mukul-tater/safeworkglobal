-- Record which contextual privacy notice was shown when a worker submitted KYC.
ALTER TABLE public.worker_profiles
  ADD COLUMN IF NOT EXISTS kyc_consent_notice_version text,
  ADD COLUMN IF NOT EXISTS kyc_consent_recorded_by uuid,
  ADD COLUMN IF NOT EXISTS worker_profile_notice_version text,
  ADD COLUMN IF NOT EXISTS worker_profile_notice_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS worker_profile_notice_recorded_by uuid;

COMMENT ON COLUMN public.worker_profiles.kyc_consent_notice_version IS
  'Version of the contextual KYC privacy notice accepted by the worker; NULL for historical consent records without version evidence.';
COMMENT ON COLUMN public.worker_profiles.kyc_consent_recorded_by IS
  'Authenticated account that recorded KYC consent; may be a partner representative in assisted onboarding.';
COMMENT ON COLUMN public.worker_profiles.worker_profile_notice_version IS
  'Version of the worker profile data notice acknowledged before submitting profile essentials.';
COMMENT ON COLUMN public.worker_profiles.worker_profile_notice_accepted_at IS
  'Time the worker profile data notice was acknowledged.';
COMMENT ON COLUMN public.worker_profiles.worker_profile_notice_recorded_by IS
  'Authenticated account that recorded the worker profile notice acknowledgement.';

ALTER TABLE public.partner_profiles
  ADD COLUMN IF NOT EXISTS partner_privacy_notice_version text,
  ADD COLUMN IF NOT EXISTS partner_privacy_notice_accepted_at timestamptz;

ALTER TABLE public.partner_profiles_ext
  ADD COLUMN IF NOT EXISTS partner_privacy_notice_version text,
  ADD COLUMN IF NOT EXISTS partner_privacy_notice_accepted_at timestamptz;

COMMENT ON COLUMN public.partner_profiles.partner_privacy_notice_version IS
  'Version of the contextual E-Mitra partner privacy notice accepted at onboarding.';
COMMENT ON COLUMN public.partner_profiles.partner_privacy_notice_accepted_at IS
  'Time at which the partner accepted the contextual privacy notice.';
COMMENT ON COLUMN public.partner_profiles_ext.partner_privacy_notice_version IS
  'Version of the contextual partner privacy notice accepted during legacy partner onboarding.';
COMMENT ON COLUMN public.partner_profiles_ext.partner_privacy_notice_accepted_at IS
  'Time at which a partner accepted the contextual privacy notice.';

NOTIFY pgrst, 'reload schema';
