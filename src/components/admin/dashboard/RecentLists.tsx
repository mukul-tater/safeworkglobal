import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import PostedByBadge from '@/components/jobs/PostedByBadge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { displayableEmail } from '@/lib/workerAuthEmail';
import { cn } from '@/lib/utils';
import { workerRegistrationSource } from '@/lib/adminWorkerSource';

const ROLE_PRIORITY = ['admin', 'employer', 'partner', 'worker'];
const ROLE_CLASS: Record<string, string> = {
  admin: 'bg-destructive/10 text-destructive',
  employer: 'bg-primary/10 text-primary',
  worker: 'bg-success/10 text-success',
  partner: 'bg-warning/10 text-warning',
};
const JOB_STATUS_CLASS: Record<string, string> = {
  ACTIVE: 'bg-success/10 text-success',
  PENDING: 'bg-warning/10 text-warning',
  DRAFT: 'bg-muted text-muted-foreground',
};

type RecentUser = { id: string; name: string; email: string; created_at: string; role: string; source?: string };

async function loadRecentUsers(): Promise<RecentUser[]> {
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, created_at')
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw new Error(error.message);
  const ids = (profiles ?? []).map((p) => p.id);
  const rolesByUser = new Map<string, string[]>();
  if (ids.length) {
    const { data: roles, error: rolesError } = await supabase.from('user_roles').select('user_id, role').in('user_id', ids);
    if (rolesError) throw new Error(rolesError.message);
    for (const r of roles ?? []) rolesByUser.set(r.user_id, [...(rolesByUser.get(r.user_id) ?? []), String(r.role)]);
  }
  const sourceByUser = new Map<string, string>();
  if (ids.length) {
    const { data: workers, error: sourceError } = await supabase.from('worker_profiles').select('user_id,source_type,source_partner_id,added_by_org_id').in('user_id', ids);
    if (sourceError) ids.forEach(id => sourceByUser.set(id, 'Source not confirmed'));
    else workers?.forEach(w => sourceByUser.set(w.user_id, workerRegistrationSource(w) === 'Organic' ? 'Direct' : workerRegistrationSource(w)));
  }
  return (profiles ?? []).map((p) => {
    const roles = rolesByUser.get(p.id) ?? [];
    const role = ROLE_PRIORITY.find((r) => roles.includes(r)) ?? roles[0] ?? 'no role';
    return {
      id: p.id,
      name: p.full_name || 'No name',
      email: displayableEmail(p.email) || 'No contact email yet',
      created_at: p.created_at,
      role,
      source: role === 'worker' ? sourceByUser.get(p.id) || 'Source not confirmed' : undefined,
    };
  });
}

async function loadRecentJobs() {
  const { data, error } = await supabase
    .from('jobs')
    .select('id, title, location, status, created_at, posted_by_role')
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw new Error(error.message);
  return data ?? [];
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function ListCard({ title, href, children }: { title: string; href: string; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-2">
        <CardTitle className="text-lg">{title}</CardTitle>
        <Link to={href} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
          View all
        </Link>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const queryOptions = { refetchInterval: 60_000, refetchOnWindowFocus: true } as const;

export function RecentSignups() {
  const query = useQuery({ queryKey: ['admin-dashboard', 'recent-users'], queryFn: loadRecentUsers, ...queryOptions });
  return (
    <ListCard title="Recent sign-ups" href="/admin/users">
      {query.isError ? (
        <p className="text-sm text-warning">Sign-ups didn't load.</p>
      ) : !query.data ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : query.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No users yet.</p>
      ) : (
        <ul className="divide-y">
          {query.data.map((u) => (
            <li key={u.id} className="flex min-w-0 items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{u.name}</p>
                <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                {u.source && <p className="text-xs text-muted-foreground">{u.source}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge className={cn('capitalize', ROLE_CLASS[u.role] ?? 'bg-muted text-muted-foreground')}>{u.role}</Badge>
                <span className="text-xs text-muted-foreground">{shortDate(u.created_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ListCard>
  );
}

export function RecentJobs() {
  const query = useQuery({ queryKey: ['admin-dashboard', 'recent-jobs'], queryFn: loadRecentJobs, ...queryOptions });
  return (
    <ListCard title="Recent jobs" href="/admin/jobs">
      {query.isError ? (
        <p className="text-sm text-warning">Jobs didn't load.</p>
      ) : !query.data ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : query.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs posted yet.</p>
      ) : (
        <ul className="divide-y">
          {query.data.map((job) => (
            <li key={job.id} className="flex min-w-0 items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{job.title}</p>
                <p className="truncate text-xs text-muted-foreground">{job.location}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                <PostedByBadge role={job.posted_by_role || 'employer'} />
                <Badge className={JOB_STATUS_CLASS[job.status] ?? 'bg-muted text-muted-foreground'}>{job.status}</Badge>
                <span className="text-xs text-muted-foreground">{shortDate(job.created_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ListCard>
  );
}
