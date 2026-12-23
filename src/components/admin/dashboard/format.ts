import { ADMIN_QUEUES, formatTarget, formatWaited, queueTargetState, type AdminQueueDefinition, type QueueTargetState } from '@/lib/adminQueues';
import type { DashboardSummary } from '@/lib/adminConsole';

export type DashboardPeriod = 'today' | '7d' | '30d';

export const PERIOD_OPTIONS: { value: DashboardPeriod; label: string; previousLabel: string }[] = [
  { value: 'today', label: 'Today', previousLabel: 'yesterday' },
  { value: '7d', label: '7 days', previousLabel: 'previous 7 days' },
  { value: '30d', label: '30 days', previousLabel: 'previous 30 days' },
];

export function parsePeriod(value: string | null): DashboardPeriod {
  return value === 'today' || value === '30d' ? value : '7d';
}

/** Today runs from local midnight; other periods are rolling windows ending now. */
export function periodRange(period: DashboardPeriod, now = new Date()): { from: Date; to: Date } {
  if (period === 'today') {
    const from = new Date(now);
    from.setHours(0, 0, 0, 0);
    return { from, to: now };
  }
  const days = period === '30d' ? 30 : 7;
  return { from: new Date(now.getTime() - days * 86_400_000), to: now };
}

export function formatCount(n: number | null | undefined): string {
  return n == null ? '—' : n.toLocaleString('en-IN');
}

export function formatRupees(n: number | null | undefined): string {
  if (n == null) return '—';
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

/** "just now", "5 min ago", "3 d 2 h ago". */
export function formatAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const ms = now - new Date(iso).getTime();
  if (Number.isFinite(ms) && ms < 60_000) return 'just now';
  const waited = formatWaited(iso, now);
  return waited === '—' ? waited : `${waited} ago`;
}

/** Percent change; null when there is no baseline to compare against. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

export type NeedsActionRow = {
  queue: AdminQueueDefinition;
  count: number | null;
  oldestAt: string | null;
  state: QueueTargetState;
  /** Waited / target; higher is more urgent. */
  urgency: number;
};

/** Rows for queues with work waiting or an unknown count. Overdue first, then most urgent. */
export function buildNeedsActionRows(summary: DashboardSummary | undefined, now = Date.now()): NeedsActionRow[] {
  if (!summary) return [];
  const rows: NeedsActionRow[] = [];
  for (const queue of ADMIN_QUEUES) {
    const snap = summary.queues?.[queue.key];
    const failed = snap == null || summary.errors.includes(queue.key);
    const count = failed ? null : snap.count;
    if (count === 0) continue;
    const oldestAt = failed ? null : snap.oldest_at;
    const state = queueTargetState(oldestAt, queue.targetHours, count, now);
    const waitedHours = oldestAt ? (now - new Date(oldestAt).getTime()) / 3_600_000 : 0;
    const urgency = Number.isFinite(waitedHours) ? waitedHours / queue.targetHours : 0;
    rows.push({ queue, count, oldestAt, state, urgency });
  }
  const rank = (row: NeedsActionRow) => (row.count == null ? 2 : row.state === 'overdue' ? 0 : 1);
  return rows.sort((a, b) => rank(a) - rank(b) || b.urgency - a.urgency);
}

const TARGET_STATE_LABEL: Record<QueueTargetState, string> = {
  overdue: 'Overdue',
  due_soon: 'Due soon',
  on_track: 'On track',
  empty: 'Clear',
  unknown: 'Unknown',
};

export function targetStateLabel(state: QueueTargetState): string {
  return TARGET_STATE_LABEL[state];
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function needsActionCsv(rows: NeedsActionRow[], now = Date.now()): string {
  const header = ['Queue', 'Waiting', 'Oldest waiting', 'Status', 'Target', 'Owner', 'Link'];
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const lines = rows.map((r) => [
    r.queue.title,
    r.count == null ? "Didn't load" : r.count,
    r.count == null ? '' : formatWaited(r.oldestAt, now),
    r.count == null ? "Didn't load" : targetStateLabel(r.state),
    formatTarget(r.queue.targetHours),
    r.queue.owner,
    `${origin}${r.queue.href}`,
  ].map(csvCell).join(','));
  return [header.join(','), ...lines].join('\n');
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
