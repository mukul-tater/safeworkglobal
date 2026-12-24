import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import AdminPagination from '@/components/admin/AdminPagination';
import { escapeIlike, useAdminPagedList } from '@/hooks/useAdminPagedList';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { CheckCircle, XCircle, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';

const SELECT = 'user_id, primary_work_type, current_location, review_status, review_rejection_reason, review_notes, source_partner_id, years_of_experience, has_passport, created_at';
const TABS = ['pending', 'approved', 'rejected'] as const;
type Row = {
  user_id: string;
  primary_work_type: string | null;
  current_location: string | null;
  review_status: string;
  review_rejection_reason: string | null;
  review_notes: string | null;
  source_partner_id: string | null;
  years_of_experience: number | null;
  has_passport: boolean | null;
  created_at: string | null;
  profile?: { id: string; full_name: string | null; phone: string | null; email: string | null };
  partner?: { id: string; center_name: string | null; partner_code: string | null };
};

export default function AdminEmitraWorkerReview() {
  const { user } = useAuth();
  const [tab, setTab] = useState('pending');
  const [selected, setSelected] = useState<Row | null>(null);
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [acting, setActing] = useState(false);

  const list = useAdminPagedList<Row>({
    key: 'emitra-worker-review',
    filters: [tab],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase.from('worker_profiles')
        .select(SELECT, { count: 'exact' })
        .eq('source_type', 'emitra')
        .eq('review_status', tab)
        .order('created_at', { ascending: false })
        .order('user_id', { ascending: false })
        .range(from, to);
      if (search) {
        const term = escapeIlike(search);
        const [people, partners] = await Promise.all([
          supabase.from('profiles').select('id')
            .or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`).limit(200),
          supabase.from('partner_profiles').select('id')
            .or(`center_name.ilike.%${term}%,partner_code.ilike.%${term}%`).limit(200),
        ]);
        if (people.error) throw new Error(people.error.message);
        if (partners.error) throw new Error(partners.error.message);
        const clauses = [`primary_work_type.ilike.%${term}%`, `current_location.ilike.%${term}%`];
        if (people.data?.length) clauses.push(`user_id.in.(${people.data.map((p) => p.id).join(',')})`);
        if (partners.data?.length) clauses.push(`source_partner_id.in.(${partners.data.map((p) => p.id).join(',')})`);
        query = query.or(clauses.join(','));
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Row[];
      if (rows.length) {
        const uids = rows.map((w) => w.user_id);
        const pids = [...new Set(rows.map((w) => w.source_partner_id).filter((id): id is string => !!id))];
        const [profs, partnerRows] = await Promise.all([
          supabase.from('profiles').select('id, full_name, phone, email').in('id', uids),
          pids.length
            ? supabase.from('partner_profiles').select('id, center_name, partner_code').in('id', pids)
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (profs.error) throw new Error(profs.error.message);
        if (partnerRows.error) throw new Error(partnerRows.error.message);
        const pmap = new Map((profs.data ?? []).map((p) => [p.id, p]));
        const partmap = new Map((partnerRows.data ?? []).map((p) => [p.id, p]));
        rows.forEach((w) => {
          w.profile = pmap.get(w.user_id);
          w.partner = w.source_partner_id ? partmap.get(w.source_partner_id) : undefined;
        });
      }
      return { rows, total: count };
    },
  });

  const counts = useQuery({
    queryKey: ['admin-emitra-worker-review-counts'],
    queryFn: async () => {
      const entries = await Promise.all(TABS.map(async (s) => {
        const { count, error } = await supabase.from('worker_profiles')
          .select('user_id', { count: 'exact', head: true })
          .eq('source_type', 'emitra').eq('review_status', s);
        if (error) throw new Error(error.message);
        return [s, count ?? 0] as const;
      }));
      return Object.fromEntries(entries) as Record<string, number>;
    },
  });

  const load = () => { list.reload(); counts.refetch(); };

  const submit = async () => {
    if (!selected || !action || !user) return;
    if (action === 'reject' && !reason.trim()) return toast.error('Reason required');
    setActing(true);
    try {
      const patch: Database['public']['Tables']['worker_profiles']['Update'] = {
        review_status: action === 'approve' ? 'approved' : 'rejected',
        review_notes: notes || null,
        review_rejection_reason: action === 'reject' ? reason : null,
      };
      const { error } = await supabase.from('worker_profiles')
        .update(patch).eq('user_id', selected.user_id);
      if (error) throw error;
      // The worker_profiles audit trigger logs the review_status change but not the
      // rejection reason (review_rejection_reason), so only rejections add a row here.
      if (action === 'reject') {
        const { error: logError } = await supabase.from('admin_actions').insert({
          admin_id: user.id, target_type: 'worker_profile', target_id: selected.user_id,
          action: 'review_reject', reason: reason.trim() || null,
        });
        if (logError) console.warn('admin_actions insert failed', logError.message);
      }
      toast.success(`Worker ${action}d`);
      setSelected(null); setAction(null); setReason(''); setNotes('');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (e as { message?: string })?.message || 'Failed');
    } finally { setActing(false); }
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">eMitra Worker Review</h1>
      <p className="text-sm text-muted-foreground mb-4">Approve or reject workers onboarded by eMitra partners.</p>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            {TABS.map((s) => (
              <TabsTrigger key={s} value={s} className="capitalize">
                {s}{counts.data ? ` (${counts.data[s].toLocaleString('en-IN')})` : ''}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="pl-9" placeholder="Search name, phone, trade, location or centre" aria-label="Search workers"
            value={list.searchInput} onChange={e => list.setSearchInput(e.target.value)} />
        </div>
      </div>
      {list.error ? (
        <Card className="p-10 text-center space-y-3">
          <p className="text-sm text-destructive">Could not load workers: {list.error.message}</p>
          <Button size="sm" variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : list.loading ? (
        <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
      ) : list.rows.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">No workers in this view.</Card>
      ) : (
        <div className="space-y-2">
          {list.rows.map(w => (
            <Card key={w.user_id} className="p-4">
              <div className="flex flex-wrap justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{w.profile?.full_name || 'Worker'}</h3>
                    <Badge variant="outline">{w.primary_work_type}</Badge>
                    {w.has_passport && <Badge variant="secondary">Passport</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">{w.profile?.phone} · {w.current_location}</p>
                  <p className="text-xs text-muted-foreground">
                    Partner: {w.partner?.center_name || '—'} ({w.partner?.partner_code || '—'}) · {w.years_of_experience || 0}y exp
                  </p>
                </div>
                <div className="flex gap-2">
                  {tab === 'pending' && (
                    <>
                      <Button size="sm" variant="destructive" onClick={() => { setSelected(w); setAction('reject'); }}>
                        <XCircle className="h-4 w-4 mr-1" /> Reject
                      </Button>
                      <Button size="sm" onClick={() => { setSelected(w); setAction('approve'); }}>
                        <CheckCircle className="h-4 w-4 mr-1" /> Approve
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {w.review_status === 'rejected' && w.review_rejection_reason && (
                <p className="text-xs text-destructive mt-2">Reason: {w.review_rejection_reason}</p>
              )}
            </Card>
          ))}
        </div>
      )}
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length}
          hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="workers" />
      )}

      <Dialog open={!!action} onOpenChange={o => { if (!o) { setAction(null); setReason(''); setNotes(''); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle className="capitalize">{action} worker</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {action === 'reject' && (
              <div><label className="text-sm font-medium">Rejection Reason *</label>
                <Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></div>
            )}
            <div><label className="text-sm font-medium">Review Notes</label>
              <Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)}>Cancel</Button>
            <Button onClick={submit} disabled={acting} variant={action === 'reject' ? 'destructive' : 'default'}>
              {acting && <Loader2 className="h-4 w-4 animate-spin mr-1" />} Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}