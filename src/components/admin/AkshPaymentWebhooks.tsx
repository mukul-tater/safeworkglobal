import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

type Delivery = { id: string; worker_name: string | null; kiosk_id: string | null; amount: number | null; status: string; attempts: number; last_error: string | null; sent_at: string | null };
// Narrow temporary RPC typing until generated database types include this migration.
const db = supabase as unknown as { rpc: (name: string, args?: Record<string, number>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
export default function AkshPaymentWebhooks() {
  const [rows, setRows] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const result = await db.rpc('admin_list_aksh_payment_webhooks', { p_limit: 50, p_offset: page * 50 });
      if (result.error) throw new Error(result.error.message);
      setRows((result.data ?? []) as Delivery[]);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load deliveries'); }
    finally { setLoading(false); }
  }, [page]);
  useEffect(() => { void load(); }, [load]);
  const retry = async () => {
    setRetrying(true);
    try {
      const result = await db.rpc('admin_retry_aksh_payment_webhooks');
      if (result.error) throw new Error(result.error.message);
      toast.success('Retry requested. Refresh to see delivery results.');
      await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Retry failed'); }
    finally { setRetrying(false); }
  };
  return <section className="space-y-4 border-t pt-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">1StopAksh payment webhooks</h2>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
        <Button variant="outline" size="sm" disabled={retrying} onClick={() => void retry()}><RotateCcw className="mr-2 h-4 w-4" />{retrying ? 'Requesting…' : 'Retry failed'}</Button>
      </div>
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : loading ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No payment deliveries.</p> :
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-muted-foreground">{['Worker','Kiosk ID','Amount','Status','Attempts','Last error','Sent at'].map(label => <th key={label} className="p-2 font-medium">{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className="border-b"><td className="p-2">{row.worker_name ?? '—'}</td><td className="p-2">{row.kiosk_id ?? '—'}</td><td className="whitespace-nowrap p-2">{row.amount == null ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(row.amount)}</td><td className="p-2"><Badge variant={row.status === 'failed' ? 'destructive' : row.status === 'sent' ? 'default' : 'secondary'}>{row.status}</Badge></td><td className="p-2">{row.attempts}</td><td className="max-w-64 break-words p-2">{row.last_error ?? '—'}</td><td className="whitespace-nowrap p-2">{row.sent_at ? new Date(row.sent_at).toLocaleString() : '—'}</td></tr>)}</tbody></table></div>}
    <div className="flex items-center justify-end gap-2"><Button size="icon" variant="ghost" aria-label="Previous deliveries" disabled={page === 0 || loading} onClick={() => setPage(value => value - 1)}><ChevronLeft className="h-4 w-4" /></Button><span className="text-sm text-muted-foreground">Page {page + 1}</span><Button size="icon" variant="ghost" aria-label="Next deliveries" disabled={rows.length < 50 || loading || !!error} onClick={() => setPage(value => value + 1)}><ChevronRight className="h-4 w-4" /></Button></div>
  </section>;
}
