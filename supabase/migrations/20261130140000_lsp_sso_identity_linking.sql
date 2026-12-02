-- Short-lived OIDC transactions and stable external identity linkage for LSP SSO.

CREATE TABLE IF NOT EXISTS public.lsp_sso_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  state_hash text NOT NULL UNIQUE,
  nonce text NOT NULL,
  pkce_verifier text NOT NULL,
  redirect_uri text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lsp_sso_transactions_expiry_idx ON public.lsp_sso_transactions(expires_at);

-- Replay protection for authenticated one-time encrypted launch assertions.
CREATE TABLE IF NOT EXISTS public.lsp_sso_replay_nonces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  jti_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lsp_id, jti_hash)
);
CREATE INDEX IF NOT EXISTS lsp_sso_replay_nonces_expiry_idx ON public.lsp_sso_replay_nonces(expires_at);

CREATE TABLE IF NOT EXISTS public.lsp_external_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  issuer text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emitra_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lsp_id, issuer, subject),
  UNIQUE (lsp_id, user_id)
);

CREATE INDEX IF NOT EXISTS lsp_external_identities_user_idx ON public.lsp_external_identities(user_id);

ALTER TABLE public.lsp_sso_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lsp_external_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lsp_sso_replay_nonces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lsp_sso_transactions, public.lsp_external_identities, public.lsp_sso_replay_nonces FROM anon, authenticated, PUBLIC;
GRANT ALL ON public.lsp_sso_transactions, public.lsp_external_identities, public.lsp_sso_replay_nonces TO service_role;

CREATE OR REPLACE FUNCTION public.lsp_log_sso_event(p_lsp_code text, p_success boolean, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.lsp_launch_logs(lsp_id, lsp_code, success, reason)
  SELECT id, code, p_success, left(p_reason, 80)
  FROM public.lsp_partners WHERE code = upper(btrim(p_lsp_code));
END $$;

REVOKE ALL ON FUNCTION public.lsp_log_sso_event(text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lsp_log_sso_event(text, boolean, text) TO service_role;

NOTIFY pgrst, 'reload schema';
