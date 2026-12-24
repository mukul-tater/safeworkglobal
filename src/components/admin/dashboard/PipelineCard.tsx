import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DashboardSummary } from '@/lib/adminConsole';
import { formatCount } from './format';

const STAGES: Record<string, { label: string; tab: string }> = {
  kyc: { label: 'KYC review', tab: 'kyc' },
  awaiting_interview: { label: 'Interview', tab: 'interview' },
  awaiting_offer: { label: 'Offer', tab: 'offer' },
  awaiting_payment: { label: 'Payment', tab: 'payment' },
  trade_test: { label: 'Trade test', tab: 'trade_test' },
  medical: { label: 'Medical', tab: 'medical' },
  bond: { label: 'Bond', tab: 'bond' },
  pdot: { label: 'PDOT', tab: 'pdot' },
  deployment: { label: 'Deployment', tab: 'deployment' },
};

export default function PipelineCard({ summary }: { summary: DashboardSummary | undefined }) {
  const failed = summary?.errors.includes('pipeline') ?? false;
  const pipeline = summary?.pipeline ?? [];
  const max = Math.max(1, ...pipeline.map((s) => s.count));

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">GCC journey pipeline</CardTitle>
        <p className="text-sm text-muted-foreground">
          Workers at each stage now. <span className="text-warning">Stuck</span> means no update for 7+ days.
        </p>
      </CardHeader>
      <CardContent>
        {failed ? (
          <p className="text-sm text-warning">Pipeline didn't load.</p>
        ) : pipeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">{summary ? 'No workers in the journey.' : 'Loading…'}</p>
        ) : (
          <ul className="space-y-1">
            {pipeline.map((s) => {
              const meta = STAGES[s.stage] ?? { label: s.stage, tab: s.stage };
              const normal = Math.max(0, s.count - s.stuck);
              return (
                <li key={s.stage}>
                  <Link
                    to={`/admin/journey-ops?tab=${meta.tab}`}
                    className="grid min-h-11 grid-cols-[6.5rem_1fr_auto] items-center gap-3 rounded-md px-1 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`${meta.label}: ${s.count} workers, ${s.stuck} stuck`}
                  >
                    <span className="truncate text-sm">{meta.label}</span>
                    <span className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <span className="h-full bg-primary" style={{ width: `${(normal / max) * 100}%` }} />
                      <span className="h-full bg-warning" style={{ width: `${(s.stuck / max) * 100}%` }} />
                    </span>
                    <span className="whitespace-nowrap text-right text-sm tabular-nums">
                      <span className="font-semibold">{formatCount(s.count)}</span>
                      {s.stuck > 0 && <span className="ml-2 text-xs text-warning">{formatCount(s.stuck)} stuck</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
