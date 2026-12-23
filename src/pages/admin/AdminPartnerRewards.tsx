import { useEffect, useState } from 'react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search } from 'lucide-react';
import AdminPagination from '@/components/admin/AdminPagination';
import { escapeIlike, useAdminPagedList } from '@/hooks/useAdminPagedList';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { displayableEmail } from '@/lib/workerAuthEmail';

interface RewardConfig {
  id: string | boolean;
  placement_reward_amount?: number;
  placement_reward_inr?: number;
  worker_fee_amount?: number;
  physical_test_fee_inr?: number;
}

type PendingReward = {
  id: string;
  amount: number;
  partner_id: string;
  worker_id: string;
  application_id: string | null;
  created_at: string;
  partner_name?: string | null;
  worker_name?: string | null;
  worker_phone?: string | null;
};

export default function AdminPartnerRewards() {
  const [config, setConfig] = useState<RewardConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reward, setReward] = useState('');
  const [fee, setFee] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const pending = useAdminPagedList<PendingReward>({
    key: 'partner-rewards-pending',
    fetchPage: async ({ from, to, search }) => {
      let query = supabase
        .from('reward_transactions')
        .select('id, amount, partner_id, worker_id, application_id, created_at', { count: 'exact' })
        .eq('status', 'pending_placement')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);
      if (search) {
        const term = escapeIlike(search);
        const [partnerMatch, workerMatch] = await Promise.all([
          supabase.from('partner_profiles').select('id')
            .or(`center_name.ilike.%${term}%,partner_code.ilike.%${term}%`).limit(200),
          supabase.from('profiles').select('id')
            .or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`).limit(200),
        ]);
        if (partnerMatch.error) throw new Error(partnerMatch.error.message);
        if (workerMatch.error) throw new Error(workerMatch.error.message);
        const clauses: string[] = [];
        if (partnerMatch.data?.length) clauses.push(`partner_id.in.(${partnerMatch.data.map((p) => p.id).join(',')})`);
        if (workerMatch.data?.length) clauses.push(`worker_id.in.(${workerMatch.data.map((p) => p.id).join(',')})`);
        if (!clauses.length) return { rows: [], total: 0 };
        query = query.or(clauses.join(','));
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      const list: PendingReward[] = data ?? [];
      if (list.length) {
        const partnerIds = [...new Set(list.map((r) => r.partner_id))];
        const workerIds = [...new Set(list.map((r) => r.worker_id))];
        const [partners, profiles] = await Promise.all([
          supabase.from('partner_profiles').select('id, center_name, partner_code').in('id', partnerIds),
          supabase.from('profiles').select('id, full_name, phone, email').in('id', workerIds),
        ]);
        if (partners.error) throw new Error(partners.error.message);
        if (profiles.error) throw new Error(profiles.error.message);
        const pmap = new Map((partners.data ?? []).map((p) => [p.id, p]));
        const wmap = new Map((profiles.data ?? []).map((p) => [p.id, p]));
        list.forEach((r) => {
          const p = pmap.get(r.partner_id);
          const w = wmap.get(r.worker_id);
          r.partner_name = p?.center_name || p?.partner_code || null;
          r.worker_name = w?.full_name || null;
          r.worker_phone = w?.phone || displayableEmail(w?.email) || null;
        });
      }
      return { rows: list, total: count };
    },
  });

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('partner_reward_config')
      .select('*')
      .limit(1)
      .maybeSingle();
    if (error) toast.error('Failed to load config');
    if (data) {
      const row = data as RewardConfig;
      setConfig(row);
      setReward(String(row.placement_reward_amount ?? row.placement_reward_inr ?? ''));
      setFee(String(row.worker_fee_amount ?? row.physical_test_fee_inr ?? ''));
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    const r = Number(reward);
    const f = Number(fee);
    if (!Number.isFinite(r) || r < 0) {
      toast.error('Invalid reward');
      return;
    }
    if (!Number.isFinite(f) || f < 0) {
      toast.error('Invalid fee');
      return;
    }
    setSaving(true);
    if (config) {
      const { error } = await supabase
        .from('partner_reward_config')
        .update({ placement_reward_amount: r, worker_fee_amount: f })
        .eq('id', config.id as boolean);
      if (error) {
        toast.error(error.message);
        setSaving(false);
        return;
      }
    } else {
      const { error } = await supabase
        .from('partner_reward_config')
        .insert({ placement_reward_amount: r, worker_fee_amount: f });
      if (error) {
        toast.error(error.message);
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    toast.success('Saved');
    void load();
  };

  const confirmReward = async (id: string) => {
    setConfirmingId(id);
    try {
      const { error } = await supabase.rpc('confirm_emitra_placement_reward', {
        p_reward_id: id,
      });
      if (error) throw error;
      toast.success('Placement reward confirmed');
      await pending.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Confirm failed');
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin Portal"
      portalName="SafeWork Global"
      profileMenuItems={adminProfileMenu}
    >
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold mb-2">Partner rewards</h1>
          <p className="text-sm text-muted-foreground">
            Configure amounts and confirm placement rewards before they become withdrawable.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <>
                <div className="space-y-2">
                  <Label>Placement reward per worker (₹)</Label>
                  <Input
                    type="number"
                    value={reward}
                    onChange={(e) => setReward(e.target.value)}
                    placeholder="1000"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Physical skill test fee (₹)</Label>
                  <Input
                    type="number"
                    value={fee}
                    onChange={(e) => setFee(e.target.value)}
                    placeholder="35400"
                  />
                </div>
                <Button onClick={() => void save()} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save configuration
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Pending placement confirmations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                className="pl-9"
                placeholder="Search partner or worker"
                aria-label="Search pending rewards"
                value={pending.searchInput}
                onChange={(e) => pending.setSearchInput(e.target.value)}
              />
            </div>
            {pending.error ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-destructive">Could not load pending rewards: {pending.error.message}</p>
                <Button size="sm" variant="outline" onClick={() => void pending.reload()}>Retry</Button>
              </div>
            ) : pending.loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : pending.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No pending placement rewards.</p>
            ) : (
              pending.rows.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.worker_name || 'Worker'}</span>
                      <Badge variant="outline">₹{Number(r.amount).toLocaleString('en-IN')}</Badge>
                      <Badge variant="secondary">pending</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Partner: {r.partner_name || r.partner_id.slice(0, 8)}
                      {r.worker_phone ? ` · ${r.worker_phone}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    disabled={confirmingId === r.id}
                    onClick={() => void confirmReward(r.id)}
                  >
                    {confirmingId === r.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Confirm reward'
                    )}
                  </Button>
                </div>
              ))
            )}
            {!pending.error && (
              <AdminPagination
                page={pending.page}
                pageSize={pending.pageSize}
                total={pending.total}
                rowCount={pending.rows.length}
                hasNext={pending.hasNext}
                fetching={pending.fetching}
                onPageChange={pending.setPage}
                noun="rewards"
              />
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
