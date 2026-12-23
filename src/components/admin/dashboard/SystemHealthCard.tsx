import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DashboardSummary } from '@/lib/adminConsole';
import { cn } from '@/lib/utils';
import { formatAgo, formatCount } from './format';

type Props = {
  summary: DashboardSummary | undefined;
  /** Round trip of the last successful summary call, measured in the browser. */
  roundTripMs: number | null;
  /** The last summary call failed. */
  unreachable: boolean;
  now: number;
};

function Row({ label, children, tone }: { label: string; children: ReactNode; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        {tone && (
          <span
            aria-hidden="true"
            className={cn('h-2 w-2 shrink-0 rounded-full', tone === 'ok' ? 'bg-success' : tone === 'warn' ? 'bg-warning' : 'bg-destructive')}
          />
        )}
        {label}
      </dt>
      <dd className="text-right text-sm font-medium">{children}</dd>
    </div>
  );
}

export default function SystemHealthCard({ summary, roundTripMs, unreachable, now }: Props) {
  const health = summary?.health ?? null;
  const healthFailed = summary?.errors.includes('health') ?? false;
  const failed = health?.aksh_failed ?? null;
  const pending = health?.aksh_pending ?? null;

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-1">
        <CardTitle className="text-lg">System health</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          <Row label="Database / API" tone={unreachable ? 'bad' : summary ? 'ok' : undefined}>
            {unreachable ? (
              <span className="text-destructive">Not reachable</span>
            ) : summary ? (
              <>Reachable{roundTripMs != null && <span className="text-muted-foreground"> · {roundTripMs} ms</span>}</>
            ) : (
              '—'
            )}
          </Row>
          {health && !healthFailed && (
            <>
              <Row label="Last paid assessment">
                {health.last_paid_payment_at ? formatAgo(health.last_paid_payment_at, now) : 'None yet'}
              </Row>
              <Row label="1StopAksh payment webhooks" tone={failed ? 'bad' : pending ? 'warn' : 'ok'}>
                <Link to="/admin/lsps" className="text-primary hover:underline">
                  <span className={cn(failed ? 'text-destructive' : undefined)}>{formatCount(failed)} failed</span>
                  {' · '}
                  {formatCount(pending)} pending
                </Link>
                {health.aksh_last_sent_at && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    Last sent {formatAgo(health.aksh_last_sent_at, now)}
                  </span>
                )}
              </Row>
              <Row label="Last admin action">
                {health.last_admin_action_at ? formatAgo(health.last_admin_action_at, now) : 'None recorded'}
              </Row>
            </>
          )}
        </dl>
        {(healthFailed || (summary && !health)) && (
          <p className="py-2 text-sm text-warning">Other health signals didn't load.</p>
        )}
      </CardContent>
    </Card>
  );
}
