CREATE TABLE public.lsp_payment_webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_id uuid NOT NULL REFERENCES public.lsp_partners(id) ON DELETE CASCADE,
  worker_user_id uuid NOT NULL,
  partner_profile_id uuid,
  payment_ref text NOT NULL,
  event_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts int NOT NULL DEFAULT 0,
  last_http_status int,
  last_error text CHECK (length(last_error) <= 300),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lsp_id,payment_ref)
);
REVOKE ALL ON public.lsp_payment_webhook_deliveries FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.lsp_payment_webhook_deliveries TO service_role;
ALTER TABLE public.lsp_payment_webhook_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read payment webhook deliveries" ON public.lsp_payment_webhook_deliveries FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE INDEX ON public.lsp_payment_webhook_deliveries (status,created_at);

CREATE FUNCTION public.request_aksh_payment_webhook(p_body jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE webhook_secret text;
BEGIN
  webhook_secret := public.journey_email_webhook_secret();
  IF webhook_secret IS NULL THEN
    RAISE WARNING 'aksh payment webhook not configured';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := 'https://etpiadoqryvtlpmiuxia.supabase.co/functions/v1/aksh-payment-webhook',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || webhook_secret),
    body := p_body
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'aksh payment webhook enqueue failed';
END;
$$;
REVOKE ALL ON FUNCTION public.request_aksh_payment_webhook(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_aksh_payment_webhook(jsonb) TO service_role;

CREATE FUNCTION public.enqueue_aksh_payment_webhook() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE partner_id uuid; source_id uuid; payment_ref text; delivery_id uuid;
BEGIN
  SELECT p.id,l.id INTO partner_id,source_id
    FROM public.worker_profiles w JOIN public.partner_profiles p ON p.id=w.source_partner_id
    JOIN public.lsp_partners l ON l.id=p.source_lsp_id AND l.code='1STOPAKSH'
    WHERE w.user_id=NEW.user_id AND w.source_type='emitra';
  IF source_id IS NULL THEN RETURN NEW; END IF;
  payment_ref := nullif(NEW.razorpay_payment_id,'');
  IF payment_ref IS NULL THEN
    SELECT p.provider_ref INTO payment_ref FROM public.worker_assessment_payments p
      WHERE p.user_id=NEW.user_id AND p.status='paid' AND p.provider='razorpay'
      ORDER BY p.paid_at DESC NULLS LAST,p.created_at DESC LIMIT 1;
  END IF;
  IF payment_ref IS NULL THEN RETURN NEW; END IF;
  INSERT INTO public.lsp_payment_webhook_deliveries(lsp_id,worker_user_id,partner_profile_id,payment_ref,event_id)
    VALUES(source_id,NEW.user_id,partner_id,payment_ref,'aksh_pay_' || payment_ref)
    ON CONFLICT(lsp_id,payment_ref) DO NOTHING RETURNING id INTO delivery_id;
  IF delivery_id IS NOT NULL THEN
    PERFORM public.request_aksh_payment_webhook(jsonb_build_object('delivery_id',delivery_id));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'aksh payment delivery recording failed';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_aksh_payment_webhook() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_aksh_payment_webhook() TO service_role;
CREATE TRIGGER trg_enqueue_aksh_payment_webhook AFTER UPDATE OF payment_status ON public.worker_verification
FOR EACH ROW WHEN (OLD.payment_status IS DISTINCT FROM 'paid' AND NEW.payment_status='paid')
EXECUTE FUNCTION public.enqueue_aksh_payment_webhook();

-- Atomic two-minute lease prevents concurrent send/retry invocations. Attempts count actual HTTP tries only.
CREATE FUNCTION public.claim_aksh_payment_delivery(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.lsp_payment_webhook_deliveries SET status='pending',updated_at=now()
    WHERE id=p_id AND attempts<10 AND (status='failed' OR (status='pending' AND (attempts=0 AND updated_at=created_at OR updated_at<now()-interval '2 minutes')));
  RETURN FOUND;
END;
$$;
CREATE FUNCTION public.attempt_aksh_payment_delivery(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.lsp_payment_webhook_deliveries SET attempts=attempts+1,updated_at=now()
    WHERE id=p_id AND status='pending' AND attempts<10;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_aksh_payment_delivery(uuid),public.attempt_aksh_payment_delivery(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_aksh_payment_delivery(uuid),public.attempt_aksh_payment_delivery(uuid) TO service_role;

CREATE FUNCTION public.admin_retry_aksh_payment_webhooks() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF public.journey_email_webhook_secret() IS NULL THEN RAISE EXCEPTION 'Webhook authorization is not configured'; END IF;
  PERFORM public.request_aksh_payment_webhook('{"action":"retry_failed"}'::jsonb);
END;
$$;
CREATE FUNCTION public.admin_list_aksh_payment_webhooks(p_limit int DEFAULT 50,p_offset int DEFAULT 0)
RETURNS TABLE(id uuid,worker_name text,kiosk_id text,amount numeric,status text,attempts int,last_error text,sent_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
  RETURN QUERY SELECT d.id,p.full_name,k.emitra_id,pay.amount::numeric,d.status,d.attempts,d.last_error,d.sent_at
    FROM public.lsp_payment_webhook_deliveries d
    LEFT JOIN public.profiles p ON p.id=d.worker_user_id
    LEFT JOIN public.partner_profiles k ON k.id=d.partner_profile_id
    LEFT JOIN LATERAL (SELECT a.amount FROM public.worker_assessment_payments a WHERE a.user_id=d.worker_user_id AND a.provider_ref=d.payment_ref AND a.provider='razorpay' AND a.status='paid' ORDER BY a.paid_at DESC NULLS LAST LIMIT 1) pay ON true
    ORDER BY d.created_at DESC LIMIT greatest(1,least(p_limit,50)) OFFSET greatest(0,p_offset);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_retry_aksh_payment_webhooks(),public.admin_list_aksh_payment_webhooks(int,int) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_retry_aksh_payment_webhooks(),public.admin_list_aksh_payment_webhooks(int,int) TO authenticated,service_role;
