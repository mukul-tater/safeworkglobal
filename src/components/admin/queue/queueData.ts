import { supabase } from '@/integrations/supabase/client';
import { JOURNEY_QUEUE_FILTERS } from '@/lib/adminQueues';
import { displayableEmail } from '@/lib/workerAuthEmail';
import { escapeIlike, type PagedFetchArgs, type PagedFetchResult } from '@/hooks/useAdminPagedList';
import { loadWorkersSkillsWithMedia } from '@/lib/workerSkillMedia';
import {
  getServiceChargesForJobs,
  loadAdminKycPacks,
} from '@/modules/worker-verification/services/verificationService';
import type { QueueFilters, QueueRow } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
const sb = supabase as any;

/** Upper bound for queues that are sorted / filtered in the browser (KYC order, source filter). */
export const CANDIDATE_CAP = 2000;
const ID_CHUNK = 150;
const SEARCH_LIMIT = 200;

/** worker_verification → admin_queue_assignments is one-to-one (PK = FK), so it can be embedded. */
function assignmentEmbed(filters: QueueFilters) {
  if (filters.assignee === 'me') return 'admin_queue_assignments!inner(admin_id, assigned_at)';
  return 'admin_queue_assignments(admin_id, assigned_at)';
}

function chunk<T>(list: T[], size = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function idsFrom(query: PromiseLike<{ data: any[] | null; error: { message: string } | null }>, key: string) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return Array.from(new Set((data || []).map((r) => r[key] as string).filter(Boolean)));
}

/**
 * User ids that the search / submitted filters restrict to. `null` = no restriction.
 * Search costs one profiles query; each submitted filter one query.
 */
async function restrictUserIds(filters: QueueFilters, search: string): Promise<string[] | null> {
  let ids: string[] | null = null;
  const intersect = (next: string[]) => {
    ids = ids == null ? next : ids.filter((id) => next.includes(id));
  };

  if (search) {
    const term = escapeIlike(search);
    const digits = search.replace(/\D/g, '');
    const clauses = [`full_name.ilike.%${term}%`, `phone.ilike.%${term}%`];
    if (digits.length >= 4 && digits !== search) clauses.push(`phone.ilike.%${digits}%`);
    intersect(
      await idsFrom(sb.from('profiles').select('id').or(clauses.join(',')).limit(SEARCH_LIMIT), 'id'),
    );
  }

  if (filters.submittedOnly && filters.tab === 'payment') {
    intersect(
      await idsFrom(
        sb
          .from('worker_assessment_payments')
          .select('user_id')
          .eq('provider', 'bank_transfer')
          .eq('status', 'submitted')
          .limit(CANDIDATE_CAP),
        'user_id',
      ),
    );
  }
  if (filters.submittedOnly && filters.tab === 'bond') {
    intersect(
      await idsFrom(
        sb.from('worker_bond_security').select('user_id').eq('status', 'submitted').limit(CANDIDATE_CAP),
        'user_id',
      ),
    );
  }
  return ids;
}

/** Applies the canonical tab filter (JOURNEY_QUEUE_FILTERS) and the page's server-side filters. */
function applyFilters(query: any, filters: QueueFilters, userIds: string[] | null, serverOverdue: boolean) {
  let q = query;
  const def = JOURNEY_QUEUE_FILTERS[filters.tab] as {
    kycStatus?: string;
    stages?: readonly string[];
    orFilter?: string;
  };
  if (def.kycStatus) q = q.eq('kyc_status', def.kycStatus);
  // The dashboard counts every submitted bank transfer / bond pack regardless of stage,
  // so the "Waiting for review only" deep link must not drop items on another stage.
  const stageFree = filters.submittedOnly && (filters.tab === 'payment' || filters.tab === 'bond');
  if (def.orFilter) {
    q = q.or(def.orFilter);
  } else if (def.stages && !stageFree) {
    q = def.stages.length === 1 ? q.eq('stage', def.stages[0]) : q.in('stage', [...def.stages]);
  }
  if (filters.submittedOnly && filters.tab === 'medical') q = q.eq('medical_status', 'scheduled');
  if (userIds) q = q.in('user_id', userIds);
  if (filters.assignee === 'me' && filters.meId) q = q.eq('admin_queue_assignments.admin_id', filters.meId);
  if (filters.assignee === 'unassigned') q = q.is('admin_queue_assignments', null);
  if (serverOverdue && filters.overdueOnly && filters.targetHours != null) {
    q = q.lte('updated_at', new Date(Date.now() - filters.targetHours * 3_600_000).toISOString());
  }
  return q;
}

