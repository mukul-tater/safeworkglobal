import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useMemo, type ElementType, type ReactNode } from 'react';
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  TrendingUp, TrendingDown, Users, Briefcase, IndianRupee,
  Globe, ArrowUpRight, Download, RefreshCw, Target, Zap,
  MapPin, Building2, UserCheck, Plane
} from "lucide-react";
import {
  BarChart, Bar, Line, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ComposedChart
} from "recharts";
import { format } from 'date-fns';
import { formatFees, loadPlatformMetrics, monthLabel, percentChange } from "@/lib/adminAnalytics";
import { AdminAnalyticsError } from "@/components/admin/AdminAnalyticsError";

const CHART_COLORS = {
  primary: 'hsl(230, 85%, 55%)',
  secondary: 'hsl(16, 90%, 58%)',
  success: 'hsl(158, 72%, 42%)',
  info: 'hsl(192, 95%, 48%)',
  warning: 'hsl(42, 95%, 52%)',
  purple: 'hsl(260, 80%, 60%)',
};

const GEO_COLORS = [
  CHART_COLORS.primary,
  CHART_COLORS.secondary,
  CHART_COLORS.success,
  CHART_COLORS.info,
  CHART_COLORS.warning,
  CHART_COLORS.purple,
];

const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--card))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '8px'
};

const MONTHS = 12;

