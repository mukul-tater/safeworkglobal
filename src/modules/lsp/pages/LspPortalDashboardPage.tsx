import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { BarChartBig, Download, Loader2, LogOut, RefreshCw, Users, Wallet } from 'lucide-react';
import type { NavGroup } from '@/components/layout/DashboardSidebar';

const sb = supabase as any;
const IST = '+05:30';
type LspAccess = { lsp_id: string; code: string; name: string; state: string };
type Row = {
  partner_profile_id: string;
  emitra_id: string | null;
  center_name: string | null;
  district: string | null;
  registered_workers: number;
  placed_workers: number;
  pending_payout: number;
  paid_payout: number;
  total_earned: number;
};
type Rule = { event_type: string; amount: number; enabled: boolean };

const navGroups: NavGroup[] = [{ label: 'LSP portal', defaultOpen: true, items: [
  { path: '/lsp/portal', icon: BarChartBig, label: 'Registration & payouts' },
] }];

function previousFullWeek() {
  const today = new Date();
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(today);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const currentDate = Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')));
  const daysSinceMonday = ({ Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 } as Record<string, number>)[get('weekday')];
  const formatUtcDate = (value: number) => {
    const date = new Date(value);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  };
  return { from: formatUtcDate(currentDate - ((daysSinceMonday + 7) * 86400000)), to: formatUtcDate(currentDate - (daysSinceMonday * 86400000)) };
}

function csv(value: unknown) { return `"${String(value ?? '').replace(/"/g, '""')}"`; }

