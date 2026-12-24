import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, Plus, Trash2 } from 'lucide-react';

type Lsp = { id: string; code: string; name: string };
type Member = { user_id: string; email: string; full_name: string | null; created_at: string };
type Rule = { event_type: 'worker_registered' | 'worker_placed'; amount: number; enabled: boolean };

const EVENT_LABELS = {
  worker_registered: 'Worker account registered',
  worker_placed: 'Worker placed (hired)',
} as const;

export default function AdminLspPortal() {
  const [lsps, setLsps] = useState<Lsp[]>([]);
  const [lspId, setLspId] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [rules, setRules] = useState<Record<string, Rule>>({});
  const [email, setEmail] = useState('');
  const [settleFrom, setSettleFrom] = useState('');
  const [settleTo, setSettleTo] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('lsp_partners').select('id,code,name').order('name').order('id');
      if (error) toast.error(error.message);
      const rows = (data ?? []) as Lsp[];
      setLsps(rows);
      setLspId(rows.find((row) => row.code === '1STOPAKSH')?.id ?? rows[0]?.id ?? '');
    })();
  }, []);

  const load = useCallback(async () => {
    if (!lspId) return;
    setLoading(true);
    setLoadError(null);
    const [{ data: memberRows, error: memberError }, { data: ruleRows, error: ruleError }] = await Promise.all([
      supabase.from('lsp_portal_members').select('user_id,created_at').eq('lsp_id', lspId).order('created_at'),
      supabase.from('lsp_payout_rules').select('event_type,amount,enabled').eq('lsp_id', lspId),
    ]);
    if (memberError || ruleError) {
      setLoadError((memberError ?? ruleError)?.message ?? 'Could not load portal settings');
      setLoading(false);
      return;
    }
    const ids = (memberRows ?? []).map((row) => row.user_id);
    const { data: profiles } = ids.length
      ? await supabase.from('profiles').select('id,email,full_name').in('id', ids)
      : { data: [] as { id: string; email: string | null; full_name: string | null }[] };
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setMembers((memberRows ?? []).map((row) => ({
      user_id: row.user_id,
      created_at: row.created_at,
      email: profileMap.get(row.user_id)?.email ?? '(email unavailable)',
      full_name: profileMap.get(row.user_id)?.full_name ?? null,
    })));
    const nextRules: Record<string, Rule> = {};
    for (const row of ruleRows ?? []) nextRules[row.event_type] = row as Rule;
    for (const event_type of Object.keys(EVENT_LABELS) as Rule['event_type'][]) {
      nextRules[event_type] ??= { event_type, amount: 0, enabled: false };
    }
    setRules(nextRules);
    setLoading(false);
  }, [lspId]);

  useEffect(() => { void load(); }, [load]);

  const addMember = async (event: React.FormEvent) => {
    event.preventDefault();
    const { data, error } = await supabase.rpc('admin_grant_lsp_portal_access', { p_lsp_id: lspId, p_email: email.trim() });
    if (error) return toast.error(error.message);
    const grant = data as { ok?: boolean; reason?: string } | null;
    if (!grant?.ok) return toast.error(grant?.reason === 'user_not_found' ? 'Create the user account first, then grant portal access.' : 'Could not grant portal access.');
    toast.success('LSP portal access granted');
    setEmail('');
    void load();
  };

  const saveRule = async (eventType: Rule['event_type']) => {
    const rule = rules[eventType];
    const amount = Number(rule?.amount);
    if (!Number.isFinite(amount) || amount < 0) return toast.error('Enter a valid non-negative amount.');
    const { error } = await supabase.rpc('admin_set_lsp_payout_rule', {
      p_lsp_id: lspId,
      p_event_type: eventType,
      p_amount: amount,
      p_enabled: rule.enabled,
    });
    if (error) return toast.error(error.message);
    toast.success(`${EVENT_LABELS[eventType]} payout saved`);
    void load();
  };

  const revoke = async (userId: string) => {
    const { error } = await supabase.rpc('admin_revoke_lsp_portal_access', { p_lsp_id: lspId, p_user_id: userId });
    if (error) return toast.error(error.message);
    toast.success('Portal access revoked');
    void load();
  };

  const markPeriodPaid = async () => {
    if (!settleFrom || !settleTo || settleFrom >= settleTo) return toast.error('Choose a valid settlement period.');
    const { data, error } = await supabase.rpc('admin_mark_lsp_period_paid', {
      p_lsp_id: lspId,
      p_from: `${settleFrom}T00:00:00+05:30`,
      p_to: `${settleTo}T00:00:00+05:30`,
      p_payment_reference: paymentReference.trim() || null,
    });
    if (error) return toast.error(error.message);
    toast.success(`${Number(data || 0)} payout entries marked as paid.`);
    setPaymentReference('');
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
        <div>
          <h1 className="text-2xl font-bold">LSP portal access and payouts</h1>
          <p className="text-sm text-muted-foreground">Grant company accounts and configure payout rates. Rate changes apply to new qualifying events only.</p>
        </div>
        <div className="max-w-md space-y-2">
          <Label>LSP</Label>
          <Select value={lspId} onValueChange={setLspId}>
            <SelectTrigger><SelectValue placeholder="Select LSP" /></SelectTrigger>
            <SelectContent>{lsps.map((lsp) => <SelectItem key={lsp.id} value={lsp.id}>{lsp.name} ({lsp.code})</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {lspId && loadError && (
          <Card>
            <CardContent className="space-y-3 p-6 text-center">
              <p className="text-sm text-destructive">Could not load this LSP&apos;s portal settings: {loadError}</p>
              <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
            </CardContent>
          </Card>
        )}
        {lspId && !loadError && <>
          <Card>
            <CardHeader><CardTitle>Portal accounts</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={(event) => void addMember(event)} className="flex flex-col gap-2 sm:flex-row">
                <Input type="email" required placeholder="Existing SafeWork account email" value={email} onChange={(event) => setEmail(event.target.value)} />
                <Button type="submit"><Plus className="mr-2 h-4 w-4" /> Grant access</Button>
              </form>
              <p className="text-xs text-muted-foreground">The user must already have a SafeWork account. Share the `/lsp/portal/login` URL after granting access.</p>
              {members.map((member) => <div key={member.user_id} className="flex items-center justify-between rounded border p-3">
                <div><div className="font-medium">{member.full_name || member.email}</div><div className="text-xs text-muted-foreground">{member.email}</div></div>
                <Button variant="ghost" size="icon" aria-label="Revoke access" onClick={() => void revoke(member.user_id)}><Trash2 className="h-4 w-4" /></Button>
              </div>)}
              {!members.length && <p className="text-sm text-muted-foreground">No portal accounts have access yet.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Payout rates (₹ per qualifying event)</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {(Object.keys(EVENT_LABELS) as Rule['event_type'][]).map((eventType) => {
                const rule = rules[eventType] ?? { event_type: eventType, amount: 0, enabled: false };
                return <div key={eventType} className="grid gap-3 rounded border p-4 sm:grid-cols-[1fr_150px_auto_auto] sm:items-end">
                  <div><Label>{EVENT_LABELS[eventType]}</Label><p className="text-xs text-muted-foreground">Future events only; prior ledger entries keep their original amount.</p></div>
                  <div className="space-y-1"><Label htmlFor={`${eventType}-amount`}>Amount</Label><Input id={`${eventType}-amount`} type="number" min="0" step="0.01" value={rule.amount} onChange={(event) => setRules((old) => ({ ...old, [eventType]: { ...rule, amount: Number(event.target.value) } }))} /></div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rule.enabled} onChange={(event) => setRules((old) => ({ ...old, [eventType]: { ...rule, enabled: event.target.checked } }))} /> Enabled</label>
                  <Button disabled={loading} onClick={() => void saveRule(eventType)}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save rate'}</Button>
                </div>;
              })}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Record a payout settlement</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">After sending the payout, mark its pending ledger entries as paid for the selected India-time period.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1"><Label htmlFor="settle-from">From (inclusive)</Label><Input id="settle-from" type="date" value={settleFrom} onChange={(event) => setSettleFrom(event.target.value)} /></div>
                <div className="space-y-1"><Label htmlFor="settle-to">To (exclusive)</Label><Input id="settle-to" type="date" value={settleTo} onChange={(event) => setSettleTo(event.target.value)} /></div>
                <div className="space-y-1"><Label htmlFor="payment-reference">Payment reference</Label><Input id="payment-reference" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /></div>
              </div>
              <Button variant="outline" onClick={() => void markPeriodPaid()}>Mark period paid</Button>
            </CardContent>
          </Card>
        </>}
      </div>
    </DashboardLayout>
  );
}