type WorkerProfileBits = { user_id: string; source_type: string | null; kyc_submitted_at: string | null };

async function loadWorkerProfileBits(userIds: string[]): Promise<Map<string, WorkerProfileBits>> {
  const map = new Map<string, WorkerProfileBits>();
  const parts = await Promise.all(
    chunk(userIds).map(async (ids) => {
      const { data, error } = await sb
        .from('worker_profiles')
        .select('user_id, source_type, kyc_submitted_at')
        .in('user_id', ids);
      if (error) throw new Error(error.message);
      return (data || []) as WorkerProfileBits[];
    }),
  );
  parts.flat().forEach((p) => map.set(p.user_id, p));
  return map;
}

function matchesSource(source: QueueFilters['source'], sourceType?: string | null) {
  if (source === 'all') return true;
  if (source === 'organic') return sourceType === 'organic';
  return sourceType === 'emitra' || sourceType === 'partner';
}

export type QueuePage = PagedFetchResult<QueueRow> & { capped: boolean };

/**
 * One page of the work queue, oldest-waiting first by default, with an exact total.
 * Paging is server-side (`range`) unless the order or a filter needs worker_profiles
 * (KYC wait time, source): then the ids are resolved first and only the page is loaded.
 */
export async function fetchQueuePage(filters: QueueFilters, { from, to, search }: PagedFetchArgs): Promise<QueuePage> {
  const userIds = await restrictUserIds(filters, search);
  if (userIds && userIds.length === 0) return { rows: [], total: 0, capped: false };

  const ascending = filters.sort === 'oldest';
  const select = `*, ${assignmentEmbed(filters)}`;
  const needsProfiles = filters.tab === 'kyc' || filters.source !== 'all';

  let rows: QueueRow[];
  let total: number;
  let capped = false;

  if (!needsProfiles) {
    const { data, error, count } = await applyFilters(
      sb.from('worker_verification').select(select, { count: 'exact' }),
      filters,
      userIds,
      true,
    )
      .order('updated_at', { ascending })
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw new Error(error.message);
    rows = (data || []) as QueueRow[];
    total = count ?? rows.length;
  } else {
    const { data, error } = await applyFilters(
      sb.from('worker_verification').select(`id, user_id, updated_at, ${assignmentEmbed(filters)}`),
      filters,
      userIds,
      false,
    )
      .order('updated_at', { ascending })
      .limit(CANDIDATE_CAP);
    if (error) throw new Error(error.message);
    const candidates = (data || []) as { id: string; user_id: string; updated_at: string }[];
    capped = candidates.length >= CANDIDATE_CAP;
    const bits = await loadWorkerProfileBits(candidates.map((c) => c.user_id));
    const now = Date.now();
    const cutoff = filters.targetHours != null ? now - filters.targetHours * 3_600_000 : null;
    const ordered = candidates
      .filter((c) => matchesSource(filters.source, bits.get(c.user_id)?.source_type))
      .map((c) => ({
        id: c.id,
        since:
          (filters.tab === 'kyc' ? bits.get(c.user_id)?.kyc_submitted_at : null) || c.updated_at,
      }))
      .filter((c) => !filters.overdueOnly || cutoff == null || new Date(c.since).getTime() <= cutoff)
      .sort((a, b) => {
        const diff = new Date(a.since).getTime() - new Date(b.since).getTime();
        return (ascending ? diff : -diff) || a.id.localeCompare(b.id);
      });
    total = ordered.length;
    const pageIds = ordered.slice(from, to + 1).map((c) => c.id);
    if (!pageIds.length) {
      rows = [];
    } else {
      const { data: full, error: fullError } = await sb
        .from('worker_verification')
        .select(`*, ${assignmentEmbed({ ...filters, assignee: 'anyone' })}`)
        .in('id', pageIds);
      if (fullError) throw new Error(fullError.message);
      const byId = new Map(((full || []) as QueueRow[]).map((r) => [r.id, r]));
      rows = pageIds.map((id) => byId.get(id)).filter((r): r is QueueRow => Boolean(r));
    }
  }

  await enrichRows(filters, rows);
  return { rows, total, capped };
}

