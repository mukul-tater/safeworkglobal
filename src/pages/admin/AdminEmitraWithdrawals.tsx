import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import AdminPagination from '@/components/admin/AdminPagination';
import { escapeIlike, useAdminPagedList } from '@/hooks/useAdminPagedList';
import { useAuth } from '@/contexts/AuthContext';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';

type Withdrawal = Database['public']['Tables']['withdrawal_requests']['Row'];
type PartnerSummary = { id: string; center_name: string | null; partner_code: string | null; owner_name: string | null };
type Row = Withdrawal & { partner?: PartnerSummary };
const TABS = ['pending', 'approved', 'paid', 'rejected'] as const;

export default function AdminEmitraWithdrawals() {
  const { user } = useAuth();
  const [tab, setTab] = useState('pending');
  const [action, setAction] = useState<null | { type: 'approve' | 'reject' | 'paid'; row: Row }>(null);
  const [reason, setReason] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [acting, setActing] = useState(false);

  const list = useAdminPagedList<Row>({
    key: 'emitra-withdrawals',
    filters: [tab],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase.from('withdrawal_requests').select('*', { count: 'exact' })
        .eq('status', tab)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);
      if (search) {
        const term = escapeIlike(search);
        const { data: matches, error: matchError } = await supabase.from('partner_profiles').select('id')
          .or(`center_name.ilike.%${term}%,partner_code.ilike.%${term}%,owner_name.ilike.%${term}%`)
          .limit(200);
        if (matchError) throw new Error(matchError.message);
        const clauses = [`upi_id.ilike.%${term}%`, `payment_reference.ilike.%${term}%`, `account_holder.ilike.%${term}%`];
        if (matches?.length) clauses.push(`partner_id.in.(${matches.map((m) => m.id).join(',')})`);
        query = query.or(clauses.join(','));
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      const rows: Row[] = data ?? [];
      const ids = [...new Set(rows.map((r) => r.partner_id))];
      if (ids.length) {
        const { data: partners, error: partnerError } = await supabase.from('partner_profiles')
          .select('id, center_name, partner_code, owner_name').in('id', ids);
        if (partnerError) throw new Error(partnerError.message);
        const pm = new Map((partners ?? []).map((p) => [p.id, p]));
        rows.forEach((r) => { r.partner = pm.get(r.partner_id); });
      }
      return { rows, total: count };
    },
  });

  const counts = useQuery({
    queryKey: ['admin-emitra-withdrawal-counts'],
    queryFn: async () => {
      const entries = await Promise.all(TABS.map(async (s) => {
        const { count, error } = await supabase.from('withdrawal_requests')
          .select('id', { count: 'exact', head: true }).eq('status', s);
        if (error) throw new Error(error.message);
        return [s, count ?? 0] as const;
      }));
      return Object.fromEntries(entries) as Record<string, number>;
    },
  });

  const load = () => { list.reload(); counts.refetch(); };

  const submit = async () => {
    if (!action || !user) return;
    setActing(true);
    try {
      if (action.type === 'paid') {
        const { error } = await supabase.rpc('admin_mark_withdrawal_paid', {
          p_withdrawal_id: action.row.id, p_payment_reference: paymentRef || null,
        });
        if (error) throw error;
      } else {
        const patch: Database['public']['Tables']['withdrawal_requests']['Update'] = {
          status: action.type === 'approve' ? 'approved' : 'rejected',
          processed_by: user.id, processed_at: new Date().toISOString(),
        };
        if (action.type === 'reject') patch.rejection_reason = reason;
        const { error } = await supabase.from('withdrawal_requests').update(patch).eq('id', action.row.id);
        if (error) throw error;
      }
      toast.success('Done');
      setAction(null); setReason(''); setPaymentRef('');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (e as { message?: string })?.message || 'Failed');
    } finally { setActing(false); }
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">eMitra Withdrawals</h1>
      <p className="text-sm text-muted-foreground mb-4">Review and process partner withdrawal requests.</p>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            {TABS.map(s => (
              <TabsTrigger key={s} value={s} className="capitalize">
                {s}{counts.data ? ` (${counts.data[s].toLocaleString('en-IN')})` : ''}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="pl-9" placeholder="Search centre, code, owner, UPI or reference" aria-label="Search withdrawals"
            value={list.searchInput} onChange={e => list.setSearchInput(e.target.value)} />
        </div>
      </div>
      {list.error ? (
        <Card className="p-10 text-center space-y-3">
          <p className="text-sm text-destructive">Could not load withdrawals: {list.error.message}</p>
          <Button size="sm" variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : list.loading ? <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
        : list.rows.length === 0 ? <Card className="p-10 text-center text-muted-foreground">No requests.</Card>
        : <div className="space-y-2">{list.rows.map(r => (
          <Card key={r.id} className="p-4">
            <div className="flex flex-wrap justify-between items-start gap-3">
              <div>
                <p className="text-lg font-bold">₹{Number(r.amount).toLocaleString('en-IN')}</p>
                <p className="text-sm">{r.partner?.center_name} ({r.partner?.partner_code}) · {r.partner?.owner_name}</p>
                <p className="text-xs text-muted-foreground">A/C ••••{(r.account_number || '').slice(-4)} · {r.ifsc} · UPI: {r.upi_id || '—'}</p>
                <p className="text-xs text-muted-foreground">Requested {new Date(r.created_at).toLocaleString()}</p>
              </div>
              <div className="flex gap-2">
                <Badge>{r.status}</Badge>
                {r.status === 'pending' && (
                  <>
                    <Button size="sm" variant="destructive" onClick={() => setAction({ type: 'reject', row: r })}>Reject</Button>
                    <Button size="sm" onClick={() => setAction({ type: 'approve', row: r })}>Approve</Button>
                  </>
                )}
                {r.status === 'approved' && (
                  <Button size="sm" onClick={() => setAction({ type: 'paid', row: r })}>Mark Paid</Button>
                )}
              </div>
            </div>
          </Card>
        ))}</div>
      }
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length}
          hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="requests" />
      )}
      <Dialog open={!!action} onOpenChange={o => !o && setAction(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle className="capitalize">{action?.type} withdrawal</DialogTitle></DialogHeader>
          {action?.type === 'reject' && <div><label className="text-sm font-medium">Reason *</label><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></div>}
          {action?.type === 'paid' && <div><label className="text-sm font-medium">Payment reference (UTR / transaction id)</label><Input value={paymentRef} onChange={e => setPaymentRef(e.target.value)} /></div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)}>Cancel</Button>
            <Button onClick={submit} disabled={acting}>{acting && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}