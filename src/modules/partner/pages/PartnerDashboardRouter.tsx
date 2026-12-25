import { useEffect } from "react";
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useNavigate } from "react-router-dom";
import { useCurrentPartner } from "../hooks/useCurrentPartner";
import { partnerTypeConfig } from "../config/partnerTypes";

/**
 * /partner/dashboard is the single entry point after login.
 * It routes the partner to the correct landing page for their partner type.
 */
export default function PartnerDashboardRouter() {
  const { partner, loading } = useCurrentPartner();
  const navigate = useNavigate();
  const { user } = useAuth();
  const centre = useQuery({ queryKey: ['partner-dashboard-centre',user?.id], enabled: !!user?.id, queryFn: async () => {
    const { data,error } = await supabase.from('partner_profiles').select('source_lsp_id,lsp_verified_at').eq('user_id',user!.id).maybeSingle();
    if (error) throw new Error('Could not load your partner dashboard.');
    return data;
  } });

  useEffect(() => {
    if (loading || centre.isLoading || centre.isError) return;
    if (centre.data?.source_lsp_id && centre.data?.lsp_verified_at) {
      navigate('/emitra/dashboard', { replace: true });
      return;
    }
    if (!partner) {
      navigate("/partner/register", { replace: true });
      return;
    }
    if (partner.status !== "approved") {
      navigate("/partner/pending", { replace: true });
      return;
    }
    const cfg = partnerTypeConfig[partner.partner_type_code];
    navigate(cfg?.landing ?? "/partner/pending", { replace: true });
  }, [partner, loading, navigate, centre.data, centre.isLoading, centre.isError]);

  if (centre.isError) return <div className="p-12 text-center space-y-4"><p role="alert">Could not load your partner dashboard.</p><Button onClick={() => void centre.refetch()}>Retry dashboard</Button></div>;

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
    </div>
  );
}
