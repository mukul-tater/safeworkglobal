import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { loadAuditLog } from '@/lib/adminConsole';
import { formatAgo } from './format';

function humanize(value: string): string {
  const text = value.replace(/[_.-]+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : value;
}

export default function RecentAdminActivity({ now }: { now: number }) {
  const query = useQuery({
    queryKey: ['admin-dashboard', 'audit-log', 5],
    queryFn: () => loadAuditLog({ limit: 5 }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-3">
        <CardTitle className="text-lg">Recent admin activity</CardTitle>
        <Link to="/admin/audit-log" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
          View all
        </Link>
      </CardHeader>
      <CardContent>
        {query.isError ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-warning">Activity didn't load.</p>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Retry</Button>
          </div>
        ) : query.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : !query.data?.length ? (
          <p className="text-sm text-muted-foreground">No admin actions recorded yet.</p>
        ) : (
          <ul className="divide-y">
            {query.data.map((entry) => (
              <li key={entry.id} className="py-2 text-sm">
                <p className="truncate">
                  <span className="font-medium">{entry.admin_name || 'Admin'}</span>{' '}
                  <span className="text-muted-foreground">{humanize(entry.action)}</span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {humanize(entry.target_type)} · <time dateTime={entry.created_at}>{formatAgo(entry.created_at, now)}</time>
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