function trendText(change: number | null, suffix: string): string | undefined {
  if (change == null) return undefined;
  return `${change >= 0 ? '+' : ''}${change.toFixed(1)}% ${suffix}`;
}

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendUp,
  color = "primary",
  large = false
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: ElementType;
  trend?: string;
  trendUp?: boolean;
  color?: string;
  large?: boolean;
}) {
  return (
    <Card className={`relative overflow-hidden ${large ? 'row-span-2' : ''}`}>
      <div className="absolute top-0 right-0 w-32 h-32 -mr-8 -mt-8 rounded-full opacity-10"
        style={{ background: `hsl(var(--${color}))` }} />
      <CardContent className={`${large ? 'p-8' : 'p-6'}`}>
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className={`font-bold tracking-tight ${large ? 'text-4xl' : 'text-2xl'}`}>{value}</p>
            {subtitle && (
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            )}
            {trend && (
              <div className={`flex items-center gap-1 text-sm font-medium ${
                trendUp ? 'text-success' : trendUp === false ? 'text-destructive' : 'text-muted-foreground'
              }`}>
                {trendUp ? <TrendingUp className="h-4 w-4" /> : trendUp === false ? <TrendingDown className="h-4 w-4" /> : null}
                {trend}
              </div>
            )}
          </div>
          <div className={`h-12 w-12 rounded-xl flex items-center justify-center`}
            style={{ background: `hsl(var(--${color}) / 0.15)` }}>
            <Icon className="h-6 w-6" style={{ color: `hsl(var(--${color}))` }} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ChartEmpty({ height, children }: { height: number; children: string }) {
  return (
    <div className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>
      {children}
    </div>
  );
}

export default function InvestorDashboard() {
  const query = useQuery({
    queryKey: ['admin-platform-metrics', MONTHS],
    queryFn: () => loadPlatformMetrics(MONTHS),
  });
  const data = query.data;

  const monthlyData = useMemo(() => (data?.series ?? []).map((row) => ({
    month: monthLabel(row.month),
    fees: Number(row.fees),
    users: row.worker_signups + row.employer_signups,
    jobs: row.jobs_posted,
    deployed: row.deployed,
  })), [data]);

  const funnelData = useMemo(() => data ? [
    { stage: 'Applications', value: data.funnel.applied, fill: CHART_COLORS.primary },
    { stage: 'Interviewed', value: data.funnel.interviewed, fill: CHART_COLORS.secondary },
    { stage: 'Offered', value: data.funnel.offered, fill: CHART_COLORS.warning },
    { stage: 'Hired', value: data.funnel.hired, fill: CHART_COLORS.success },
  ] : [], [data]);

  const layout = (children: ReactNode) => (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      {children}
    </DashboardLayout>
  );

  if (query.isPending) {
    return layout(
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (query.isError || !data) {
    return layout(
      <>
        <h1 className="text-4xl font-bold tracking-tight">Investor Dashboard</h1>
        <AdminAnalyticsError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      </>
    );
  }

  const { totals, fees, signups, geography } = data;
  const money = (amount: number) => formatFees(amount, fees.currencies);
  const feeChange = percentChange(fees.last_30_days, fees.previous_30_days);
  const userChange = percentChange(signups.last_30_days, signups.previous_30_days);
  const totalUsers = totals.workers + totals.employers;
  const conversionRate = data.funnel.applied > 0 ? (data.funnel.hired / data.funnel.applied) * 100 : null;
  const maxGeo = Math.max(0, ...geography.map(g => g.jobs + g.workers));
  const hasMonthlyActivity = monthlyData.some(m => m.fees > 0 || m.users > 0 || m.jobs > 0 || m.deployed > 0);

  const exportReport = () => {
    const reportData = {
      generatedAt: data.generated_at,
      timezone: data.timezone,
      totals,
      assessmentFees: fees,
      newUsers: signups,
      funnel: data.funnel,
      monthlyTrends: data.series,
      geography,
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `investor-report-${format(new Date(), 'yyyy-MM-dd')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return layout(
    <>
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <Badge variant="outline" className="text-xs font-medium px-3 py-1">
                <span className="h-2 w-2 rounded-full bg-success mr-2 animate-pulse" />
                Updated {format(new Date(data.generated_at), 'd MMM yyyy, HH:mm')}
              </Badge>
            </div>
            <h1 className="text-4xl font-bold tracking-tight">Investor Dashboard</h1>
            <p className="text-muted-foreground mt-1">Key business metrics and growth indicators</p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={`h-4 w-4 mr-2 ${query.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button onClick={exportReport}>
              <Download className="h-4 w-4 mr-2" />
              Export Report
            </Button>
          </div>
        </div>

        {/* Key Metrics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <MetricCard
            title="Assessment Fees Collected"
            value={money(fees.total)}
            subtitle={`All time, ${fees.payments.toLocaleString()} paid assessments`}
            icon={IndianRupee}
            trend={trendText(feeChange, 'vs previous 30 days')}
            trendUp={feeChange == null ? undefined : feeChange > 0}
            color="success"
            large
          />
          <MetricCard
            title="Assessment Fees (30 days)"
            value={money(fees.last_30_days)}
            subtitle={`Previous 30 days: ${money(fees.previous_30_days)}`}
            icon={TrendingUp}
            color="primary"
          />
          <MetricCard
            title="Total Users"
            value={totalUsers.toLocaleString()}
            subtitle={`${totals.workers.toLocaleString()} workers, ${totals.employers.toLocaleString()} employers; ${signups.last_30_days.toLocaleString()} new in 30 days`}
            icon={Users}
            trend={trendText(userChange, 'vs previous 30 days')}
            trendUp={userChange == null ? undefined : userChange > 0}
            color="info"
          />
          <MetricCard
            title="Active Jobs"
            value={totals.jobs_active.toLocaleString()}
            subtitle={`of ${totals.jobs.toLocaleString()} jobs in total`}
            icon={Target}
            color="secondary"
          />
          <MetricCard
            title="Job Countries"
            value={totals.countries}
            subtitle="Distinct countries with jobs"
            icon={Globe}
            color="warning"
          />
        </div>

        {fees.currencies.length > 1 && (
          <p className="text-xs text-destructive mb-4">
            Assessment fees were paid in several currencies ({fees.currencies.join(', ')}); amounts are summed without conversion.
          </p>
        )}

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* Fees & user growth */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <IndianRupee className="h-5 w-5 text-success" />
                Assessment Fees & User Growth
              </CardTitle>
              <CardDescription>Last {data.months} months (India time)</CardDescription>
            </CardHeader>
            <CardContent>
              {hasMonthlyActivity ? (
                <ResponsiveContainer width="100%" height={300}>
                  <ComposedChart data={monthlyData}>
                    <defs>
                      <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS.success} stopOpacity={0.3}/>
                        <stop offset="95%" stopColor={CHART_COLORS.success} stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value: number, name: string) => [name === 'Assessment Fees' ? money(value) : value.toLocaleString(), name]}
                    />
                    <Legend />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="fees"
                      stroke={CHART_COLORS.success}
                      fill="url(#revenueGradient)"
                      name="Assessment Fees"
                      strokeWidth={2}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="users"
                      stroke={CHART_COLORS.info}
                      name="New Users"
                      strokeWidth={2}
                      dot={{ fill: CHART_COLORS.info, r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <ChartEmpty height={300}>No fees or sign-ups in this period</ChartEmpty>
              )}
            </CardContent>
          </Card>

          {/* Conversion Funnel */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-warning" />
                Hiring Funnel
              </CardTitle>
              <CardDescription>Applications by the furthest stage their current status shows</CardDescription>
            </CardHeader>
            <CardContent>
              {data.funnel.applied > 0 ? (
                <>
                  <div className="space-y-4">
                    {funnelData.map((item, index) => {
                      const maxValue = funnelData[0]?.value || 1;
                      const percentage = (item.value / maxValue) * 100;
                      const conversionFromPrev = index > 0 && funnelData[index - 1].value > 0
                        ? ((item.value / funnelData[index - 1].value) * 100).toFixed(0)
                        : null;

                      return (
                        <div key={item.stage} className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium">{item.stage}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground">{item.value.toLocaleString()}</span>
                              {conversionFromPrev && (
                                <Badge variant="secondary" className="text-xs">
                                  {conversionFromPrev}%
                                </Badge>
                              )}
                            </div>
                          </div>
                          <div className="h-3 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${percentage}%`,
                                backgroundColor: item.fill
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 pt-4 border-t">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Application to hire</span>
                      <span className="text-lg font-bold text-success">
                        {conversionRate == null ? '—' : `${conversionRate.toFixed(1)}%`}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <ChartEmpty height={200}>No applications yet</ChartEmpty>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Job & deployment trends */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Briefcase className="h-5 w-5 text-primary" />
                Job Postings & Deployments
              </CardTitle>
              <CardDescription>Jobs posted and workers deployed per month</CardDescription>
            </CardHeader>
            <CardContent>
              {monthlyData.some(m => m.jobs > 0 || m.deployed > 0) ? (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend />
                    <Bar
                      dataKey="jobs"
                      fill={CHART_COLORS.primary}
                      name="Jobs Posted"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="deployed"
                      fill={CHART_COLORS.success}
                      name="Workers Deployed"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ChartEmpty height={280}>No jobs posted or deployments in this period</ChartEmpty>
              )}
            </CardContent>
          </Card>

          {/* Geographic distribution */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-secondary" />
                Geographic Distribution
              </CardTitle>
              <CardDescription>Jobs by job country, workers by profile country (top 8)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {geography.length > 0 ? (
                  geography.map((item, index) => {
                    const percentage = maxGeo > 0 ? ((item.jobs + item.workers) / maxGeo) * 100 : 0;
                    return (
                      <div key={item.country} className="flex items-center gap-4">
                        <div className="w-24 text-sm font-medium truncate">{item.country}</div>
                        <div className="flex-1">
                          <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${percentage}%`,
                                backgroundColor: GEO_COLORS[index % GEO_COLORS.length]
                              }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Building2 className="h-3.5 w-3.5" aria-label="Jobs" />
                          <span>{item.jobs}</span>
                          <UserCheck className="h-3.5 w-3.5 ml-2" aria-label="Workers" />
                          <span>{item.workers}</span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    No geographic data available
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Bottom Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-primary/20 flex items-center justify-center">
                  <Briefcase className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Total Jobs</p>
                  <p className="text-2xl font-bold">{totals.jobs.toLocaleString()}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-success/10 to-success/5 border-success/20">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-success/20 flex items-center justify-center">
                  <UserCheck className="h-6 w-6 text-success" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Hired Applications</p>
                  <p className="text-2xl font-bold">{totals.applications_hired.toLocaleString()}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-info/10 to-info/5 border-info/20">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-info/20 flex items-center justify-center">
                  <Plane className="h-6 w-6 text-info" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Workers Deployed</p>
                  <p className="text-2xl font-bold">{totals.deployed.toLocaleString()}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-warning/10 to-warning/5 border-warning/20">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-warning/20 flex items-center justify-center">
                  <ArrowUpRight className="h-6 w-6 text-warning" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Applications</p>
                  <p className="text-2xl font-bold">{totals.applications.toLocaleString()}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
    </>
  );
}
