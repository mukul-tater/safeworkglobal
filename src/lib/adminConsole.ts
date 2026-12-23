import { supabase } from '@/integrations/supabase/client';
import type { AdminQueueKey, AdminScope } from '@/lib/adminQueues';

/**
 * Typed wrappers for the admin console RPCs added in
 * supabase/migrations/20261223120000_admin_portal_hardening.sql.
 * Narrow RPC typing until the generated database types include that migration.
 */
type RpcResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
const rpc = <T>(name: string, args?: Record<string, unknown>): RpcResult<T> =>
  (supabase as unknown as { rpc: (n: string, a?: Record<string, unknown>) => RpcResult<T> }).rpc(name, args);

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc<T>(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export type QueueSnapshot = { count: number; oldest_at: string | null; amount?: number } | null;

export type DashboardSummary = {
  generated_at: string;
  period: { from: string; to: string; previous_from: string };
  queues: Partial<Record<AdminQueueKey, QueueSnapshot>>;
  kpis: {
    fees_collected: { current: number; previous: number };
    worker_signups: { current: number; previous: number; assisted: number };
    deployed: { current: number; previous: number };
    jobs: { active: number; pending: number; draft: number };
    totals: { users: number; workers: number; employers: number; admins: number };
  } | null;
  series: { day: string; fees: number; signups: number; deployed: number }[];
  pipeline: { stage: string; count: number; stuck: number }[];
  partners: {
    emitra_active: number;
    emitra_pending: number;
    emitra_suspended: number;
    lsps_active: number;
    centres_active: number;
  } | null;
  health: {
    server_time: string;
    last_paid_payment_at?: string | null;
    aksh_failed?: number;
    aksh_pending?: number;
    aksh_last_sent_at?: string | null;
    last_admin_action_at?: string | null;
  } | null;
  /** Keys of blocks that failed to load. Their values are null, never 0. */
  errors: string[];
};

export function loadDashboardSummary(from: Date, to: Date): Promise<DashboardSummary> {
  return call<DashboardSummary>('admin_dashboard_summary', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
}

export type AdminSearchResult = {
  kind: 'worker' | 'partner' | 'job' | 'payment';
  id: string;
  title: string;
  subtitle: string | null;
};

export async function adminSearch(query: string, limit = 6): Promise<AdminSearchResult[]> {
  return (await call<AdminSearchResult[]>('admin_search', { p_query: query, p_limit: limit })) ?? [];
}

export async function loadMyAdminScopes(): Promise<AdminScope[]> {
  return ((await call<AdminScope[] | null>('admin_my_scopes')) ?? []) as AdminScope[];
}

export function hasAdminScope(scopes: readonly AdminScope[] | null | undefined, scope: AdminScope): boolean {
  if (!scopes) return false;
  return scopes.includes('super') || scopes.includes(scope);
}

export type AdminTeamMember = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  scopes: AdminScope[];
  granted_at: string | null;
  last_sign_in_at: string | null;
};

export async function loadAdminTeam(): Promise<AdminTeamMember[]> {
  return (await call<AdminTeamMember[]>('admin_list_team')) ?? [];
}

export function grantAdmin(email: string, scopes: AdminScope[]): Promise<string> {
  return call<string>('admin_grant_admin', { p_email: email, p_scopes: scopes });
}

export function setAdminScopes(userId: string, scopes: AdminScope[]): Promise<void> {
  return call<void>('admin_set_scopes', { p_user_id: userId, p_scopes: scopes });
}

export function revokeAdmin(userId: string, reason?: string): Promise<void> {
  return call<void>('admin_revoke_admin', { p_user_id: userId, p_reason: reason ?? null });
}

export type AuditLogEntry = {
  id: string;
  created_at: string;
  admin_id: string;
  admin_name: string;
  target_type: string;
  target_id: string;
  action: string;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  total_count: number;
};

export async function loadAuditLog(params: {
  limit?: number;
  offset?: number;
  targetType?: string | null;
  adminId?: string | null;
  targetId?: string | null;
}): Promise<AuditLogEntry[]> {
  return (
    (await call<AuditLogEntry[]>('admin_list_audit_log', {
      p_limit: params.limit ?? 50,
      p_offset: params.offset ?? 0,
      p_target_type: params.targetType ?? null,
      p_admin_id: params.adminId ?? null,
      p_target_id: params.targetId ?? null,
    })) ?? []
  );
}

/** Assign queue items (worker_verification ids) to an admin, or unassign with null. */
export function assignQueueItems(ids: string[], adminId: string | null): Promise<number> {
  return call<number>('admin_assign_queue_items', { p_ids: ids, p_admin_id: adminId });
}

export const ADMIN_SCOPE_LABELS: Record<AdminScope, { label: string; detail: string }> = {
  super: { label: 'Super admin', detail: 'Everything, including admin team, deleting users and fees' },
  operations: { label: 'Operations', detail: 'Worker journey, KYC, interviews, partners, trade tests' },
  finance: { label: 'Finance', detail: 'Payments, payouts, withdrawals, fees' },
  support: { label: 'Support', detail: 'Disputes, moderation, messages, contact inbox, privacy' },
  content: { label: 'Content', detail: 'Jobs, site content, quiz' },
};
