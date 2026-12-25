import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import AdminPagination from '@/components/admin/AdminPagination';
import { AdminWorkerProfileDialog } from '@/components/admin/AdminWorkerProfile';
import { periodRange, type DashboardPeriod } from './format';

type PartnerRow = { id: string; name: string | null; centre: string | null; partner_code: string | null; emitra_id: string | null; mobile: string | null; status: string; workers: number; period_workers: number };
type Report = { summary: { partners: number; direct: number; partner: number; unknown: number }; total: number; rows: PartnerRow[] };
type WorkerRow = { user_id: string; full_name: string | null; phone: string | null; registered_at: string; archived: boolean };
const PAGE_SIZE = 10;
const number = (v?: number) => v == null ? '—' : v.toLocaleString('en-IN');
const pageNumber = (v: string | null) => /^\d+$/.test(v || '') ? Math.min(Number(v), 100000) : 0;

export default function PartnerRegistrationCard({ period }: { period: DashboardPeriod }) {
  const [params, setParams] = useSearchParams();
  const page = pageNumber(params.get('partnerPage'));
  const search = params.get('partnerSearch') || '';
  const sort = params.get('partnerSort') === 'name' ? 'name' : 'workers';
  const partnerId = params.get('partnerView');
  const validPartnerId = /^[0-9a-f-]{36}$/i.test(partnerId || '') ? partnerId : null;
  const workerPage = pageNumber(params.get('partnerWorkerPage'));
  const workerId = params.get('partnerWorker');
  const patch = (values: Record<string, string | null>) => setParams(prev => {
    const next = new URLSearchParams(prev);
    Object.entries(values).forEach(([k,v]) => v == null ? next.delete(k) : next.set(k,v));
    return next;
  }, { replace: true });
  const query = useQuery({ queryKey: ['admin-partner-registrations', period, page, search, sort], queryFn: async () => {
    const { from, to } = periodRange(period);
    const { data, error } = await supabase.rpc('admin_partner_registration_report', { p_from: from.toISOString(), p_to: to.toISOString(), p_page: page, p_page_size: PAGE_SIZE, p_search: search, p_sort: sort });
    if (error) throw new Error(error.message);
    return data as unknown as Report;
  }, refetchInterval: 60000, refetchOnWindowFocus: true });
  const workers = useQuery({ queryKey: ['admin-partner-registered-workers',validPartnerId,workerPage], enabled: !!validPartnerId, queryFn: async () => {
    const { data,error } = await supabase.rpc('admin_partner_registered_workers', { p_partner_id: validPartnerId!, p_page: workerPage, p_page_size: PAGE_SIZE });
    if (error) throw new Error(error.message);
    return data as unknown as { total: number; rows: WorkerRow[] };
  } });
  const rows = query.data?.rows || [];
  const summary = query.data?.summary;
  const selectedName = rows.find(p => p.id === validPartnerId)?.name;
  return <Card className="min-w-0"><CardHeader><CardTitle>Partner registrations & worker sources</CardTitle><p className="text-sm text-muted-foreground">All registered partner accounts, including incomplete registrations. Historical worker registrations include archived accounts.</p></CardHeader><CardContent className="space-y-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[['Total registered partners',summary?.partners],['Direct workers',summary?.direct],['Partner-created workers',summary?.partner],['Source not confirmed',summary?.unknown]].map(([label,value]) => <div key={label as string} className="rounded-lg border p-3"><p className="text-2xl font-bold tabular-nums">{number(query.isError ? undefined : value as number)}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div>
    <div className="flex flex-col gap-3 sm:flex-row"><div className="flex-1 space-y-1"><Label htmlFor="partner-registration-search">Search partners</Label><Input id="partner-registration-search" value={search} onChange={e => patch({ partnerSearch: e.target.value, partnerPage: null })} placeholder="Name, centre, ID or mobile" /></div><div className="space-y-1"><Label>Sort partners</Label><Select value={sort} onValueChange={v => patch({ partnerSort: v, partnerPage: null })}><SelectTrigger aria-label="Sort partners"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="workers">Most workers registered</SelectItem><SelectItem value="name">Partner name</SelectItem></SelectContent></Select></div><Button className="self-end" variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>Refresh registrations</Button></div>
    {query.isError ? <div role="alert" className="space-y-2"><p>Partner registrations could not be loaded. Counts are unknown, not zero.</p><Button onClick={() => void query.refetch()}>Retry registrations</Button></div> : query.isLoading ? <p role="status">Loading partner registrations…</p> : <><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><caption className="sr-only">Workers registered by each eMitra partner</caption><thead><tr className="border-b text-muted-foreground">{['Partner','Centre / ID','Mobile','Status','All registrations','Selected period'].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(p => <tr className="border-b" key={p.id}><td className="p-2"><Button variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={() => patch({ partnerView:p.id,partnerWorkerPage:null,partnerWorker:null })}>{p.name || 'Name not provided'}</Button></td><td className="p-2">{p.centre || 'Not provided'}<div className="text-xs text-muted-foreground">{[p.partner_code,p.emitra_id].filter(Boolean).join(' · ') || 'ID not provided'}</div></td><td className="p-2">{p.mobile || 'Not provided'}</td><td className="p-2">{p.status.replace(/_/g,' ')}</td><td className="p-2 font-semibold">{number(p.workers)}</td><td className="p-2">{number(p.period_workers)}</td></tr>)}{rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center">No matching partners.</td></tr>}</tbody></table></div><AdminPagination page={page} pageSize={PAGE_SIZE} total={query.data?.total ?? null} rowCount={rows.length} hasNext={(page+1)*PAGE_SIZE<(query.data?.total || 0)} fetching={query.isFetching} onPageChange={p => patch({partnerPage:String(p)})} noun="partners" /></>}
    <Dialog open={!!validPartnerId} onOpenChange={open => { if(!open) patch({partnerView:null,partnerWorkerPage:null,partnerWorker:null}); }}><DialogContent className="max-w-2xl"><DialogTitle>{selectedName || 'Partner'} — registered workers</DialogTitle><DialogDescription>Created worker accounts, not completed KYC. Click a worker for their complete profile.</DialogDescription>{workers.isError ? <div role="alert"><p>Workers could not be loaded.</p><Button onClick={() => void workers.refetch()}>Retry workers</Button></div> : workers.isLoading ? <p>Loading workers…</p> : <><ul className="divide-y">{workers.data?.rows.map(w => <li key={w.user_id} className="py-3"><Button variant="link" className="h-auto p-0" onClick={() => patch({partnerWorker:w.user_id})}>{w.full_name || 'Name not provided'}</Button><p className="text-sm text-muted-foreground">{w.phone || 'Phone not provided'} · {new Date(w.registered_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})} IST{w.archived ? ' · Archived from partner list' : ''}</p></li>)}</ul>{workers.data?.total === 0 && <p>No worker accounts registered by this partner.</p>}<AdminPagination page={workerPage} pageSize={PAGE_SIZE} total={workers.data?.total ?? null} rowCount={workers.data?.rows.length || 0} hasNext={(workerPage+1)*PAGE_SIZE<(workers.data?.total || 0)} fetching={workers.isFetching} onPageChange={p => patch({partnerWorkerPage:String(p)})} noun="workers" /></>}</DialogContent></Dialog>
    <AdminWorkerProfileDialog workerId={workerId} name={workers.data?.rows.find(w => w.user_id===workerId)?.full_name || undefined} onClose={() => patch({partnerWorker:null})} />
  </CardContent></Card>;
}