export default function LspPortalDashboardPage() {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, logout } = useAuth();
  const defaults = useMemo(previousFullWeek, []);
  const [access, setAccess] = useState<LspAccess[]>([]);
  const [lspId, setLspId] = useState('');
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [rows, setRows] = useState<Row[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate('/lsp/portal/login', { replace: true });
  }, [authLoading, isAuthenticated, navigate]);

  const loadAccess = useCallback(async () => {
    if (!isAuthenticated) return;
    const { data, error } = await sb.rpc('lsp_my_portal_access');
    if (error || !data?.length) {
      toast.error('This account is not authorized for the LSP portal.');
      navigate('/lsp/portal/login', { replace: true });
      return;
    }
    setAccess(data as LspAccess[]);
    setLspId((old: string) => old && data.some((item: LspAccess) => item.lsp_id === old) ? old : data[0].lsp_id);
  }, [isAuthenticated, navigate]);

  useEffect(() => { void loadAccess(); }, [loadAccess]);

  const loadReport = useCallback(async () => {
    if (!lspId) return;
    if (!from || !to || from >= to) return toast.error('Choose a valid period; the end date is exclusive.');
    setLoading(true);
    const [{ data, error }, { data: ruleData, error: ruleError }] = await Promise.all([
      sb.rpc('lsp_portal_report', { p_lsp_id: lspId, p_from: `${from}T00:00:00${IST}`, p_to: `${to}T00:00:00${IST}` }),
      sb.rpc('lsp_portal_rules', { p_lsp_id: lspId }),
    ]);
    if (error) toast.error(error.message);
    if (ruleError) toast.error(ruleError.message);
    setRows((data ?? []) as Row[]);
    setRules((ruleData ?? []) as Rule[]);
    setLoading(false);
  }, [from, lspId, to]);

  useEffect(() => { void loadReport(); }, [loadReport]);

  const summary = rows.reduce((total, row) => ({
    registrations: total.registrations + Number(row.registered_workers || 0),
    placements: total.placements + Number(row.placed_workers || 0),
    pending: total.pending + Number(row.pending_payout || 0),
    paid: total.paid + Number(row.paid_payout || 0),
  }), { registrations: 0, placements: 0, pending: 0, paid: 0 });

  const download = () => {
    const header = ['eMitra ID', 'Centre', 'District', 'Workers registered', 'Workers placed', 'Payout pending (INR)', 'Payout paid (INR)', 'Total earned (INR)'];
    const body = rows.map((row) => [row.emitra_id, row.center_name, row.district, row.registered_workers, row.placed_workers, row.pending_payout, row.paid_payout, row.total_earned]);
    const content = [header, ...body].map((line) => line.map(csv).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `lsp-registration-payouts-${from}-to-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading || !isAuthenticated || !access.length) return <div className="min-h-screen grid place-items-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  const activeLsp = access.find((item) => item.lsp_id === lspId) ?? access[0];

  return (
    <DashboardLayout navGroups={navGroups} portalLabel="LSP portal" portalName={activeLsp.name} profileMenuItems={[]}>
      <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-sm text-muted-foreground">{activeLsp.code} · {activeLsp.state}</p><h1 className="text-2xl font-bold">eMitra registrations and payouts</h1><p className="text-sm text-muted-foreground">Counts are worker accounts registered through attributed eMitra partners.</p></div>
          <Button variant="outline" onClick={() => void logout()}><LogOut className="mr-2 h-4 w-4" /> Sign out</Button>
        </div>
        {access.length > 1 && <select className="rounded-md border bg-background p-2" value={lspId} onChange={(event) => setLspId(event.target.value)}>{access.map((item) => <option key={item.lsp_id} value={item.lsp_id}>{item.name}</option>)}</select>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Workers registered</CardTitle></CardHeader><CardContent className="flex items-center gap-2 text-2xl font-bold"><Users className="h-5 w-5 text-primary" />{summary.registrations}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Workers placed</CardTitle></CardHeader><CardContent className="flex items-center gap-2 text-2xl font-bold"><Users className="h-5 w-5 text-emerald-600" />{summary.placements}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Payout pending</CardTitle></CardHeader><CardContent className="flex items-center gap-2 text-2xl font-bold"><Wallet className="h-5 w-5 text-amber-600" />₹{summary.pending.toLocaleString('en-IN')}</CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Payout paid</CardTitle></CardHeader><CardContent className="flex items-center gap-2 text-2xl font-bold"><Wallet className="h-5 w-5 text-emerald-600" />₹{summary.paid.toLocaleString('en-IN')}</CardContent></Card>
        </div>
        <Card>
          <CardHeader><CardTitle>Report period</CardTitle></CardHeader>
          <CardContent className="flex flex-col items-end gap-3 sm:flex-row">
            <div className="w-full space-y-1"><Label htmlFor="lsp-from">From (inclusive)</Label><Input id="lsp-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></div>
            <div className="w-full space-y-1"><Label htmlFor="lsp-to">To (exclusive)</Label><Input id="lsp-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></div>
            <Button variant="outline" disabled={loading} onClick={() => void loadReport()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
            <Button onClick={download} disabled={loading || !rows.length}><Download className="mr-2 h-4 w-4" />CSV</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Partner matrix</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {rules.length > 0 && <p className="text-xs text-muted-foreground">Configured rates: {rules.filter((r) => r.enabled).map((r) => `${r.event_type === 'worker_registered' ? 'Registration' : 'Placement'} ₹${Number(r.amount).toLocaleString('en-IN')}`).join(' · ') || 'No active payout rates'}</p>}
            <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-3">eMitra ID</th><th className="p-3">Centre</th><th className="p-3">District</th><th className="p-3 text-right">Registered</th><th className="p-3 text-right">Placed</th><th className="p-3 text-right">Pending ₹</th><th className="p-3 text-right">Paid ₹</th></tr></thead><tbody>
              {rows.map((row) => <tr key={row.partner_profile_id} className="border-b last:border-0"><td className="p-3 font-medium">{row.emitra_id || '—'}</td><td className="p-3">{row.center_name || '—'}</td><td className="p-3">{row.district || '—'}</td><td className="p-3 text-right">{Number(row.registered_workers).toLocaleString('en-IN')}</td><td className="p-3 text-right">{Number(row.placed_workers).toLocaleString('en-IN')}</td><td className="p-3 text-right">₹{Number(row.pending_payout).toLocaleString('en-IN')}</td><td className="p-3 text-right">₹{Number(row.paid_payout).toLocaleString('en-IN')}</td></tr>)}
              {!loading && rows.length === 0 && <tr><td className="p-8 text-center text-muted-foreground" colSpan={7}>No attributed eMitra partners found for this LSP.</td></tr>}
              </tbody></table></div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
