import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  AKSH_TXN_DEFAULT_URL,
  type AkshTxnEvent,
  buildAkshTxnPayload,
  classifyAkshTxnResponse,
} from '../_shared/akshTxn.ts'

/**
 * Pushes 1StopAksh-attributed worker payment/status snapshots to 1StopAksh (txnData).
 * Called only by the database (pg_net) with the journey webhook secret; never by browsers.
 * Rows in lsp_txn_deliveries are created by the worker_verification trigger after the
 * payment/stage/deployment change commits.
 *
 * Body: { delivery_id } to send one delivery, or { action: "retry_failed" } to resend failed ones.
 */

function serviceClient(url: string, key: string) {
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

type Admin = ReturnType<typeof serviceClient>
type Delivery = {
  id: string
  txn_key: string
  lsp_id: string
  partner_profile_id: string | null
  worker_user_id: string
  event_type: AkshTxnEvent
  event_at: string
  attempts: number
}

const STALE_CLAIM_MS = 5 * 60 * 1000
const MAX_ATTEMPTS = 10
const RETRY_DELAYS_MS = [1000, 3000]

function env(name: string, fallback = '') {
  return Deno.env.get(name)?.trim() || fallback
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let out = 0
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return out === 0
}

async function hmacHex(secret: string, message: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Atomically takes a delivery so two invocations never send it at the same time. */
async function claim(admin: Admin, id: string): Promise<Delivery | null> {
  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString()
  const { data, error } = await admin.from('lsp_txn_deliveries')
    .update({ status: 'sending', claimed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', id)
    .lt('attempts', MAX_ATTEMPTS)
    .or(`status.in.(pending,failed),and(status.eq.sending,claimed_at.lt.${staleBefore})`)
    .select('id,txn_key,lsp_id,partner_profile_id,worker_user_id,event_type,event_at,attempts')
    .maybeSingle()
  if (error) throw new Error(`claim_failed:${error.code || ''}`)
  return data as Delivery | null
}

async function loadSnapshot(admin: Admin, delivery: Delivery) {
  const userId = delivery.worker_user_id
  const [partnerRes, profileRes, workerRes, wvRes, paymentRes] = await Promise.all([
    delivery.partner_profile_id
      ? admin.from('partner_profiles')
        .select('id,user_id,emitra_id,partner_code,center_name,owner_name,email,mobile,district,village_city')
        .eq('id', delivery.partner_profile_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    admin.from('profiles').select('id,full_name,phone,email').eq('id', userId).maybeSingle(),
    admin.from('worker_profiles').select('onboarded_at,created_at,gender').eq('user_id', userId).maybeSingle(),
    admin.from('worker_verification')
      .select('user_id,stage,payment_status,payment_amount,paid_at,razorpay_payment_id,razorpay_order_id,kyc_status,interview_status,trade_test_status,medical_status,deploy_visa_status,deploy_ticket_status,deploy_emigration_status,deployed_at,journey_job_id,gender,district,state')
      .eq('user_id', userId).maybeSingle(),
    admin.from('worker_assessment_payments')
      .select('amount,currency,provider,provider_ref,paid_at,status')
      .eq('user_id', userId).eq('status', 'paid')
      .order('paid_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
  ])
  for (const res of [partnerRes, profileRes, workerRes, wvRes, paymentRes]) {
    if (res.error) throw new Error(`snapshot_lookup_failed:${res.error.code || ''}`)
  }
  const partner = partnerRes.data as Record<string, unknown> | null
  const verification = wvRes.data as Record<string, unknown> | null
  if (!verification) throw new Error('snapshot_verification_missing')

  let operatorRef: string | null = null
  let identityEmitraId: string | null = null
  if (partner?.user_id) {
    const { data } = await admin.from('lsp_external_identities')
      .select('subject,emitra_id').eq('lsp_id', delivery.lsp_id).eq('user_id', String(partner.user_id))
      .limit(1).maybeSingle()
    operatorRef = (data?.subject as string | undefined) || null
    identityEmitraId = (data?.emitra_id as string | undefined) || null
  }

  const jobId = typeof verification.journey_job_id === 'string' ? verification.journey_job_id : ''
  let job: Record<string, unknown> | null = null
  let formalities: Record<string, unknown> | null = null
  if (jobId) {
    const [{ data: jobRow }, { data: application }] = await Promise.all([
      admin.from('jobs').select('id,title').eq('id', jobId).maybeSingle(),
      admin.from('job_applications').select('id').eq('worker_id', userId).eq('job_id', jobId)
        .order('applied_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
    ])
    job = jobRow as Record<string, unknown> | null
    if (application?.id) {
      const { data } = await admin.from('job_formalities')
        .select('departure_date,actual_joining_date,contract_expiry_date')
        .eq('application_id', application.id).limit(1).maybeSingle()
      formalities = data as Record<string, unknown> | null
    }
  }

  return buildAkshTxnPayload({
    txnKey: delivery.txn_key,
    event: delivery.event_type,
    eventAt: delivery.event_at,
    sub: env('AKSH_SUB', 'AKSH2026SAFE'),
    now: new Date(),
    partner: partner ? { ...partner, emitra_id: partner.emitra_id || identityEmitraId } : null,
    operatorRef,
    profile: profileRes.data as Record<string, unknown> | null,
    workerProfile: workerRes.data as Record<string, unknown> | null,
    verification,
    payment: paymentRes.data as Record<string, unknown> | null,
    job,
    formalities,
  })
}

async function post(url: string, txnKey: string, body: string) {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-SafeGlobal-Client-Key': env('AKSH_CLIENT_KEY'),
    'X-Idempotency-Key': txnKey,
    'X-SafeGlobal-Timestamp': timestamp,
  }
  const signingSecret = env('AKSH_WEBHOOK_SECRET')
  if (signingSecret) headers['X-SafeGlobal-Signature'] = await hmacHex(signingSecret, `${timestamp}.${body}`)
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) })
  const text = await res.text().catch(() => '')
  return { status: res.status, ...classifyAkshTxnResponse(res.status, text) }
}

async function deliver(admin: Admin, deliveryId: string) {
  const delivery = await claim(admin, deliveryId)
  if (!delivery) return { delivery_id: deliveryId, skipped: true }

  let attempts = delivery.attempts
  let finalStatus: 'sent' | 'failed' = 'failed'
  let httpStatus: number | null = null
  let lastError = ''
  try {
    const url = env('AKSH_TXN_URL', AKSH_TXN_DEFAULT_URL)
    if (new URL(url).protocol !== 'https:') throw new Error('txn_url_not_https')
    if (!env('AKSH_CLIENT_KEY')) throw new Error('not_configured')
    const body = JSON.stringify(await loadSnapshot(admin, delivery))

    for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
      attempts += 1
      try {
        const result = await post(url, delivery.txn_key, body)
        httpStatus = result.status
        lastError = result.outcome === 'sent' ? '' : result.message
        if (result.outcome === 'sent') { finalStatus = 'sent'; break }
        if (result.outcome === 'failed') break
      } catch (error) {
        httpStatus = null
        lastError = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network_error'
      }
      if (i < RETRY_DELAYS_MS.length) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[i]))
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : 'delivery_failed'
  }

  const now = new Date().toISOString()
  await admin.from('lsp_txn_deliveries').update({
    status: finalStatus,
    attempts,
    last_http_status: httpStatus,
    last_error: lastError ? lastError.slice(0, 300) : null,
    sent_at: finalStatus === 'sent' ? now : null,
    claimed_at: null,
    updated_at: now,
  }).eq('id', delivery.id)

  if (finalStatus !== 'sent') {
    console.error('aksh_txn_delivery_failed', { delivery_id: delivery.id, http_status: httpStatus, reason: lastError.slice(0, 120) })
  }
  return { delivery_id: delivery.id, status: finalStatus }
}

async function retryFailed(admin: Admin, limit: number, olderThanMs: number) {
  const { data, error } = await admin.from('lsp_txn_deliveries')
    .select('id')
    .in('status', ['failed', 'pending'])
    .lt('attempts', MAX_ATTEMPTS)
    .lt('updated_at', new Date(Date.now() - olderThanMs).toISOString())
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw new Error(`retry_lookup_failed:${error.code || ''}`)
  const results = []
  for (const row of data || []) results.push(await deliver(admin, String(row.id)))
  return results
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const secret = env('JOURNEY_EMAIL_WEBHOOK_SECRET')
  const supabaseUrl = env('SUPABASE_URL')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret || !supabaseUrl || !serviceKey) return json(500, { error: 'not_configured' })
  const auth = req.headers.get('authorization') || ''
  if (!timingSafeEqual(auth, `Bearer ${secret}`)) return json(401, { error: 'unauthorized' })

  let payload: Record<string, unknown>
  try { payload = await req.json() } catch { return json(400, { error: 'invalid_request' }) }
  const admin = serviceClient(supabaseUrl, serviceKey)

  try {
    if (payload.action === 'retry_failed') {
      const results = await retryFailed(admin, 50, 0)
      return json(200, { retried: results.length, results })
    }
    const deliveryId = typeof payload.delivery_id === 'string' ? payload.delivery_id.trim() : ''
    if (!/^[0-9a-f-]{36}$/i.test(deliveryId)) return json(400, { error: 'invalid_delivery_id' })
    const result = await deliver(admin, deliveryId)

    // Self-healing without a scheduler: each new event also resends a few older failures.
    const sweep = retryFailed(admin, 3, 10 * 60 * 1000).catch(() => undefined)
    const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
    if (runtime?.waitUntil) runtime.waitUntil(sweep)
    else await sweep

    return json(200, result)
  } catch (error) {
    console.error('aksh_txn_webhook_error', { reason: error instanceof Error ? error.message.slice(0, 120) : 'unknown' })
    return json(500, { error: 'delivery_failed' })
  }
})
