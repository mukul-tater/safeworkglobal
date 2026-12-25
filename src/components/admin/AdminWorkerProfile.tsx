import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { adminRecords } from '@/lib/adminRecords';
import { workerRegistrationSource } from '@/lib/adminWorkerSource';
import { partnerDisplayName } from '@/lib/partnerContact';
import { displayableEmail } from '@/lib/workerAuthEmail';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { SKILL_MEDIA_LINK_SECONDS } from '@/lib/workerSkillMedia';
import AdminUserMediaSection from './AdminUserMediaSection';

const OMIT = /^(id|user_id|worker_id|employer_id|created_by|updated_by|reviewed_by|rated_by|approved_by|verified_by|interviewer_user_id|quiz_item_id|source_partner_id|added_by_org_id|expected_salary.*|expected_wage.*|pan_number)$/;
const label = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
function FileValue({ value, field }: { value: string; field: string }) {
  const match = value.match(/\/storage\/v1\/object\/(?:sign|public|authenticated)\/(worker-documents|worker-videos)\/([^?]+)/);
  const bucket = match?.[1] || 'worker-documents';
  const path = match ? decodeURIComponent(match[2]) : !/^https?:\/\//i.test(value) ? value : null;
  const query = useQuery({ queryKey: ['admin-worker-file',bucket,path], enabled: !!path, queryFn: async () => {
    const { data,error } = await supabase.storage.from(bucket).createSignedUrl(path!, bucket === 'worker-videos' ? SKILL_MEDIA_LINK_SECONDS : 600);
    if (error || !data?.signedUrl) throw new Error('Could not open file');
    return data.signedUrl;
  } });
  if (path && query.isLoading) return <span>Loading file…</span>;
  if (path && query.isError) return <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry file</Button>;
  return <a className="text-primary underline" href={query.data || value} target="_blank" rel="noreferrer">Open {label(field)}</a>;
}
function Value({ value, field }: { value: any; field: string }) {
  if (value == null || value === '') return <span className="text-muted-foreground">Not provided</span>;
  if (typeof value === 'boolean') return <>{value ? 'Yes' : 'No'}</>;
  if (Array.isArray(value)) return <>{value.length ? value.map((v, i) => <div key={i}><Value value={v} field={field} /></div>) : 'Not provided'}</>;
  if (typeof value === 'object') return <dl className="space-y-1">{Object.entries(value).filter(([k]) => !OMIT.test(k)).map(([k,v]) => <div key={k}><dt className="font-medium inline">{label(k)}: </dt><dd className="inline"><Value value={v} field={k} /></dd></div>)}</dl>;
  if (/^https?:\/\//i.test(String(value)) || /(?:_path|storage_path)$/.test(field)) return <FileValue value={String(value)} field={field} />;
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(String(value))) {
    const date = new Date(String(value));
    if (!Number.isNaN(date.getTime())) return <>{date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'long', ...(String(value).includes('T') ? { timeStyle: 'short' as const } : {}) })}{String(value).includes('T') ? ' IST' : ''}</>;
  }
  if (['amount', 'payment_amount', 'service_charge', 'applied_service_charge'].includes(field) && Number.isFinite(Number(value))) return <>₹{Number(value).toLocaleString('en-IN')}</>;
  return <>{String(value).replace(/_/g, ' ')}</>;
}
function Fields({ row }: { row: Record<string, any> }) {
  return <dl className="grid gap-3 sm:grid-cols-2">{Object.entries(row).filter(([key]) => !OMIT.test(key)).map(([key,value]) => <div key={key} className="min-w-0"><dt className="text-xs text-muted-foreground">{label(key)}</dt><dd className="text-sm break-words">{key === 'amount' && row.currency && row.currency !== 'INR' && Number.isFinite(Number(value)) ? `${row.currency} ${Number(value).toLocaleString('en-IN')}` : <Value value={key === 'email' ? displayableEmail(value) : value} field={key} />}</dd></div>)}</dl>;
}
function Source({ profile }: { profile: Record<string, any> | undefined }) {
  const source = workerRegistrationSource(profile);
  const query = useQuery({
    queryKey: ['admin-worker-source', profile?.source_partner_id, profile?.added_by_org_id],
    enabled: source === 'Partner-created',
    queryFn: async () => {
      const result: Record<string, any> = {};
      if (profile?.source_partner_id) {
        const { data, error } = await supabase.from('partner_profiles').select('user_id, center_name, agency_name, owner_name, partner_code, emitra_id, mobile').eq('id', profile.source_partner_id).maybeSingle();
        if (error) throw new Error('Could not load centre details');
        const { data: account, error: accountError } = data?.user_id ? await supabase.from('profiles').select('full_name').eq('id', data.user_id).maybeSingle() : { data: null, error: null };
        if (accountError) throw new Error('Could not load partner name');
        Object.assign(result, { partner_name: partnerDisplayName(data?.owner_name, account?.full_name), centre_reference: profile.source_partner_id, ...(data || { centre_name: 'Not available' }) });
      }
      if (profile?.added_by_org_id) {
        const { data, error } = await supabase.from('partners').select('partner_code').eq('id', profile.added_by_org_id).maybeSingle();
        if (error) throw new Error('Could not load partner details');
        const { data: extra, error: extraError } = await supabase.from('partner_profiles_ext').select('company_name').eq('partner_id', profile.added_by_org_id).maybeSingle();
        if (extraError) throw new Error('Could not load partner name');
        Object.assign(result, { partner_reference: profile.added_by_org_id, ...(data || {}), ...(extra || { company_name: 'Not available' }) });
      }
      return result;
    },
  });
  return <Card className="p-4 space-y-3"><h3 className="font-semibold">Registration source</h3><Badge variant="outline">{source}</Badge>{source === 'Partner-created' && <>{query.isLoading ? <p>Loading partner details…</p> : query.isError ? <div><p className="text-destructive">Partner-created; partner details could not be loaded.</p><Button variant="outline" onClick={() => void query.refetch()}>Retry partner details</Button></div> : Object.keys(query.data || {}).length ? <Fields row={query.data!} /> : <p>Partner identity not recorded.</p>}</>}</Card>;
}
const SECTIONS = [
  ['Skills', 'worker_skills', 'worker_id'],
  ['Work experience', 'work_experience', 'worker_id'],
  ['Certifications', 'worker_certifications', 'worker_id'],
  ['Applications', 'job_applications', 'worker_id', 'id,status,applied_at,applied_service_charge,jobs(title,country,service_charge)'],
  ['Journey, KYC & deployment', 'worker_verification', 'user_id', '*,jobs:journey_job_id(title,country)'],
  ['Video interviews', 'worker_verification_interviews', 'user_id'],
  ['Trade assessments', 'assessments', 'worker_id'],
  ['Assessment payments', 'worker_assessment_payments', 'user_id'],
  ['Other payments', 'payments', 'worker_id'],
  ['Bond & security', 'worker_bond_security', 'user_id'],
  ['Offer letters', 'worker_job_offer_letters', 'user_id'],
  ['Documents', 'worker_documents', 'worker_id'],
  ['Change history', 'worker_change_log', 'worker_id'],
] as const;
function Records({ workerId, title, table, field, select }: { workerId: string; title: string; table: string; field: string; select?: string }) {
  const query = useQuery({ queryKey: ['admin-worker-records', workerId, table, select], queryFn: () => adminRecords(table, field, workerId, select) });
  return <Card className="p-4 space-y-3"><h3 className="font-semibold">{title}</h3>{query.isLoading ? <p className="text-sm text-muted-foreground">Loading {title.toLowerCase()}…</p> : query.isError ? <div className="space-y-2"><p className="text-sm text-destructive">Could not load {title.toLowerCase()}. Other sections remain available.</p><Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry {title.toLowerCase()}</Button></div> : !query.data?.length ? <p className="text-sm text-muted-foreground">No records provided.</p> : query.data.map((row) => <div key={row.id} className="border-t pt-3 first:border-0 first:pt-0"><Fields row={row} /></div>)}</Card>;
}
export default function AdminWorkerProfile({ workerId }: { workerId: string }) {
  const profile = useQuery({ queryKey: ['admin-worker-records', workerId, 'worker_profiles'], queryFn: () => adminRecords('worker_profiles', 'user_id', workerId) });
  return <div className="space-y-4"><Records workerId={workerId} title="Account & contact" table="profiles" field="id" /><Card className="p-4 space-y-3"><h3 className="font-semibold">Personal details & passport</h3>{profile.isLoading ? <p>Loading profile…</p> : profile.isError ? <><p className="text-destructive">Could not load worker profile.</p><Button variant="outline" onClick={() => void profile.refetch()}>Retry profile</Button></> : profile.data?.length ? <Fields row={profile.data[0]} /> : <p>Not provided</p>}</Card>{!profile.isLoading && <Source profile={profile.isError ? undefined : profile.data?.[0]} />}{SECTIONS.map(([title,table,field,select]) => <Records key={table} workerId={workerId} title={title} table={table} field={field} select={select} />)}<AdminUserMediaSection key={workerId} userId={workerId} /></div>;
}
export function AdminWorkerProfileDialog({ workerId, name, onClose }: { workerId: string | null; name?: string; onClose: () => void }) {
  return <Dialog open={!!workerId} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{name || 'Worker Profile'}</DialogTitle><DialogDescription>Complete worker details and recorded registration source.</DialogDescription></DialogHeader>{workerId && <AdminWorkerProfile key={workerId} workerId={workerId} />}</DialogContent></Dialog>;
}
