import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, IndianRupee, Users, Store, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { loadEmitraMetrics } from '@/lib/adminAnalytics';
import { AdminAnalyticsError } from '@/components/admin/AdminAnalyticsError';

function inr(n: number) { return `₹${Number(n || 0).toLocaleString('en-IN')}`; }


export default function AdminEmitraAnalytics() {
  const metrics = useQuery({ queryKey: ['admin-emitra-metrics'], queryFn: loadEmitraMetrics });
  const rewardConfig = useQuery({
    queryKey: ['admin-partner-reward-config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('partner_reward_config').select('placement_reward_amount').eq('id', true).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
  const [reward, setReward] = useState('');
  const [savingCfg, setSavingCfg] = useState(false);

  useEffect(() => {
    if (rewardConfig.data?.placement_reward_amount != null) setReward(String(rewardConfig.data.placement_reward_amount));
  }, [rewardConfig.data]);

  const saveCfg = async () => {
    const amount = Number(reward);
    if (!reward.trim() || !Number.isFinite(amount) || amount < 0) {
      toast.error('Enter a valid reward amount');
      return;
    }
    setSavingCfg(true);
    try {
      const { error } = await supabase.from('partner_reward_config')
        .update({ placement_reward_amount: amount, updated_at: new Date().toISOString() })
        .eq('id', true);
      if (error) throw new Error(error.message);
      toast.success('Reward updated');
      void rewardConfig.refetch();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); }
    finally { setSavingCfg(false); }
  };

  const m = metrics.data;

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">eMitra Analytics</h1>
      <p className="text-sm text-muted-foreground mb-5">Partner, worker, and reward metrics across the eMitra network.</p>

      {metrics.isPending ? (
        <div className="py-20 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
      ) : metrics.isError || !m ? (
        <AdminAnalyticsError error={metrics.error} onRetry={() => void metrics.refetch()} retrying={metrics.isFetching} />
      ) : (
        <>
          <Section title="Partner Metrics" icon={<Store className="h-5 w-5" />}>
            <Stat label="Total Partners" value={m.partners.total} />
            <Stat label="Pending" value={m.partners.pending} />
            <Stat label="Approved" value={m.partners.approved} />
            <Stat label="Suspended" value={m.partners.suspended} />
            <Stat label="Rejected" value={m.partners.rejected} />
          </Section>
          <Section title="Worker Metrics" icon={<Users className="h-5 w-5" />}>
            <Stat label="Onboarded via eMitra" value={m.workers.total} />
            <Stat label="Pending Review" value={m.workers.pending} />
            <Stat label="Approved" value={m.workers.approved} />
            <Stat label="Rejected" value={m.workers.rejected} />
          </Section>
          <Section title="Reward Metrics" icon={<IndianRupee className="h-5 w-5" />}>
            <Stat label="Total Generated" value={inr(m.rewards.generated)} />
            <Stat label="Total Paid" value={inr(m.withdrawals.paid)} />
            <Stat label="Pending Withdrawals" value={inr(m.withdrawals.pending)} />
            <Stat label="Outstanding" value={inr(m.rewards.outstanding)} />
          </Section>
        </>
      )}

      <Card className="p-5 mt-6">
        <div className="flex items-center gap-2 mb-3"><Wallet className="h-5 w-5" /><h2 className="font-semibold">Reward Configuration</h2></div>
        {rewardConfig.isError ? (
          <AdminAnalyticsError
            title="Reward configuration could not be loaded"
            error={rewardConfig.error}
            onRetry={() => void rewardConfig.refetch()}
            retrying={rewardConfig.isFetching}
          />
        ) : (
          <div className="flex items-end gap-3 flex-wrap">
            <div className="space-y-1.5">
              <Label>Reward per successful placement (₹)</Label>
              <Input type="number" min={0} value={reward} onChange={e => setReward(e.target.value)} className="w-48" disabled={rewardConfig.isPending} />
            </div>
            <Button onClick={saveCfg} disabled={savingCfg || rewardConfig.isPending}>{savingCfg && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Save</Button>
          </div>
        )}
      </Card>
    </DashboardLayout>
  );
}

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-5">
      <div className="flex items-center gap-2 mb-2 text-sm font-semibold">{icon}{title}</div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{children}</div>
    </div>
  );
}
function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <Card className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-bold mt-1">{value}</p></Card>;
}
