/**
 * Admin work queues: one definition shared by the dashboard "Needs action" table
 * and the Work queue tabs, so a count always matches what opens when you click it.
 *
 * The filters are mirrored in SQL by public.admin_dashboard_summary
 * (supabase/migrations/20261223120000_admin_portal_hardening.sql). Change both together.
 */

export type AdminQueueKey =
  | 'kyc'
  | 'interview'
  | 'payment'
  | 'medical'
  | 'bond'
  | 'trade_test'
  | 'partners'
  | 'emitra_workers'
  | 'withdrawals'
  | 'jobs'
  | 'disputes'
  | 'flags'
  | 'contacts';

export type AdminScope = 'super' | 'operations' | 'finance' | 'support' | 'content';

export type AdminQueueDefinition = {
  key: AdminQueueKey;
  title: string;
  detail: string;
  href: string;
  /** Target time to clear the oldest item, in hours. */
  targetHours: number;
  /** Team that normally owns the queue (shown as the default owner). */
  owner: string;
  scope: AdminScope;
};

export const ADMIN_QUEUES: AdminQueueDefinition[] = [
  { key: 'kyc', title: 'KYC to review', detail: 'Workers submitted ID and documents', href: '/admin/journey-ops?tab=kyc', targetHours: 48, owner: 'Operations', scope: 'operations' },
  { key: 'payment', title: 'Bank transfers to confirm', detail: 'Payment proofs waiting for approval', href: '/admin/journey-ops?tab=payment&filter=submitted', targetHours: 24, owner: 'Finance', scope: 'finance' },
  { key: 'bond', title: 'Bond & security packs', detail: 'Agreement packs submitted for review', href: '/admin/journey-ops?tab=bond&filter=submitted', targetHours: 48, owner: 'Operations', scope: 'operations' },
  { key: 'medical', title: 'Medical reports to approve', detail: 'Lab reports uploaded by workers', href: '/admin/journey-ops?tab=medical&filter=submitted', targetHours: 48, owner: 'Operations', scope: 'operations' },
  { key: 'interview', title: 'Interviews to schedule or score', detail: 'Workers waiting in the interview queue', href: '/admin/journey-ops?tab=interview', targetHours: 72, owner: 'Interview panel', scope: 'operations' },
  { key: 'trade_test', title: 'Trade tests to conduct', detail: 'Allocated assessments in the inbox', href: '/admin/trade-tests', targetHours: 72, owner: 'Operations', scope: 'operations' },
  { key: 'partners', title: 'eMitra centres not yet active', detail: 'Applications that are not active yet', href: '/admin/partners', targetHours: 72, owner: 'Operations', scope: 'operations' },
  { key: 'emitra_workers', title: 'eMitra workers to approve', detail: 'Partner-onboarded workers pending review', href: '/admin/emitra/worker-review', targetHours: 48, owner: 'Operations', scope: 'operations' },
  { key: 'withdrawals', title: 'Partner withdrawals', detail: 'Partner payouts waiting to be processed', href: '/admin/emitra/withdrawals', targetHours: 72, owner: 'Finance', scope: 'finance' },
  { key: 'jobs', title: 'Jobs to approve', detail: 'Listings waiting to go live', href: '/admin/jobs', targetHours: 48, owner: 'Content', scope: 'content' },
  { key: 'disputes', title: 'Open disputes', detail: 'Cases that still need a decision', href: '/admin/disputes', targetHours: 168, owner: 'Support', scope: 'support' },
  { key: 'flags', title: 'Flagged content', detail: 'Reports waiting for moderation', href: '/admin/content-moderation', targetHours: 72, owner: 'Support', scope: 'support' },
  { key: 'contacts', title: 'New contact messages', detail: 'Website form submissions', href: '/admin/contact-submissions', targetHours: 72, owner: 'Support', scope: 'support' },
];

export type QueueTargetState = 'overdue' | 'due_soon' | 'on_track' | 'empty' | 'unknown';

/** Overdue past the target; due soon in the last quarter of the target window. */
export function queueTargetState(
  oldestAt: string | null | undefined,
  targetHours: number,
  count: number | null | undefined,
  now: number = Date.now(),
): QueueTargetState {
  if (count == null) return 'unknown';
  if (count === 0) return 'empty';
  if (!oldestAt) return 'unknown';
  const waitedHours = (now - new Date(oldestAt).getTime()) / 3_600_000;
  if (!Number.isFinite(waitedHours)) return 'unknown';
  if (waitedHours >= targetHours) return 'overdue';
  if (waitedHours >= targetHours * 0.75) return 'due_soon';
  return 'on_track';
}

/** "3 d 4 h", "19 h", "25 min". */
export function formatWaited(fromIso: string | null | undefined, now: number = Date.now()): string {
  if (!fromIso) return '—';
  const ms = now - new Date(fromIso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} d ${rest} h` : `${days} d`;
}

export function formatTarget(hours: number): string {
  return hours % 24 === 0 && hours >= 48 ? `${hours / 24} d` : `${hours} h`;
}

/**
 * Work-queue tab filters. The dashboard counts in SQL use exactly these filters.
 * `stages` filters worker_verification.stage; the other fields add conditions.
 */
export const JOURNEY_QUEUE_FILTERS = {
  kyc: { kycStatus: 'submitted' },
  // Every worker in the interview stages, including rejected interviews (they stay
  // in awaiting_interview and need rescheduling or a new score), plus KYC-stage
  // workers who have already submitted KYC, so early scheduling still works.
  interview: {
    stages: ['interview', 'awaiting_interview'],
    orFilter: 'stage.in.(interview,awaiting_interview),and(stage.eq.kyc,kyc_status.in.(submitted,approved))',
  },
  offer: { stages: ['awaiting_offer'] },
  payment: { stages: ['awaiting_payment'] },
  trade_test: { stages: ['trade_test'] },
  medical: { stages: ['medical'] },
  bond: { stages: ['bond'] },
  pdot: { stages: ['pdot'] },
  deployment: { stages: ['deployment'] },
} as const;
