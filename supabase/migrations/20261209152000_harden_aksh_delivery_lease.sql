CREATE OR REPLACE FUNCTION public.claim_aksh_payment_delivery(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.lsp_payment_webhook_deliveries SET status='pending',updated_at=clock_timestamp()
    WHERE id=p_id AND attempts<10 AND (status='failed' OR (status='pending' AND ((attempts=0 AND updated_at=created_at) OR updated_at<clock_timestamp()-interval '2 minutes')));
  RETURN FOUND;
END;
$$;