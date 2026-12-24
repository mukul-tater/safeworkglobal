import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import type { DashboardSummary } from '@/lib/adminConsole';
import { cn } from '@/lib/utils';
import Sparkline from './Sparkline';
import { formatCount, formatRupees, percentChange } from './format';

type Tile = {
  label: string;
  value: string;
  current?: number;
  previous?: number;
  series: number[];
  note?: string;
  href: string;
};

function Delta({ current, previous, previousLabel }: { current: number; previous: number; previousLabel: string }) {
  const pct = percentChange(current, previous);
  if (pct == null) return null;
  const rounded = Math.round(pct);
  const up = rounded > 0;
  const down = rounded < 0;
  const Icon = down ? ArrowDownRight : ArrowUpRight;
  return (
    <p className={cn('flex items-center gap-1 text-xs', up ? 'text-success' : down ? 'text-destructive' : 'text-muted-foreground')}>
      {(up || down) && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      <span>
        {up ? '+' : ''}
        {rounded}% vs {previousLabel}
      </span>
    </p>
  );
}

export default function KpiTiles({ summary, previousLabel }: { summary: DashboardSummary | undefined; previousLabel: string }) {
  const kpis = summary?.kpis ?? null;
  const series = summary?.series ?? [];
  const signups = kpis?.worker_signups;
  const assistedPct = signups && signups.current > 0 ? Math.round((signups.assisted / signups.current) * 100) : null;

  const tiles: Tile[] = [
    {
      label: 'Assessment fees collected',
      value: formatRupees(kpis?.fees_collected.current),
      current: kpis?.fees_collected.current,
      previous: kpis?.fees_collected.previous,
      series: series.map((d) => d.fees),
      href: '/admin/journey-ops?tab=payment',
    },
    {
      label: 'New worker sign-ups',
      value: formatCount(signups?.current),
      current: signups?.current,
      previous: signups?.previous,
      series: series.map((d) => d.signups),
      note: assistedPct != null ? `${assistedPct}% via eMitra / LSP` : undefined,
      href: '/admin/workers',
    },
    {
      label: 'Workers deployed',
      value: formatCount(kpis?.deployed.current),
      current: kpis?.deployed.current,
      previous: kpis?.deployed.previous,
      series: series.map((d) => d.deployed),
      href: '/admin/journey-ops?tab=deployment',
    },
    {
      label: 'Active job listings',
      value: formatCount(kpis?.jobs.active),
      series: [],
      note: kpis ? `${formatCount(kpis.jobs.pending)} waiting for approval` : undefined,
      href: '/admin/jobs',
    },
  ];

  return (
    <section aria-label="Key numbers" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((tile) => (
        <Card key={tile.label} className="min-w-0">
          <CardContent className="flex h-full flex-col gap-2 p-4">
            <Link to={tile.href} className="text-sm text-muted-foreground hover:text-foreground hover:underline">
              {tile.label}
            </Link>
            <div className="flex items-end justify-between gap-3">
              <p className="text-2xl font-bold tabular-nums tracking-tight md:text-3xl">{tile.value}</p>
              <Sparkline values={tile.series} className="h-8 w-24 shrink-0 text-primary" />
            </div>
            {kpis == null ? (
              <p className="text-xs text-warning">Didn't load</p>
            ) : (
              <>
                {tile.current != null && tile.previous != null && (
                  <Delta current={tile.current} previous={tile.previous} previousLabel={previousLabel} />
                )}
                {tile.note && <p className="text-xs text-muted-foreground">{tile.note}</p>}
              </>
            )}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
