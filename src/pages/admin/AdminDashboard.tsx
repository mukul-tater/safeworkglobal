import { useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import DashboardLayout from '@/components/layout/DashboardLayout';
import PortalBreadcrumb from '@/components/PortalBreadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AdminDashboardSkeleton } from '@/components/ui/page-skeleton';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { useAdminScopes } from '@/hooks/useAdminScopes';
import { loadDashboardSummary } from '@/lib/adminConsole';
import DashboardHeader from '@/components/admin/dashboard/DashboardHeader';
import ErrorBanner from '@/components/admin/dashboard/ErrorBanner';
import KpiTiles from '@/components/admin/dashboard/KpiTiles';
import NeedsActionTable from '@/components/admin/dashboard/NeedsActionTable';
import PartnerNetworkCard from '@/components/admin/dashboard/PartnerNetworkCard';
import PartnerRegistrationCard from '@/components/admin/dashboard/PartnerRegistrationCard';
import PipelineCard from '@/components/admin/dashboard/PipelineCard';
import RecentAdminActivity from '@/components/admin/dashboard/RecentAdminActivity';
import { RecentJobs, RecentSignups } from '@/components/admin/dashboard/RecentLists';
import SystemHealthCard from '@/components/admin/dashboard/SystemHealthCard';
import { useNow } from '@/components/admin/dashboard/useNow';
import {
  PERIOD_OPTIONS,
  buildNeedsActionRows,
  downloadCsv,
  formatAgo,
  needsActionCsv,
  parsePeriod,
  periodRange,
  type DashboardPeriod,
} from '@/components/admin/dashboard/format';

export default function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const period = parsePeriod(searchParams.get('period'));
  const previousLabel = PERIOD_OPTIONS.find((o) => o.value === period)?.previousLabel ?? 'previous period';
  const now = useNow();
  const { scopes, can } = useAdminScopes();

  const query = useQuery({
    queryKey: ['admin-dashboard-summary', period],
    queryFn: async () => {
      // Range is computed per fetch so auto-refresh always ends at "now".
      const { from, to } = periodRange(period);
      const started = performance.now();
      const summary = await loadDashboardSummary(from, to);
      return { summary, roundTripMs: Math.round(performance.now() - started) };
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000, // paused while the tab is hidden (refetchIntervalInBackground is off)
    refetchOnWindowFocus: true,
  });

  const summary = query.data?.summary;
  const errors = summary?.errors ?? [];
  const rows = useMemo(() => buildNeedsActionRows(summary, now), [summary, now]);

  const setPeriod = (next: DashboardPeriod) => {
    const params = new URLSearchParams(searchParams);
    params.set('period', next);
    setSearchParams(params, { replace: true });
  };

  const refresh = () => void query.refetch();

  const exportCsv = () => {
    const day = new Date().toISOString().slice(0, 10);
    downloadCsv(`needs-action-${day}.csv`, needsActionCsv(rows));
  };

  // Hide shortcuts the server would refuse; while scopes are unknown, show them.
  const allowed = (scope: Parameters<typeof can>[0]) => scopes == null || can(scope);
  const newItems = [
    ...(allowed('content') ? [{ label: 'Post a job', href: '/admin/post-job' }] : []),
    { label: 'Add ad lead', href: '/admin/marketing?add=lead' },
  ];

  const layout = (children: ReactNode) => (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      {children}
    </DashboardLayout>
  );

  if (query.isLoading && !summary) return layout(<AdminDashboardSkeleton />);

  const rpcFailed = query.isError;

  return layout(
    <>
      <PortalBreadcrumb />
      <DashboardHeader
        period={period}
        onPeriodChange={setPeriod}
        updatedAt={query.dataUpdatedAt || null}
        refreshing={query.isFetching}
        onRefresh={refresh}
        onExport={exportCsv}
        canExport={!!summary}
        newItems={newItems}
        now={now}
      />

      {rpcFailed && !summary ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center" role="alert">
            <p className="font-medium">The dashboard didn't load.</p>
            <p className="max-w-md text-sm text-muted-foreground">{(query.error as Error)?.message}</p>
            <Button className="h-11" onClick={refresh} disabled={query.isFetching}>
              {query.isFetching ? 'Retrying…' : 'Retry'}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {rpcFailed && (
            <ErrorBanner
              tone="destructive"
              message="Couldn't refresh the dashboard."
              detail={`Showing numbers from ${formatAgo(new Date(query.dataUpdatedAt).toISOString(), now)}.`}
              onRetry={refresh}
              retrying={query.isFetching}
            />
          )}
          {errors.length > 0 && (
            <ErrorBanner
              message={`${errors.length} ${errors.length === 1 ? "count didn't" : "counts didn't"} load. They show — instead of 0.`}
              detail={`Affected: ${errors.join(', ')}`}
              onRetry={refresh}
              retrying={query.isFetching}
            />
          )}

          <KpiTiles summary={summary} previousLabel={previousLabel} />
          {allowed('operations') && <div className="mt-6"><PartnerRegistrationCard period={period} /></div>}

          <div className="mt-6 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
              <NeedsActionTable rows={rows} hasErrors={errors.length > 0 || rpcFailed} loading={!summary} now={now} />
              <PipelineCard summary={summary} />
              <div className="grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2">
                <RecentSignups />
                <RecentJobs />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <SystemHealthCard
                summary={summary}
                roundTripMs={query.data?.roundTripMs ?? null}
                unreachable={rpcFailed}
                now={now}
              />
              <PartnerNetworkCard summary={summary} />
              <RecentAdminActivity now={now} />
            </div>
          </div>
        </>
      )}
    </>,
  );
}
