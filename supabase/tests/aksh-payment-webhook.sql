-- Rollback-only: no payments, attribution changes or outgoing requests survive.
BEGIN;
SELECT set_config('app.verification_guard_bypass','1',true);
-- Set test.aksh_worker_id to an account created only for this check before running.
INSERT INTO public.worker_profiles(user_id) VALUES(current_setting('test.aksh_worker_id')::uuid) ON CONFLICT(user_id) DO NOTHING;
INSERT INTO public.worker_verification(user_id) VALUES(current_setting('test.aksh_worker_id')::uuid) ON CONFLICT(user_id) DO NOTHING;
DO $$
DECLARE worker_id uuid; partner_id uuid; delivery_id uuid; n int; queued bigint;
BEGIN
  worker_id := current_setting('test.aksh_worker_id')::uuid;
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
  IF NOT EXISTS(SELECT 1 FROM net.http_request_queue WHERE convert_from(body,'UTF8')::jsonb->>'delivery_id'=delivery_id::text) THEN RAISE EXCEPTION 'Payment must enqueue protected delivery'; END IF;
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
  worker_id := current_setting('test.aksh_worker_id')::uuid;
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
DO $$
DECLARE worker_id uuid := current_setting('test.aksh_worker_id')::uuid; partner_id uuid;
BEGIN
  INSERT INTO public.partner_profiles(user_id) VALUES(worker_id) RETURNING id INTO partner_id;
  UPDATE public.worker_profiles SET source_type='emitra',source_partner_id=partner_id WHERE user_id=worker_id;
  UPDATE public.worker_verification SET payment_status='pending',razorpay_payment_id='pay_unlinked_rollback_test' WHERE user_id=worker_id;
  UPDATE public.worker_verification SET payment_status='paid' WHERE user_id=worker_id;
  IF EXISTS(SELECT 1 FROM public.lsp_payment_webhook_deliveries WHERE payment_ref='pay_unlinked_rollback_test') THEN RAISE EXCEPTION 'Unlinked kiosk must not send a delivery'; END IF;
END;
$$;
DO $$
DECLARE delivery_id uuid;
BEGIN
  SELECT id INTO delivery_id FROM public.lsp_payment_webhook_deliveries WHERE payment_ref='pay_aksh_rollback_test';
  IF delivery_id IS NULL THEN RAISE EXCEPTION 'Expected test delivery'; END IF;
  UPDATE public.lsp_payment_webhook_deliveries SET status='failed' WHERE id=delivery_id;
  IF NOT public.claim_aksh_payment_delivery(delivery_id) THEN RAISE EXCEPTION 'Failed delivery must be claimable'; END IF;
  IF public.claim_aksh_payment_delivery(delivery_id) THEN RAISE EXCEPTION 'Concurrent claim must be refused'; END IF;
  IF NOT public.attempt_aksh_payment_delivery(delivery_id) THEN RAISE EXCEPTION 'Actual attempt must increment'; END IF;
  UPDATE public.lsp_payment_webhook_deliveries SET attempts=10,status='failed' WHERE id=delivery_id;
  IF public.claim_aksh_payment_delivery(delivery_id) OR public.attempt_aksh_payment_delivery(delivery_id) THEN RAISE EXCEPTION 'Ten-attempt cap must hold'; END IF;
  UPDATE public.lsp_payment_webhook_deliveries SET attempts=1,status='sent' WHERE id=delivery_id;
  IF public.claim_aksh_payment_delivery(delivery_id) THEN RAISE EXCEPTION 'Sent delivery must not be claimed'; END IF;
END;
$$;
ROLLBACK;
