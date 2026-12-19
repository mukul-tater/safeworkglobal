-- Push payment / stage / deployment snapshots of 1StopAksh-attributed workers to 1StopAksh (txnData).
--
-- Trigger: committed worker_verification changes (payment_status → paid, then stage or
-- deployed_at changes after payment) for workers whose eMitra partner is linked to 1STOPAKSH.
-- One delivery row per event; its txn_key is the unique key sent to 1StopAksh for duplicate checks.
-- Sending is asynchronous via pg_net → aksh-txn-webhook, so a delivery problem can never
-- roll back or block a payment.
--
-- One-time ops: reuses the existing journey_email_webhook_secret (Vault) and the
-- JOURNEY_EMAIL_WEBHOOK_SECRET / AKSH_CLIENT_KEY edge function secrets.
-- Optional: AKSH_TXN_URL (defaults to https://1stopaksh.in/api/safeGlobal/txnData),
-- AKSH_WEBHOOK_SECRET (adds an HMAC X-SafeGlobal-Signature header).

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.lsp_txn_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_key text NOT NULL UNIQUE,
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  partner_profile_id uuid REFERENCES public.partner_profiles(id) ON DELETE SET NULL,
  worker_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN (
    'service_charge.paid', 'worker.stage_changed', 'worker.deployed', 'worker.undeployed'
  )),
  event_ref text NOT NULL,
  event_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_http_status integer,
  last_error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (worker_user_id, event_type, event_ref)
);

CREATE INDEX IF NOT EXISTS lsp_txn_deliveries_status_idx
  ON public.lsp_txn_deliveries(status, updated_at) WHERE status <> 'sent';
CREATE INDEX IF NOT EXISTS lsp_txn_deliveries_worker_idx ON public.lsp_txn_deliveries(worker_user_id);

ALTER TABLE public.lsp_txn_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lsp_txn_deliveries FROM anon, authenticated, PUBLIC;
GRANT ALL ON public.lsp_txn_deliveries TO service_role;
GRANT SELECT ON public.lsp_txn_deliveries TO authenticated;

DROP POLICY IF EXISTS "Admins read lsp_txn_deliveries" ON public.lsp_txn_deliveries;
CREATE POLICY "Admins read lsp_txn_deliveries"
  ON public.lsp_txn_deliveries FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Fire-and-forget call to the edge function (pg_net sends after commit).
CREATE OR REPLACE FUNCTION public.request_aksh_txn_delivery(p_body jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  webhook_secret text;
  project_url text := 'https://etpiadoqryvtlpmiuxia.supabase.co';
BEGIN
  webhook_secret := public.journey_email_webhook_secret();
  IF webhook_secret IS NULL THEN
    RAISE WARNING 'aksh txn push skipped: journey_email_webhook_secret is not set';
    RETURN;
  END IF;

  BEGIN
    PERFORM net.http_post(
      url := project_url || '/functions/v1/aksh-txn-webhook',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || webhook_secret
      ),
      body := p_body
    );
  EXCEPTION WHEN undefined_function OR invalid_schema_name THEN
    RAISE WARNING 'aksh txn push skipped: pg_net is not available';
  WHEN OTHERS THEN
    RAISE WARNING 'aksh txn push request failed: %', SQLERRM;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.request_aksh_txn_delivery(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_aksh_txn_delivery(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_aksh_txn_from_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event text;
  v_ref text;
  v_key text;
  v_partner_id uuid;
  v_lsp_id uuid;
  v_delivery_id uuid;
BEGIN
  BEGIN
    -- One event per committed row change. Payment wins because the payment RPC also moves the stage.
    IF NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid' THEN
      v_event := 'service_charge.paid';
      SELECT wap.provider_ref INTO v_ref
        FROM public.worker_assessment_payments wap
       WHERE wap.user_id = NEW.user_id AND wap.status = 'paid'
       ORDER BY wap.paid_at DESC NULLS LAST, wap.created_at DESC
       LIMIT 1;
      v_ref := coalesce(nullif(trim(v_ref), ''), nullif(trim(NEW.razorpay_payment_id), ''),
                        'wv:' || NEW.id::text || ':' || extract(epoch FROM coalesce(NEW.paid_at, now()))::bigint);
      v_key := 'SWG-PAY-' || v_ref;
    ELSIF NEW.payment_status IS DISTINCT FROM 'paid' THEN
      -- Status updates are only reported for workers who have paid the service charge.
      RETURN NEW;
    ELSIF NEW.deployed_at IS DISTINCT FROM OLD.deployed_at THEN
      IF NEW.deployed_at IS NOT NULL THEN
        v_event := 'worker.deployed';
        v_ref := 'deployed@' || (extract(epoch FROM NEW.deployed_at) * 1000)::bigint;
        v_key := 'SWG-DEP-';
      ELSE
        v_event := 'worker.undeployed';
        v_ref := 'undeployed@' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
        v_key := 'SWG-UND-';
      END IF;
    ELSIF NEW.stage IS DISTINCT FROM OLD.stage THEN
      v_event := 'worker.stage_changed';
      v_ref := coalesce(NEW.stage, 'none') || '@' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
      v_key := 'SWG-STG-';
    ELSE
      RETURN NEW;
    END IF;

    SELECT pp.id, l.id INTO v_partner_id, v_lsp_id
      FROM public.worker_profiles wp
      JOIN public.partner_profiles pp ON pp.id = wp.source_partner_id
      JOIN public.lsp_partners l ON l.id = pp.source_lsp_id AND l.code = '1STOPAKSH'
     WHERE wp.user_id = NEW.user_id
     LIMIT 1;
    IF v_lsp_id IS NULL THEN
      RETURN NEW;
    END IF;

    IF v_event <> 'service_charge.paid' THEN
      v_key := v_key || replace(gen_random_uuid()::text, '-', '');
    END IF;

    INSERT INTO public.lsp_txn_deliveries (txn_key, lsp_id, partner_profile_id, worker_user_id, event_type, event_ref)
    VALUES (left(v_key, 200), v_lsp_id, v_partner_id, NEW.user_id, v_event, v_ref)
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_delivery_id;

    IF v_delivery_id IS NOT NULL THEN
      PERFORM public.request_aksh_txn_delivery(jsonb_build_object('delivery_id', v_delivery_id));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Never block a payment or journey update because of the 1StopAksh push.
    RAISE WARNING 'aksh txn enqueue failed: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_aksh_txn_from_verification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enqueue_aksh_txn ON public.worker_verification;
CREATE TRIGGER trg_enqueue_aksh_txn
  AFTER UPDATE OF payment_status, stage, deployed_at ON public.worker_verification
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_aksh_txn_from_verification();

-- Admin: resend failed/pending deliveries now.
CREATE OR REPLACE FUNCTION public.admin_retry_aksh_txn_deliveries()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  SELECT count(*) INTO v_count FROM public.lsp_txn_deliveries WHERE status IN ('failed', 'pending') AND attempts < 10;
  IF v_count > 0 THEN
    PERFORM public.request_aksh_txn_delivery(jsonb_build_object('action', 'retry_failed'));
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_retry_aksh_txn_deliveries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_retry_aksh_txn_deliveries() TO authenticated;

NOTIFY pgrst, 'reload schema';
