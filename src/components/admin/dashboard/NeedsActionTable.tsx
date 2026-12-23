import { CheckCircle2, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatTarget, formatWaited, type QueueTargetState } from '@/lib/adminQueues';
import { cn } from '@/lib/utils';
import { formatCount, targetStateLabel, type NeedsActionRow } from './format';

const CHIP_CLASS: Record<QueueTargetState, string> = {
  overdue: 'bg-destructive/10 text-destructive',
  due_soon: 'bg-warning/10 text-warning',
  on_track: 'bg-success/10 text-success',
  empty: 'bg-muted text-muted-foreground',
  unknown: 'bg-muted text-muted-foreground',
};

type Props = {
  rows: NeedsActionRow[];
  /** True when some counts failed; "Caught up" is never shown then. */
  hasErrors: boolean;
  loading: boolean;
  now: number;
};

export default function NeedsActionTable({ rows, hasErrors, loading, now }: Props) {
  const caughtUp = !loading && !hasErrors && rows.length === 0;
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg" id="needs-action-title">Needs action</CardTitle>
        <p className="text-sm text-muted-foreground">Queues with work waiting, most overdue first.</p>
      </CardHeader>
      <CardContent className="p-0 sm:px-6 sm:pb-6">
        {caughtUp ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-success" aria-hidden="true" />
            <p className="font-medium">Caught up</p>
            <p className="text-sm text-muted-foreground">No queue has anything waiting.</p>
          </div>
        ) : rows.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">
            {loading
              ? 'Loading queues…'
              : "No work waiting in the queues that loaded, but some numbers didn't load. Retry before treating this as caught up."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm" aria-labelledby="needs-action-title">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium sm:pl-0">Queue</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Waiting</th>
                  <th scope="col" className="px-3 py-2 font-medium">Oldest</th>
                  <th scope="col" className="px-3 py-2 font-medium">Target</th>
                  <th scope="col" className="px-3 py-2 font-medium">Owner</th>
                  <th scope="col" className="px-4 py-2 sm:pr-0"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const unknown = row.count == null;
                  return (
                    <tr key={row.queue.key} className="border-b last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-normal sm:pl-0">
                        <span className="block font-medium">{row.queue.title}</span>
                        <span className="block text-xs text-muted-foreground">{row.queue.detail}</span>
                      </th>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums">{unknown ? '—' : formatCount(row.count)}</td>
                      <td className="whitespace-nowrap px-3 py-3 tabular-nums">{unknown ? '—' : formatWaited(row.oldestAt, now)}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {unknown ? (
                          <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">Didn't load</span>
                        ) : (
                          <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', CHIP_CLASS[row.state])}>
                            {row.state === 'unknown' ? '—' : targetStateLabel(row.state)} · {formatTarget(row.queue.targetHours)}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{row.queue.owner}</td>
                      <td className="px-4 py-1 text-right sm:pr-0">
                        <Link
                          to={row.queue.href}
                          className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-md px-2 font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`Open ${row.queue.title}`}
                        >
                          Open
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
