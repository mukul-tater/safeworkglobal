import type { AdminKycDocument } from '@/modules/worker-verification/services/verificationService';
import type { WorkerSkillWithMedia } from '@/lib/workerSkillMedia';

export type OpsTab = 'kyc' | 'interview' | 'offer' | 'payment' | 'trade_test' | 'medical' | 'bond' | 'pdot' | 'deployment';

export const TABS: { value: OpsTab; label: string }[] = [
  { value: 'kyc', label: 'KYC' },
  { value: 'interview', label: 'Interviews' },
  { value: 'offer', label: 'Offer letters' },
  { value: 'payment', label: 'Payments' },
  { value: 'trade_test', label: 'Trade test' },
  { value: 'medical', label: 'Medical' },
  { value: 'bond', label: 'Bond' },
  { value: 'pdot', label: 'PDOT' },
  { value: 'deployment', label: 'Deployment' },
];

export const isOpsTab = (value: string | null): value is OpsTab => TABS.some((t) => t.value === value);

/** Tabs that support the dashboard's `&filter=submitted` deep link. */
export const SUBMITTED_FILTER_TABS: readonly OpsTab[] = ['payment', 'bond', 'medical'];

export type QueueSource = 'all' | 'organic' | 'emitra';
export type QueueAssignee = 'anyone' | 'me' | 'unassigned';
export type QueueSort = 'oldest' | 'newest';

export type QueueFilters = {
  tab: OpsTab;
  submittedOnly: boolean;
  source: QueueSource;
  assignee: QueueAssignee;
  sort: QueueSort;
  overdueOnly: boolean;
  /** Target hours of the tab's queue, or null when the tab has no target. */
  targetHours: number | null;
  meId: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type QueueRow = Record<string, any> & {
  id: string;
  user_id: string;
  stage: string;
  updated_at: string;
  created_at?: string | null;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  source_type?: string | null;
  job_title?: string | null;
  /** When the item started waiting (KYC: kyc_submitted_at, else updated_at). */
  waiting_since?: string | null;
  assignee_id?: string | null;
  assigned_at?: string | null;
  medical_report_urls?: unknown;
  medical_blood_report_url?: string | null;
  medical_xray_report_url?: string | null;
  medical_xray_photo_url?: string | null;
  medical_result_url?: string | null;
  pan_number?: string | null;
  aadhaar_number?: string | null;
  aadhaar_last4?: string | null;
  passport_number?: string | null;
  passport_expiry?: string | null;
  kyc_submitted_at?: string | null;
  kycDocs?: AdminKycDocument[];
  skillProofs?: WorkerSkillWithMedia[];
};

export type Interviewer = { user_id: string; full_name: string | null; email: string | null; isAdmin?: boolean };

export type PendingInterview = {
  userId: string;
  name: string;
  whenIso: string;
  meetingUrl: string;
  interviewerUserId: string;
  rewind: boolean;
  stage: string;
};
