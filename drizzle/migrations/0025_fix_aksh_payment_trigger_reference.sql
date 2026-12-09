CREATE OR REPLACE FUNCTION public.enqueue_aksh_payment_webhook() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE partner_id uuid; source_id uuid; v_payment_ref text; delivery_id uuid;
BEGIN
  SELECT p.id,l.id INTO partner_id,source_id
    FROM public.worker_profiles w JOIN public.partner_profiles p ON p.id=w.source_partner_id
    JOIN public.lsp_partners l ON l.id=p.source_lsp_id AND l.code='1STOPAKSH'
    WHERE w.user_id=NEW.user_id AND w.source_type='emitra';
  IF source_id IS NULL THEN RETURN NEW; END IF;
  v_payment_ref := nullif(NEW.razorpay_payment_id,'');
  IF v_payment_ref IS NULL THEN
    SELECT p.provider_ref INTO v_payment_ref FROM public.worker_assessment_payments p
      WHERE p.user_id=NEW.user_id AND p.status='paid' AND p.provider='razorpay'
      ORDER BY p.paid_at DESC NULLS LAST,p.created_at DESC LIMIT 1;
  END IF;
  IF v_payment_ref IS NULL THEN RETURN NEW; END IF;
  INSERT INTO public.lsp_payment_webhook_deliveries(lsp_id,worker_user_id,partner_profile_id,payment_ref,event_id)
    VALUES(source_id,NEW.user_id,partner_id,v_payment_ref,'aksh_pay_' || v_payment_ref)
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