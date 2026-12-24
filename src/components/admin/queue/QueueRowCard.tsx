import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { formatWaited, queueTargetState } from '@/lib/adminQueues';
import QueueRowHistory from './QueueRowHistory';
import { fmt, sourceLabel } from './format';
import type { QueueRow } from './types';

const WAIT_STYLES = {
  overdue: { label: 'Overdue', className: 'border-destructive/40 bg-destructive/10 text-destructive' },
  due_soon: { label: 'Due soon', className: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300' },
  on_track: { label: 'On track', className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' },
} as const;

export function WaitingChip({ since, targetHours, now }: { since?: string | null; targetHours: number | null; now: number }) {
  const waited = formatWaited(since, now);
  const state = targetHours != null ? queueTargetState(since, targetHours, 1, now) : 'unknown';
  const style = state === 'overdue' || state === 'due_soon' || state === 'on_track' ? WAIT_STYLES[state] : null;
  return (
    <Badge
      variant="outline"
      className={cn('font-normal', style?.className)}
      title={since ? `Waiting since ${fmt(since)}` : undefined}
    >
      Waiting {waited}
      {style ? ` · ${style.label}` : ''}
    </Badge>
  );
}

type Props = {
  row: QueueRow;
  index: number;
  selected: boolean;
  onToggle: (id: string, checked: boolean) => void;
  assigneeName: string | null;
  targetHours: number | null;
  now: number;
  children: ReactNode;
};

export default function QueueRowCard({ row, index, selected, onToggle, assigneeName, targetHours, now, children }: Props) {
  const name = row.full_name || 'Unnamed worker';
  return (
    <Card
      tabIndex={0}
      data-queue-row={index}
      data-queue-id={row.id}
      aria-label={`${name}, row ${index + 1}`}
      className={cn(
        'p-4 grid gap-4 md:grid-cols-[240px_1fr] outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected && 'border-primary/60 bg-primary/5',
      )}
    >
      <div className="space-y-1">
        <div className="flex items-start gap-2">
          <Checkbox
            className="mt-1"
            checked={selected}
            onCheckedChange={(v) => onToggle(row.id, v === true)}
            aria-label={`Select ${name}`}
          />
          <div className="min-w-0">
            <p className="font-semibold">{name}</p>
            <p className="text-xs text-muted-foreground">{row.phone || row.email || '—'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <WaitingChip since={row.waiting_since} targetHours={targetHours} now={now} />
          <Badge variant="outline">{row.stage}</Badge>
          {row.primary_skill && <Badge variant="secondary">{row.primary_skill}</Badge>}
          {row.state && <Badge variant="outline">{row.state}</Badge>}
          {row.source_type && <Badge variant="outline">{sourceLabel(row.source_type)}</Badge>}
        </div>
        {row.job_title ? <p className="text-xs text-muted-foreground">Job: {row.job_title}</p> : null}
        <p className="text-xs text-muted-foreground">
          Assignee:{' '}
          <span className={assigneeName ? 'font-medium text-foreground' : undefined}>{assigneeName || 'Unassigned'}</span>
        </p>
      </div>
      <div>{children}</div>
      <QueueRowHistory row={row} />
    </Card>
  );
}
