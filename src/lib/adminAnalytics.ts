import { supabase } from '@/integrations/supabase/client';

/**
 * Typed wrappers for the admin analytics RPCs added in
 * supabase/migrations/20261223121000_admin_analytics_metrics.sql.
 * All aggregation happens in the database, so results are not truncated by
 * the PostgREST row cap. Narrow RPC typing until the generated database types
 * include that migration.
 */
type RpcResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
const rpc = <T>(name: string, args?: Record<string, unknown>): RpcResult<T> =>
  (supabase as unknown as { rpc: (n: string, a?: Record<string, unknown>) => RpcResult<T> }).rpc(name, args);

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc<T>(name, args);
  if (error) throw new Error(error.message);
  if (data == null) throw new Error(`${name} returned no data`);
  return data;
}

export type PlatformMonth = {
  /** YYYY-MM in India time. */
  month: string;
  /** Sum of paid assessment fees (stored charged amount) by paid_at. */
  fees: number;
  fee_payments: number;
  worker_signups: number;
  employer_signups: number;
  jobs_posted: number;
  /** Applications by applied_at. */
  applications: number;
  /** Applications made this month whose current status is HIRED or APPROVED. */
  hires: number;
  /** Workers whose deployment was recorded this month. */
  deployed: number;
};

export type PlatformMetrics = {
  generated_at: string;
  months: number;
  timezone: string;
  totals: {
    workers: number;
    employers: number;
    jobs: number;
    jobs_active: number;
    countries: number;
    applications: number;
    applications_hired: number;
    deployed: number;
    pending_background_checks: number;
  };
  fees: {
    total: number;
    payments: number;
    last_30_days: number;
    previous_30_days: number;
    this_month: number;
    previous_month: number;
    currencies: string[];
  };
  signups: { last_30_days: number; previous_30_days: number };
  series: PlatformMonth[];
  application_status: { status: string; count: number }[];
  funnel: { applied: number; interviewed: number; offered: number; hired: number };
  geography: { country: string; jobs: number; workers: number }[];
  jobs_by_country: { country: string; jobs: number }[];
};

/** Months is clamped to 1..36 server-side. */
export function loadPlatformMetrics(months: number): Promise<PlatformMetrics> {
  return call<PlatformMetrics>('admin_platform_metrics', { p_months: months });
}

export type EmitraMetrics = {
  generated_at: string;
  partners: { total: number; pending: number; approved: number; suspended: number; rejected: number };
  workers: { total: number; pending: number; approved: number; rejected: number };
  rewards: { generated: number; outstanding: number };
  withdrawals: { paid: number; pending: number };
};

export function loadEmitraMetrics(): Promise<EmitraMetrics> {
  return call<EmitraMetrics>('admin_emitra_metrics');
}

/** Percentage change, or null when there is no base to compare against. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

/** Format an assessment-fee amount; falls back to a currency-less number when currencies are mixed. */
export function formatFees(amount: number, currencies: readonly string[]): string {
  const currency = currencies.length === 1 ? currencies[0] : currencies.length === 0 ? 'INR' : null;
  if (!currency) return Number(amount).toLocaleString('en-IN');
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toLocaleString('en-IN')}`;
  }
}

/** "2026-03" -> "Mar 26" */
export function monthLabel(month: string, withYear: 'short' | 'long' = 'short'): string {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, 1));
  return date.toLocaleString('en-US', {
    month: 'short',
    year: withYear === 'short' ? '2-digit' : 'numeric',
    timeZone: 'UTC',
  });
}
