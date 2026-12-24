import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DashboardSummary } from '@/lib/adminConsole';
import { formatCount } from './format';

export default function PartnerNetworkCard({ summary }: { summary: DashboardSummary | undefined }) {
  const p = summary?.partners ?? null;
  const failed = summary?.errors.includes('partners_network') ?? false;
  const tiles = [
    { label: 'eMitra active', value: p?.emitra_active, href: '/admin/partners' },
    { label: 'eMitra pending', value: p?.emitra_pending, href: '/admin/partners' },
    { label: 'eMitra suspended', value: p?.emitra_suspended, href: '/admin/partners' },
    { label: 'LSPs active', value: p?.lsps_active, href: '/admin/lsps' },
    { label: 'Test centres active', value: p?.centres_active, href: '/admin/trade-tests' },
  ];
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Partner network</CardTitle>
      </CardHeader>
      <CardContent>
        {failed && <p className="mb-2 text-sm text-warning">Partner counts didn't load.</p>}
        <ul className="grid grid-cols-2 gap-2">
          {tiles.map((t) => (
            <li key={t.label}>
              <Link
                to={t.href}
                className="block min-h-11 rounded-md border bg-muted/30 p-3 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block text-xl font-bold tabular-nums">{formatCount(t.value)}</span>
                <span className="block text-xs text-muted-foreground">{t.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
