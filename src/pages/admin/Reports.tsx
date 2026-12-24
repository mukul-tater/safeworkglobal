import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useMemo, useState, type ElementType, type ReactNode } from 'react';
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  BarChart3, TrendingUp, Users, Briefcase, FileCheck,
  IndianRupee, Globe, Download, RefreshCw, ArrowUpRight, ArrowDownRight,
  Percent, Wallet, Activity, Plane, Receipt
} from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart
} from "recharts";
import { format } from 'date-fns';
import { formatFees, loadPlatformMetrics, monthLabel, percentChange } from "@/lib/adminAnalytics";
import { AdminAnalyticsError } from "@/components/admin/AdminAnalyticsError";

const COLORS = ['hsl(var(--primary))', 'hsl(var(--chart-2))', 'hsl(var(--chart-3))', 'hsl(var(--chart-4))', 'hsl(var(--chart-5))'];

const PERIOD_MONTHS: Record<string, number> = { '3months': 3, '6months': 6, '12months': 12 };

const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--background))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '8px'
};

function statusLabel(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ');
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function StatCard({ title, value, icon: Icon, trend, color }: {
  title: string;
  value: string | number;
  icon: ElementType;
  trend?: string;
  color: string;
}) {
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {trend && (
              <p className="text-xs text-success flex items-center gap-1 mt-1">
                <TrendingUp className="h-3 w-3" />
                {trend}
              </p>
            )}
          </div>
          <div className={`h-12 w-12 rounded-lg flex items-center justify-center ${color}`}>
            <Icon className="h-6 w-6" />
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

export default function Reports() {
  const [timePeriod, setTimePeriod] = useState('6months');
  const months = PERIOD_MONTHS[timePeriod] ?? 6;
  const query = useQuery({
    queryKey: ['admin-platform-metrics', months],
    queryFn: () => loadPlatformMetrics(months),
    placeholderData: (previous) => previous,
  });
  const data = query.data;

  const monthlyData = useMemo(() => (data?.series ?? []).map((row) => ({
    month: monthLabel(row.month, 'long'),
    shortMonth: monthLabel(row.month),
    jobs: row.jobs_posted,
    applications: row.applications,
    hires: row.hires,
    fees: Number(row.fees),
    feePayments: row.fee_payments,
  })), [data]);

  const applicationStatusData = useMemo(() => (data?.application_status ?? []).map((row, index) => ({
    name: statusLabel(row.status),
    value: row.count,
    fill: COLORS[index % COLORS.length],
  })), [data]);

  const countryData = useMemo(() => (data?.jobs_by_country ?? []).slice(0, 5), [data]);

  const layout = (children: ReactNode) => (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      {children}
    </DashboardLayout>
  );

  const periodSelect = (
    <Select value={timePeriod} onValueChange={setTimePeriod}>
      <SelectTrigger className="w-[140px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="3months">3 Months</SelectItem>
        <SelectItem value="6months">6 Months</SelectItem>
        <SelectItem value="12months">12 Months</SelectItem>
      </SelectContent>
    </Select>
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
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-3xl font-bold">Reports & Analytics</h1>
          {periodSelect}
        </div>
        <AdminAnalyticsError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      </>
    );
  }

  const { totals, fees } = data;
  const money = (amount: number) => formatFees(amount, fees.currencies);
  const feeGrowth = percentChange(fees.this_month, fees.previous_month);
  const conversionRate = totals.applications > 0 ? (totals.applications_hired / totals.applications) * 100 : null;
  const conversionText = conversionRate == null ? '—' : `${conversionRate.toFixed(1)}%`;
  const hasFees = monthlyData.some(m => m.fees > 0);
  const hasActivity = monthlyData.some(m => m.jobs > 0 || m.applications > 0 || m.hires > 0);

  const exportToCSV = () => {
    const rows: unknown[][] = [
      ['Metric', 'Value'],
      ['Generated at', data.generated_at],
      ['Total Jobs', totals.jobs],
      ['Active Jobs', totals.jobs_active],
      ['Total Applications', totals.applications],
      ['Hired / Approved Applications', totals.applications_hired],
      ['Workers Deployed', totals.deployed],
      ['Total Workers', totals.workers],
      ['Total Employers', totals.employers],
      ['Pending Background Checks', totals.pending_background_checks],
      ['Assessment Fees Collected (all time)', fees.total],
      ['Paid Assessments (all time)', fees.payments],
      ['Assessment Fee Currencies', fees.currencies.join(' ')],
      [],
      ['Month', 'Jobs Posted', 'Applications', 'Hires (by application month)', 'Assessment Fees', 'Paid Assessments'],
      ...data.series.map(row => [row.month, row.jobs_posted, row.applications, row.hires, row.fees, row.fee_payments]),
    ];
    const csvContent = rows.map(row => row.map(csvCell).join(',')).join('\r\n');

    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `platform-report-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return layout(
    <>
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold">Reports & Analytics</h1>
            <p className="text-muted-foreground">
              Platform performance insights and metrics · monthly figures in India time
            </p>
          </div>
          <div className="flex gap-3">
            {periodSelect}
            <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={`h-4 w-4 mr-2 ${query.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button onClick={exportToCSV}>
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
          </div>
        </div>

        {/* Key Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatCard
            title="Total Jobs"
            value={totals.jobs.toLocaleString()}
            icon={Briefcase}
            trend={`${totals.jobs_active.toLocaleString()} active`}
            color="bg-primary/10 text-primary"
          />
          <StatCard
            title="Applications"
            value={totals.applications.toLocaleString()}
            icon={FileCheck}
            trend={`${totals.applications_hired.toLocaleString()} hired`}
            color="bg-chart-2/10 text-chart-2"
          />
          <StatCard
            title="Workers"
            value={totals.workers.toLocaleString()}
            icon={Users}
            color="bg-chart-3/10 text-chart-3"
          />
          <StatCard
            title="Employers"
            value={totals.employers.toLocaleString()}
            icon={Globe}
            color="bg-chart-4/10 text-chart-4"
          />
        </div>

        <Tabs defaultValue="revenue" className="space-y-6">
          <TabsList>
            <TabsTrigger value="revenue">Assessment Fees & KPIs</TabsTrigger>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="jobs">Jobs Analytics</TabsTrigger>
            <TabsTrigger value="applications">Applications</TabsTrigger>
            <TabsTrigger value="geography">Geography</TabsTrigger>
          </TabsList>

          {/* Assessment fees & KPIs Tab */}
          <TabsContent value="revenue" className="space-y-6">
            {fees.currencies.length > 1 && (
              <p className="text-xs text-destructive">
                Assessment fees were paid in several currencies ({fees.currencies.join(', ')}); amounts are summed without conversion.
              </p>
            )}
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-2">
                    <IndianRupee className="h-5 w-5 text-primary" />
                    {feeGrowth == null ? null : feeGrowth >= 0 ? (
                      <Badge variant="outline" className="bg-green-500/10 text-green-600 border-green-500/30">
                        <ArrowUpRight className="h-3 w-3 mr-1" />
                        {feeGrowth.toFixed(1)}%
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-red-500/10 text-red-600 border-red-500/30">
                        <ArrowDownRight className="h-3 w-3 mr-1" />
                        {Math.abs(feeGrowth).toFixed(1)}%
                      </Badge>
                    )}
                  </div>
                  <p className="text-2xl font-bold">{money(fees.this_month)}</p>
                  <p className="text-xs text-muted-foreground mt-1">Assessment fees this month (vs last month)</p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-2">
                    <Wallet className="h-5 w-5 text-chart-2" />
                    <Badge variant="outline" className="bg-chart-2/10 text-chart-2 border-chart-2/30">
                      All time
                    </Badge>
                  </div>
                  <p className="text-2xl font-bold">{money(fees.total)}</p>
                  <p className="text-xs text-muted-foreground mt-1">Assessment fees collected</p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-2">
                    <Percent className="h-5 w-5 text-chart-3" />
                    <Badge variant="outline" className="bg-chart-3/10 text-chart-3 border-chart-3/30">
                      Conversion
                    </Badge>
                  </div>
                  <p className="text-2xl font-bold">{conversionText}</p>
                  <p className="text-xs text-muted-foreground mt-1">Application to Hire</p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-2">
                    <Plane className="h-5 w-5 text-chart-4" />
                    <Badge variant="outline" className="bg-chart-4/10 text-chart-4 border-chart-4/30">
                      Deployed
                    </Badge>
                  </div>
                  <p className="text-2xl font-bold">{totals.deployed.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground mt-1">Workers deployed</p>
                </CardContent>
              </Card>
            </div>

            {/* Fee Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Wallet className="h-5 w-5" />
                    Assessment Fees Trend
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {hasFees ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <AreaChart data={monthlyData}>
                        <defs>
                          <linearGradient id="colorFees" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3}/>
                            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="shortMonth" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip
                          formatter={(value: number) => [money(value), 'Assessment Fees']}
                          contentStyle={TOOLTIP_STYLE}
                        />
                        <Legend />
                        <Area
                          type="monotone"
                          dataKey="fees"
                          stroke="hsl(var(--primary))"
                          fillOpacity={1}
                          fill="url(#colorFees)"
                          name="Assessment Fees"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <ChartEmpty height={300}>No assessment fees paid in this period</ChartEmpty>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-5 w-5" />
                    Fees & Paid Assessments
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {hasFees ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <ComposedChart data={monthlyData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="shortMonth" tick={{ fontSize: 12 }} />
                        <YAxis yAxisId="left" tick={{ fontSize: 12 }} />
                        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12 }} allowDecimals={false} />
                        <Tooltip
                          formatter={(value: number, name: string) => [
                            name === 'Assessment Fees' ? money(value) : value.toLocaleString(),
                            name
                          ]}
                          contentStyle={TOOLTIP_STYLE}
                        />
                        <Legend />
                        <Bar yAxisId="left" dataKey="fees" fill="hsl(var(--primary))" name="Assessment Fees" radius={[4, 4, 0, 0]} />
                        <Line yAxisId="right" type="monotone" dataKey="feePayments" stroke="hsl(var(--chart-3))" name="Paid Assessments" strokeWidth={2} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  ) : (
                    <ChartEmpty height={300}>No assessment fees paid in this period</ChartEmpty>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="overview" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Monthly Trends */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5" />
                    Monthly Trends
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {hasActivity ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <LineChart data={monthlyData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Line type="monotone" dataKey="jobs" stroke="hsl(var(--primary))" name="Jobs Posted" strokeWidth={2} />
                        <Line type="monotone" dataKey="applications" stroke="hsl(var(--chart-2))" name="Applications" strokeWidth={2} />
                        <Line type="monotone" dataKey="hires" stroke="hsl(var(--chart-3))" name="Hires" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <ChartEmpty height={300}>No jobs or applications in this period</ChartEmpty>
                  )}
                </CardContent>
              </Card>

              {/* Application Status */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5" />
                    Application Status Distribution
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {applicationStatusData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie
                          data={applicationStatusData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={100}
                          paddingAngle={5}
                          dataKey="value"
                          label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        >
                          {applicationStatusData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.fill} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <ChartEmpty height={300}>No applications yet</ChartEmpty>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card>
                <CardContent className="p-6 text-center">
                  <Receipt className="h-8 w-8 mx-auto mb-2 text-success" />
                  <p className="text-2xl font-bold">{money(fees.total)}</p>
                  <p className="text-sm text-muted-foreground">
                    Assessment fees from {fees.payments.toLocaleString()} paid assessments
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-6 text-center">
                  <FileCheck className="h-8 w-8 mx-auto mb-2 text-warning" />
                  <p className="text-2xl font-bold">{totals.pending_background_checks.toLocaleString()}</p>
                  <p className="text-sm text-muted-foreground">Pending Background Checks</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-6 text-center">
                  <TrendingUp className="h-8 w-8 mx-auto mb-2 text-primary" />
                  <p className="text-2xl font-bold">{conversionText}</p>
                  <p className="text-sm text-muted-foreground">Conversion Rate</p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="jobs">
            <Card>
              <CardHeader>
                <CardTitle>Jobs Posted Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                {monthlyData.some(m => m.jobs > 0) ? (
                  <ResponsiveContainer width="100%" height={400}>
                    <BarChart data={monthlyData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="jobs" fill="hsl(var(--primary))" name="Jobs Posted" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ChartEmpty height={400}>No jobs posted in this period</ChartEmpty>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="applications">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Applications vs Hires</CardTitle>
                  <p className="text-xs text-muted-foreground">Hires are counted in the month the application was made.</p>
                </CardHeader>
                <CardContent>
                  {monthlyData.some(m => m.applications > 0) ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={monthlyData}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="applications" fill="hsl(var(--chart-2))" name="Applications" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="hires" fill="hsl(var(--chart-3))" name="Hires" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <ChartEmpty height={300}>No applications in this period</ChartEmpty>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Status Breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                  {applicationStatusData.length > 0 ? (
                    <div className="space-y-4">
                      {applicationStatusData.map((status) => (
                        <div key={status.name} className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: status.fill }}
                            />
                            <span>{status.name}</span>
                          </div>
                          <Badge variant="secondary">{status.value.toLocaleString()}</Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <ChartEmpty height={120}>No applications yet</ChartEmpty>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="geography">
            <Card>
              <CardHeader>
                <CardTitle>Jobs by Country</CardTitle>
              </CardHeader>
              <CardContent>
                {countryData.length > 0 ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={countryData} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis type="number" tick={{ fontSize: 12 }} allowDecimals={false} />
                        <YAxis type="category" dataKey="country" tick={{ fontSize: 12 }} width={100} />
                        <Tooltip />
                        <Bar dataKey="jobs" name="Jobs" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>

                    <div className="space-y-4">
                      <h4 className="font-semibold">Top Hiring Countries</h4>
                      {countryData.map((country, index) => (
                        <div key={country.country} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                          <div className="flex items-center gap-3">
                            <Badge variant="outline" className="w-8 h-8 rounded-full flex items-center justify-center">
                              {index + 1}
                            </Badge>
                            <span className="font-medium">{country.country}</span>
                          </div>
                          <span className="text-muted-foreground">{country.jobs.toLocaleString()} jobs</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <ChartEmpty height={200}>No jobs with a country yet</ChartEmpty>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
    </>
  );
}
