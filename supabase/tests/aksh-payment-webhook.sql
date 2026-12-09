-- Rollback-only: no payments, attribution changes or outgoing requests survive.
BEGIN;
SELECT set_config('app.verification_guard_bypass','1',true);
DO $$
DECLARE worker_id uuid; partner_id uuid; delivery_id uuid; n int; queued bigint;
BEGIN
  SELECT v.user_id INTO worker_id FROM public.worker_verification v JOIN public.worker_profiles w ON w.user_id=v.user_id LIMIT 1;
  SELECT p.id INTO partner_id FROM public.partner_profiles p JOIN public.lsp_partners l ON l.id=p.source_lsp_id WHERE l.code='1STOPAKSH' LIMIT 1;
  IF worker_id IS NULL OR partner_id IS NULL THEN RAISE EXCEPTION 'Test requires an existing worker journey and 1StopAksh partner'; END IF;
  UPDATE public.worker_profiles SET source_type='emitra',source_partner_id=partner_id WHERE user_id=worker_id;
  INSERT INTO public.worker_assessment_payments(user_id,amount,currency,status,provider,provider_ref,paid_at)
    VALUES(worker_id,36285,'INR','paid','razorpay','pay_aksh_rollback_test',now());
  UPDATE public.worker_verification SET payment_status='pending',razorpay_payment_id='pay_aksh_rollback_test' WHERE user_id=worker_id;
  SELECT count(*) INTO queued FROM net.http_request_queue;
  UPDATE public.worker_verification SET payment_status='paid' WHERE user_id=worker_id;
  SELECT count(*),min(id::text)::uuid INTO n,delivery_id FROM public.lsp_payment_webhook_deliveries WHERE payment_ref='pay_aksh_rollback_test';
  IF n<>1 THEN RAISE EXCEPTION 'New 1StopAksh payment must create one delivery'; END IF;
  IF NOT EXISTS(SELECT 1 FROM net.http_request_queue WHERE body::jsonb->>'delivery_id'=delivery_id::text) THEN RAISE EXCEPTION 'Payment must enqueue protected delivery'; END IF;
  UPDATE public.worker_verification SET payment_status='paid' WHERE user_id=worker_id;
  UPDATE public.worker_verification SET payment_status='pending' WHERE user_id=worker_id;
  UPDATE public.worker_verification SET payment_status='paid' WHERE user_id=worker_id;
  SELECT count(*) INTO n FROM public.lsp_payment_webhook_deliveries WHERE payment_ref='pay_aksh_rollback_test';
  IF n<>1 THEN RAISE EXCEPTION 'Verify/recover must not duplicate delivery'; END IF;
  IF (SELECT count(*) FROM net.http_request_queue) <> queued+1 THEN RAISE EXCEPTION 'Verify/recover must not enqueue duplicates'; END IF;
END;
$$;
DO $$
DECLARE worker_id uuid; n int;
BEGIN
  SELECT user_id INTO worker_id FROM public.worker_verification LIMIT 1;
  UPDATE public.worker_profiles SET source_type='organic',source_partner_id=NULL WHERE user_id=worker_id;
  UPDATE public.worker_verification SET payment_status='pending',razorpay_payment_id='pay_organic_rollback_test' WHERE user_id=worker_id;
  UPDATE public.worker_verification SET payment_status='paid' WHERE user_id=worker_id;
  SELECT count(*) INTO n FROM public.lsp_payment_webhook_deliveries WHERE payment_ref='pay_organic_rollback_test';
  IF n<>0 THEN RAISE EXCEPTION 'Organic worker must not send a delivery'; END IF;
END;
$$;
DO $$
BEGIN
  IF has_table_privilege('anon','public.lsp_payment_webhook_deliveries','SELECT') THEN RAISE EXCEPTION 'Anonymous users must not read deliveries'; END IF;
  IF has_table_privilege('authenticated','public.lsp_payment_webhook_deliveries','UPDATE') THEN RAISE EXCEPTION 'Browser must not change deliveries'; END IF;
  IF has_function_privilege('authenticated','public.request_aksh_payment_webhook(jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Browser must not call private sender'; END IF;
  IF has_function_privilege('anon','public.admin_retry_aksh_payment_webhooks()','EXECUTE') THEN RAISE EXCEPTION 'Anonymous users must not request retries'; END IF;
END;
$$;
ROLLBACK;
