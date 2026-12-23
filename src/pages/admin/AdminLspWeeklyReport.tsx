import { useEffect, useMemo, useState } from 'react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { AdminAnalyticsError } from '@/components/admin/AdminAnalyticsError';

type ReportRow = {
  partner_profile_id: string;
  emitra_id: string | null;
  center_name: string | null;
  owner_name: string | null;
  district: string | null;
  state: string | null;
  partner_status: string;
  registered_users: number;
};

const IST_OFFSET = '+05:30';

function asDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function previousFullWeek() {
  const today = new Date();
  const daysSinceMonday = (today.getDay() + 6) % 7;
  const currentMonday = new Date(today);
  currentMonday.setDate(today.getDate() - daysSinceMonday);
  currentMonday.setHours(0, 0, 0, 0);
  const previousMonday = new Date(currentMonday);
  previousMonday.setDate(currentMonday.getDate() - 7);
  return { from: asDateInput(previousMonday), to: asDateInput(currentMonday) };
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export default function AdminLspWeeklyReport() {
  const defaults = useMemo(previousFullWeek, []);
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);

  const load = async () => {
    if (!from || !to || from >= to) {
      toast.error('Choose a valid date range. The end date is exclusive.');
      return;
    }
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.rpc('admin_lsp_weekly_registrations', {
      p_lsp_code: '1STOPAKSH',
      p_from: `${from}T00:00:00${IST_OFFSET}`,
      p_to: `${to}T00:00:00${IST_OFFSET}`,
    });
    if (error) {
      // Never show an empty report (0 registrations) for a failed load.
      setLoadError(new Error(error.message));
      setRows([]);
    } else {
      setRows((data ?? []) as ReportRow[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // Load the default completed week on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const total = rows.reduce((sum, row) => sum + Number(row.registered_users || 0), 0);

  const downloadCsv = () => {
    const header = ['LSP', 'eMitra ID', 'Centre', 'Owner', 'District', 'State', 'Partner status', 'Registered users'];
    const lines = [header, ...rows.map((row) => [
      '1StopAksh', row.emitra_id, row.center_name, row.owner_name, row.district,
      row.state, row.partner_status, row.registered_users,
    ])].map((line) => line.map(csvCell).join(','));
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `1stopaksh-emitra-registrations-${from}-to-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin Panel"
      portalName="Admin Panel"
      profileMenuItems={adminProfileMenu}
    >
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
        <div>
          <p className="text-sm text-muted-foreground">LSP partner report</p>
          <h1 className="text-2xl font-bold">1StopAksh weekly registrations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Count of worker accounts first registered through each attributed eMitra partner. Dates use India time; end date is exclusive.
          </p>
        </div>

        <Card>
          <CardHeader><CardTitle>Report period</CardTitle></CardHeader>
          <CardContent className="flex flex-col items-end gap-4 sm:flex-row">
            <div className="w-full space-y-2">
              <Label htmlFor="report-from">From (inclusive)</Label>
              <Input id="report-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </div>
            <div className="w-full space-y-2">
              <Label htmlFor="report-to">To (exclusive)</Label>
              <Input id="report-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </div>
            <Button onClick={() => void load()} disabled={loading} className="shrink-0">
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Generate
            </Button>
          </CardContent>
        </Card>

        {loadError ? (
          <AdminAnalyticsError title="Report could not be loaded" error={loadError} onRetry={() => void load()} retrying={loading} />
        ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>{loading && rows.length === 0 ? 'Loading…' : `${total} registered users`}</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">Across {rows.length} attributed eMitra partner accounts</p>
            </div>
            <Button variant="outline" onClick={downloadCsv} disabled={loading || rows.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Download CSV
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead><tr className="border-b text-muted-foreground">
                  <th className="p-3">eMitra ID</th><th className="p-3">Centre</th><th className="p-3">Owner</th>
                  <th className="p-3">District</th><th className="p-3">Status</th><th className="p-3 text-right">Registered</th>
                </tr></thead>
                <tbody>
                  {rows.map((row) => <tr key={row.partner_profile_id} className="border-b last:border-0">
                    <td className="p-3 font-medium">{row.emitra_id || '—'}</td>
                    <td className="p-3">{row.center_name || '—'}</td>
                    <td className="p-3">{row.owner_name || '—'}</td>
                    <td className="p-3">{[row.district, row.state].filter(Boolean).join(', ') || '—'}</td>
                    <td className="p-3 capitalize">{row.partner_status.replace(/_/g, ' ')}</td>
                    <td className="p-3 text-right font-semibold tabular-nums">{row.registered_users}</td>
                  </tr>)}
                  {!loading && rows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No eMitra partner accounts are attributed to 1StopAksh for this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
