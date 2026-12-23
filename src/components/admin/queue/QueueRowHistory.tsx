import { useEffect, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { loadAuditLog, type AuditLogEntry } from '@/lib/adminConsole';
import { fmt } from './format';
import type { QueueRow } from './types';

const MILESTONES: { key: string; label: string }[] = [
  { key: 'created_at', label: 'Journey started' },
  { key: 'kyc_submitted_at', label: 'KYC submitted' },
  { key: 'kyc_verified_at', label: 'KYC verified' },
  { key: 'media_submitted_at', label: 'Skill proof submitted' },
  { key: 'interview_scheduled_at', label: 'Interview scheduled' },
  { key: 'interview_rated_at', label: 'Interview scored' },
  { key: 'paid_at', label: 'Paid' },
  { key: 'trade_test_scheduled_at', label: 'Trade test scheduled' },
  { key: 'medical_scheduled_at', label: 'Medical scheduled' },
  { key: 'bond_couriered_at', label: 'Bond couriered' },
  { key: 'bond_received_at', label: 'Bond original received' },
  { key: 'pdot_scheduled_at', label: 'PDOT scheduled' },
  { key: 'pdot_completed_at', label: 'PDOT completed' },
  { key: 'gcc_ready_at', label: 'GCC ready' },
  { key: 'deployed_at', label: 'Deployed' },
];

const show = (v: unknown) => (v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function describeChanges(entry: AuditLogEntry): string {
  const changes = (entry.metadata?.changes ?? null) as Record<string, { from?: unknown; to?: unknown }> | null;
  if (!changes || typeof changes !== 'object') return entry.action;
  const parts = Object.entries(changes).map(([field, c]) => `${field}: ${show(c?.from)} → ${show(c?.to)}`);
  return parts.length ? parts.join('; ') : entry.action;
}

function HistoryBody({ row }: { row: QueueRow }) {
  const [entries, setEntries] = useState<AuditLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAuditLog({ targetId: row.user_id, limit: 20 })
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load history');
      });
    return () => {
      cancelled = true;
    };
  }, [row.user_id]);

  const milestones = MILESTONES.filter((m) => row[m.key]).map((m) => ({ ...m, at: row[m.key] as string }));
  milestones.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  return (
    <div className="grid gap-3 pt-2 text-xs md:grid-cols-2">
      <div>
        <p className="mb-1 font-semibold">Admin changes</p>
        {error ? (
          <p className="text-destructive">{error}</p>
        ) : entries == null ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading history" />
        ) : entries.length === 0 ? (
          <p className="text-muted-foreground">No admin changes recorded.</p>
        ) : (
          <ul className="space-y-1">
            {entries.map((e) => (
              <li key={e.id} className="break-words">
                <span className="text-muted-foreground">{fmt(e.created_at)}</span> · {e.admin_name} ·{' '}
                <span className="text-muted-foreground">{e.target_type}</span> {describeChanges(e)}
                {e.reason ? <> · <em>{e.reason}</em></> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="mb-1 font-semibold">Milestones</p>
        {milestones.length === 0 ? (
          <p className="text-muted-foreground">No milestones yet.</p>
        ) : (
          <ul className="space-y-1">
            {milestones.map((m) => (
              <li key={m.key}>
                <span className="text-muted-foreground">{fmt(m.at)}</span> · {m.label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** "History" disclosure; the audit log is only fetched once it is opened. */
export default function QueueRowHistory({ row }: { row: QueueRow }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="md:col-span-2 border-t border-border pt-2">
      <CollapsibleTrigger className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        History
      </CollapsibleTrigger>
      <CollapsibleContent>{open ? <HistoryBody row={row} /> : null}</CollapsibleContent>
    </Collapsible>
  );
}
