/**
 * SafeWork → 1StopAksh transaction/status push (txnData).
 *
 * Every POST carries a unique `txn_key` (also sent as the `X-Idempotency-Key` header).
 * A retry of the same delivery reuses the same key, so 1StopAksh can drop duplicates.
 * Each message is a full snapshot of the worker (kiosk, worker, payment, status, time),
 * so a lost message is corrected by the next one.
 *
 * Kept free of Deno/Supabase imports so it can be unit-tested with node:test.
 */

export const AKSH_TXN_DEFAULT_URL = 'https://1stopaksh.in/api/safeGlobal/txnData'

export type AkshTxnEvent =
  | 'service_charge.paid'
  | 'worker.stage_changed'
  | 'worker.deployed'
  | 'worker.undeployed'

type Row = Record<string, unknown> | null | undefined

export type AkshTxnSource = {
  txnKey: string
  event: AkshTxnEvent
  eventAt: string
  sub: string
  now: Date
  partner: Row          // partner_profiles
  operatorRef: string | null // lsp_external_identities.subject
  profile: Row          // profiles (worker)
  workerProfile: Row    // worker_profiles
  verification: Row     // worker_verification
  payment: Row          // latest paid worker_assessment_payments row
  job: Row              // jobs (journey job)
  formalities: Row      // job_formalities for the journey job application
}

const DAY_MS = 24 * 60 * 60 * 1000

function str(row: Row, key: string): string | null {
  const value = row?.[key]
  if (typeof value === 'string') return value.trim() || null
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function num(row: Row, key: string): number | null {
  const value = row?.[key]
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : null
}

function time(value: string | null): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Whole days from `from` to `to` (floored), or null when either date is missing or the order is reversed. */
export function daysBetween(from: string | null, to: string | Date | null): number | null {
  const start = time(from)
  const end = to instanceof Date ? to.getTime() : time(to)
  if (start === null || end === null || end < start) return null
  return Math.floor((end - start) / DAY_MS)
}

/** Internal login aliases (e.g. @workers.safeworkglobal.app) are not real contact emails. */
export function publicEmail(value: string | null): string | null {
  if (!value) return null
  const email = value.toLowerCase()
  return email.endsWith('.safeworkglobal.app') ? null : email
}

export function buildAkshTxnPayload(source: AkshTxnSource) {
  const { partner, profile, workerProfile, verification: wv, payment, job, formalities } = source
  const nowIso = source.now.toISOString()

  const onboardedAt = str(workerProfile, 'onboarded_at') ?? str(workerProfile, 'created_at')
  const paidAt = str(payment, 'paid_at') ?? str(wv, 'paid_at')
  const deployedAt = str(wv, 'deployed_at')
  const contractExpiry = str(formalities, 'contract_expiry_date')
  const paymentStatus = str(wv, 'payment_status') ?? str(payment, 'status')

  return {
    txn_key: source.txnKey,
    event: source.event,
    event_at: source.eventAt,
    sent_at: nowIso,
    sub: source.sub,
    source: 'safeworkglobal',
    kiosk: {
      kiosk_id: str(partner, 'emitra_id'),
      aksh_operator_ref: source.operatorRef,
      partner_code: str(partner, 'partner_code'),
      center_name: str(partner, 'center_name'),
      owner_name: str(partner, 'owner_name'),
      email: publicEmail(str(partner, 'email')),
      mobile: str(partner, 'mobile'),
      district: str(partner, 'district'),
      village_city: str(partner, 'village_city'),
      safework_partner_id: str(partner, 'id'),
    },
    worker: {
      safework_worker_id: str(wv, 'user_id') ?? str(profile, 'id'),
      name: str(profile, 'full_name'),
      mobile: str(profile, 'phone'),
      email: publicEmail(str(profile, 'email')),
      gender: str(wv, 'gender') ?? str(workerProfile, 'gender'),
      district: str(wv, 'district'),
      state: str(wv, 'state'),
      job_id: str(job, 'id'),
      job_title: str(job, 'title'),
      onboarded_at: onboardedAt,
    },
    payment: {
      type: 'service_charge',
      status: paymentStatus,
      // The stored charged amount; never recomputed from job prices.
      amount: num(payment, 'amount') ?? num(wv, 'payment_amount'),
      currency: str(payment, 'currency') ?? 'INR',
      provider: str(payment, 'provider'),
      payment_id: str(payment, 'provider_ref') ?? str(wv, 'razorpay_payment_id'),
      order_id: str(wv, 'razorpay_order_id'),
      paid_at: paidAt,
    },
    status: {
      current_stage: str(wv, 'stage'),
      kyc_status: str(wv, 'kyc_status'),
      interview_status: str(wv, 'interview_status'),
      trade_test_status: str(wv, 'trade_test_status'),
      medical_status: str(wv, 'medical_status'),
      visa_status: str(wv, 'deploy_visa_status'),
      ticket_status: str(wv, 'deploy_ticket_status'),
      emigration_status: str(wv, 'deploy_emigration_status'),
      is_deployed: Boolean(deployedAt),
      deployed_at: deployedAt,
      departure_date: str(formalities, 'departure_date'),
      joining_date: str(formalities, 'actual_joining_date'),
      contract_expiry_date: contractExpiry,
    },
    time: {
      days_onboarding_to_payment: daysBetween(onboardedAt, paidAt),
      days_payment_to_deployment: daysBetween(paidAt, deployedAt),
      days_onboarding_to_deployment: daysBetween(onboardedAt, deployedAt),
      days_since_deployment: daysBetween(deployedAt, source.now),
      days_contract_remaining: daysBetween(nowIso, contractExpiry),
    },
  }
}

export type AkshTxnOutcome = { outcome: 'sent' | 'retry' | 'failed'; message: string }

/**
 * 2xx → sent, unless the body explicitly says success: false.
 * 409 → sent (1StopAksh already has this txn_key).
 * 408/429/5xx → retry. Any other status → failed (needs a fix, not a blind retry).
 */
export function classifyAkshTxnResponse(status: number, body: unknown): AkshTxnOutcome {
  const parsed = typeof body === 'string' ? safeJson(body) : body
  const record = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null
  const message = typeof record?.message === 'string' ? record.message.slice(0, 300) : ''
  if (status === 409) return { outcome: 'sent', message: message || 'duplicate_acknowledged' }
  if (status >= 200 && status < 300) {
    if (record?.success === false) {
      const duplicate = /duplicate|already/i.test(message)
      return { outcome: duplicate ? 'sent' : 'failed', message: message || 'success_false' }
    }
    return { outcome: 'sent', message }
  }
  if (status === 408 || status === 429 || status >= 500) return { outcome: 'retry', message: message || `http_${status}` }
  return { outcome: 'failed', message: message || `http_${status}` }
}

function safeJson(value: string): unknown {
  try { return JSON.parse(value) } catch { return null }
}
