import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import AdminPagination from '@/components/admin/AdminPagination';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { loadAuditLog, type AuditLogEntry } from '@/lib/adminConsole';

const PAGE_SIZE = 50;
const ALL = 'all';

const TARGET_TYPES: { value: string; label: string }[] = [
  { value: 'worker_verification', label: 'Worker journey' },
  { value: 'worker_assessment_payments', label: 'Assessment payments' },
  { value: 'worker_bond_security', label: 'Bond & security' },
  { value: 'worker_profiles', label: 'Worker profiles' },
  { value: 'partner_profiles', label: 'Partner profiles' },
  { value: 'withdrawal_requests', label: 'Withdrawals' },
  { value: 'jobs', label: 'Jobs' },
  { value: 'disputes', label: 'Disputes' },
  { value: 'content_flags', label: 'Content flags' },
  { value: 'assessments', label: 'Trade tests' },
  { value: 'contact_submissions', label: 'Contact submissions' },
  { value: 'user_roles', label: 'User roles' },
  { value: 'admin_team', label: 'Admin team' },
];

const TYPE_LABELS = new Map(TARGET_TYPES.map((t) => [t.value, t.label]));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "kyc_status" → "Kyc status"; "set_scopes" → "Set scopes". */
function words(raw: string): string {
  const text = raw.replace(/[_-]+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : raw;
}

function plainValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'empty';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'string') return /^[a-z0-9]+(_[a-z0-9]+)+$/.test(value) ? value.replace(/_/g, ' ') : value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.length ? value.map(plainValue).join(', ') : 'none';
  return JSON.stringify(value);
}

type Change = { field: string; from: unknown; to: unknown };

function changesOf(entry: AuditLogEntry): Change[] {
  const raw = entry.metadata?.changes;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([field, diff]) => {
    const d = (diff && typeof diff === 'object' ? diff : {}) as { from?: unknown; to?: unknown };
    return { field, from: d.from, to: d.to };
  });
}

/** Metadata other than `changes` / `subject_user_id`, e.g. `scopes` on admin team actions. */
function extraDetails(entry: AuditLogEntry): [string, unknown][] {
  if (!entry.metadata) return [];
  return Object.entries(entry.metadata).filter(([key]) => key !== 'changes' && key !== 'subject_user_id');
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function AdminAuditLog() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTarget = searchParams.get('target')?.trim() ?? '';
  const targetId = UUID_RE.test(rawTarget) ? rawTarget : null;
  const rawType = searchParams.get('type') ?? ALL;
  const targetType = TYPE_LABELS.has(rawType) ? rawType : ALL;
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [targetType, targetId]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const query = useQuery({
    queryKey: ['admin-audit-log', page, targetType, targetId],
    queryFn: () =>
      loadAuditLog({
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        targetType: targetType === ALL ? null : targetType,
        targetId,
      }),
    placeholderData: keepPreviousData,
  });

  const rows = query.data ?? [];
  const total = rows.length > 0 ? Number(rows[0].total_count) : query.data ? 0 : null;
  const hasNext = total == null ? rows.length === PAGE_SIZE : (page + 1) * PAGE_SIZE < total;

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin Panel"
      portalName="Admin Panel"
      profileMenuItems={adminProfileMenu}
    >
      <div className="max-w-6xl space-y-6">
        <div>
          <h1 className="mb-2 text-2xl font-bold">Audit log</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Every status change made by an admin, who made it, and why. Recorded by the database, so it covers
            changes from any page.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="audit-type">Record type</Label>
            <Select value={targetType} onValueChange={(value) => updateParam('type', value === ALL ? null : value)}>
              <SelectTrigger id="audit-type" className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All</SelectItem>
                {TARGET_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {rawTarget && (
            <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
              <span>
                {targetId ? (
                  <>
                    Showing one record: <code className="text-xs">{targetId}</code>
                  </>
                ) : (
                  'The record link is not a valid ID, so all records are shown.'
                )}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                aria-label="Clear record filter"
                onClick={() => updateParam('target', null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>

        <Card>
          <CardContent className="p-0">
            {query.isLoading ? (
              <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading audit log…
              </div>
            ) : query.error ? (
              <p className="p-6 text-sm text-destructive">
                {query.error instanceof Error ? query.error.message : 'Could not load the audit log.'}
              </p>
            ) : rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No admin actions match these filters.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-44">When</TableHead>
                    <TableHead className="w-40">Admin</TableHead>
                    <TableHead className="w-48">Record</TableHead>
                    <TableHead>What changed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((entry) => {
                    const changes = changesOf(entry);
                    const extras = extraDetails(entry);
                    return (
                      <TableRow key={entry.id} className="align-top">
                        <TableCell className="whitespace-nowrap text-sm">{formatWhen(entry.created_at)}</TableCell>
                        <TableCell className="text-sm">{entry.admin_name}</TableCell>
                        <TableCell className="text-sm">
                          <span className="block font-medium">
                            {TYPE_LABELS.get(entry.target_type) ?? words(entry.target_type)}
                          </span>
                          <button
                            type="button"
                            className="block max-w-[11rem] truncate font-mono text-xs text-primary hover:underline"
                            title="Show only this record"
                            onClick={() => updateParam('target', entry.target_id)}
                          >
                            {entry.target_id}
                          </button>
                        </TableCell>
                        <TableCell className="text-sm">
                          <span className="block font-medium">{words(entry.action)}</span>
                          {changes.length > 0 && (
                            <ul className="mt-1 space-y-0.5">
                              {changes.map((change) => (
                                <li key={change.field}>
                                  <span className="text-muted-foreground">{words(change.field)}:</span>{' '}
                                  {plainValue(change.from)} → {plainValue(change.to)}
                                </li>
                              ))}
                            </ul>
                          )}
                          {extras.length > 0 && (
                            <ul className="mt-1 space-y-0.5">
                              {extras.map(([key, value]) => (
                                <li key={key}>
                                  <span className="text-muted-foreground">{words(key)}:</span> {plainValue(value)}
                                </li>
                              ))}
                            </ul>
                          )}
                          {entry.reason && (
                            <p className="mt-1">
                              <span className="text-muted-foreground">Reason:</span> {entry.reason}
                            </p>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <AdminPagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          rowCount={rows.length}
          hasNext={hasNext}
          fetching={query.isFetching}
          onPageChange={setPage}
          noun="actions"
        />
      </div>
    </DashboardLayout>
  );
}