/** Joins names, source, job title and the per-tab review data onto the page's rows. */
async function enrichRows(filters: QueueFilters, list: QueueRow[]) {
  if (!list.length) return;
  const ids = list.map((r) => r.user_id);
  const jobIds = Array.from(
    new Set(list.map((r) => r.journey_job_id as string | null).filter((id): id is string => Boolean(id))),
  );

  list.forEach((r) => {
    const embed = r.admin_queue_assignments as
      | { admin_id: string; assigned_at: string }
      | { admin_id: string; assigned_at: string }[]
      | null
      | undefined;
    const assignment = Array.isArray(embed) ? embed[0] : embed;
    r.assignee_id = assignment?.admin_id ?? null;
    r.assigned_at = assignment?.assigned_at ?? null;
  });

  const [profilesRes, bits, jobsRes] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, email').in('id', ids),
    loadWorkerProfileBits(ids),
    jobIds.length ? sb.from('jobs').select('id, title').in('id', jobIds) : Promise.resolve({ data: [] }),
  ]);
  const profiles = new Map((profilesRes.data || []).map((p) => [p.id, p]));
  const jobs = new Map(((jobsRes.data || []) as { id: string; title: string | null }[]).map((j) => [j.id, j.title]));
  list.forEach((r) => {
    const p = profiles.get(r.user_id);
    r.full_name = p?.full_name;
    r.phone = p?.phone;
    r.email = displayableEmail(p?.email) || null;
    const b = bits.get(r.user_id);
    r.source_type = b?.source_type ?? null;
    r.kyc_submitted_at = b?.kyc_submitted_at ?? null;
    r.job_title = r.journey_job_id ? jobs.get(r.journey_job_id) ?? null : null;
    r.waiting_since = (filters.tab === 'kyc' ? r.kyc_submitted_at : null) || r.updated_at;
  });

  if (filters.tab === 'payment' && jobIds.length) {
    const fees = await getServiceChargesForJobs(jobIds);
    const { data: applications } = await supabase
      .from('job_applications')
      .select('worker_id, job_id, applied_service_charge')
      .in('worker_id', ids)
      .in('job_id', jobIds);
    const appliedFees = new Map(
      (applications || []).map((application) => [
        `${application.worker_id}:${application.job_id}`,
        application.applied_service_charge,
      ]),
    );
    list.forEach((r) => {
      const appliedFee = r.journey_job_id ? appliedFees.get(`${r.user_id}:${r.journey_job_id}`) : null;
      r.service_charge = appliedFee ?? (r.journey_job_id ? fees.get(r.journey_job_id) ?? 0 : 0);
    });
  }
  if (filters.tab === 'kyc') {
    const packs = await loadAdminKycPacks(ids);
    list.forEach((r) => {
      const pack = packs.get(r.user_id);
      if (!pack) return;
      r.pan_number = pack.pan_number;
      r.aadhaar_number = pack.aadhaar_number;
      r.aadhaar_last4 = pack.aadhaar_last4;
      r.passport_number = pack.passport_number;
      r.passport_expiry = pack.passport_expiry;
      r.kyc_submitted_at = r.kyc_submitted_at || pack.kyc_submitted_at;
      r.kycDocs = pack.docs;
    });
  }
  if (filters.tab === 'interview') {
    try {
      const proofs = await loadWorkersSkillsWithMedia(ids);
      list.forEach((r) => {
        r.skillProofs = proofs.get(r.user_id) ?? [];
      });
    } catch {
      list.forEach((r) => {
        r.skillProofs = [];
      });
    }
  }
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Downloads the selected rows. Expected-pay fields are deliberately not exported. */
export function exportQueueCsv(rows: QueueRow[], assigneeName: (id: string | null | undefined) => string, tab: string) {
  const header = ['Worker name', 'Phone', 'Worker id', 'Source', 'Job', 'Stage', 'Waiting since', 'Assignee'];
  const lines = rows.map((r) =>
    [
      r.full_name || '',
      r.phone || '',
      r.user_id,
      r.source_type || '',
      r.job_title || '',
      r.stage,
      r.waiting_since || '',
      r.assignee_id ? assigneeName(r.assignee_id) : '',
    ]
      .map(csvCell)
      .join(','),
  );
  const blob = new Blob([[header.map(csvCell).join(','), ...lines].join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `work-queue-${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
