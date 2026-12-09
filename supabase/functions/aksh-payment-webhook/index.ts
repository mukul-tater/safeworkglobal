import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { z } from 'npm:zod@3'
import { buildPayload, constantTimeEqual, RETRY_LIMIT, sendWithRetries } from './delivery.ts'

const Body = z.union([z.object({ delivery_id: z.string().uuid() }).strict(), z.object({ action: z.literal('retry_failed') }).strict()])
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

type Service = ReturnType<typeof createClient>
async function required(query: any) {
  const { data, error } = await query
  if (error) throw new Error('lookup_failed')
  if (!data) throw new Error('record_missing')
  return data
}
async function optional(query: any) {
  const { data, error } = await query
  if (error) throw new Error('lookup_failed')
  return data
}
async function deliver(service: Service, id: string) {
  const delivery = await required(service.from('lsp_payment_webhook_deliveries').select('id,lsp_id,worker_user_id,partner_profile_id,payment_ref,event_id,status').eq('id', id).maybeSingle())
  if (delivery.status === 'sent') return { already_sent: true }
  const { data: claimed, error: claimError } = await service.rpc('claim_aksh_payment_delivery', { p_id: id })
  if (claimError) throw new Error('claim_failed')
  if (!claimed) return { skipped: true }
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await service.from('lsp_payment_webhook_deliveries').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) throw new Error('save_failed')
  }
  let status: number | null = null
  try {
    const url = Deno.env.get('AKSH_PAYMENT_WEBHOOK_URL')
    const clientKey = Deno.env.get('AKSH_CLIENT_KEY')
    if (!url || !clientKey) throw new Error('not_configured')
    let endpoint: URL
    try { endpoint = new URL(url) } catch { throw new Error('invalid_endpoint') }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new Error('invalid_endpoint')
    const [partner, worker, payment, verification, profile, lsp] = await Promise.all([
      required(service.from('partner_profiles').select('id,user_id,source_lsp_id,emitra_id,partner_code,center_name,owner_name,email,mobile,district,village_city,address').eq('id', delivery.partner_profile_id).maybeSingle()),
      required(service.from('worker_profiles').select('source_partner_id,source_type,onboarded_at').eq('user_id', delivery.worker_user_id).maybeSingle()),
      required(service.from('worker_assessment_payments').select('amount,currency,provider,provider_ref,status,paid_at').eq('user_id', delivery.worker_user_id).eq('provider_ref', delivery.payment_ref).eq('provider','razorpay').eq('status','paid').order('paid_at', { ascending: false }).limit(1).maybeSingle()),
      optional(service.from('worker_verification').select('journey_job_id,razorpay_order_id').eq('user_id', delivery.worker_user_id).maybeSingle()),
      optional(service.from('profiles').select('full_name,phone,email').eq('id', delivery.worker_user_id).maybeSingle()),
      required(service.from('lsp_partners').select('code').eq('id', delivery.lsp_id).maybeSingle()),
    ])
    if (lsp.code !== '1STOPAKSH' || partner.source_lsp_id !== delivery.lsp_id || worker.source_partner_id !== partner.id || worker.source_type !== 'emitra') throw new Error('attribution_mismatch')
    const [identity, job] = await Promise.all([
      optional(service.from('lsp_external_identities').select('subject').eq('user_id', partner.user_id).eq('lsp_id', delivery.lsp_id).eq('issuer','AKSH2026SAFE').order('last_login_at', { ascending: false }).limit(1).maybeSingle()),
      verification?.journey_job_id ? optional(service.from('jobs').select('title').eq('id', verification.journey_job_id).maybeSingle()) : null,
    ])
    const payload = buildPayload(delivery, partner, worker, profile, payment, verification, identity, job, Deno.env.get('AKSH_SUB') || 'AKSH2026SAFE')
    const result = await sendWithRetries({ url: endpoint.toString(), clientKey, secret: Deno.env.get('AKSH_WEBHOOK_SECRET'), eventId: delivery.event_id, rawBody: JSON.stringify(payload),
      attempt: async () => {
        const { data, error } = await service.rpc('attempt_aksh_payment_delivery', { p_id: id })
        if (error) throw new Error('attempt_failed')
        return data === true
      },
    })
    status = result.status
    await save({ status: result.sent ? 'sent' : 'failed', last_http_status: status, last_error: result.error, sent_at: result.sent ? new Date().toISOString() : null })
    if (!result.sent) console.error('aksh_payment_webhook_failed', { delivery_id: id, status })
    return { sent: result.sent }
  } catch (error) {
    const allowed = ['not_configured','invalid_endpoint','lookup_failed','record_missing','attribution_mismatch','invalid_payment','attempt_failed']
    const code = error instanceof Error && allowed.includes(error.message) ? error.message : 'delivery_failed'
    await save({ status: 'failed', last_http_status: status, last_error: code.slice(0, 300) })
    console.error('aksh_payment_webhook_failed', { delivery_id: id, status })
    return { sent: false, error: code }
  }
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  const expected = Deno.env.get('JOURNEY_EMAIL_WEBHOOK_SECRET')
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!expected || !token || !await constantTimeEqual(token, expected)) return reply({ error: 'Unauthorized' }, 401)
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return reply({ error: 'Invalid request' }, 400)
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return reply({ error: 'Service unavailable' }, 503)
  const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  try {
    if ('delivery_id' in parsed.data) {
      const result = await deliver(service, parsed.data.delivery_id)
      return reply(result, 'error' in result && result.error === 'not_configured' ? 503 : 200)
    }
    const { data, error } = await service.from('lsp_payment_webhook_deliveries').select('id').eq('status','failed').lt('attempts',10).order('created_at').limit(RETRY_LIMIT)
    if (error) throw new Error('lookup_failed')
    // Bounded concurrency keeps a 50-row batch within the function execution limit.
    const results: unknown[] = []
    for (let i = 0; i < (data?.length ?? 0); i += 25) {
      results.push(...await Promise.all((data ?? []).slice(i, i + 25).map(row => deliver(service, row.id))))
    }
    return reply({ processed: results.length, results })
  } catch {
    return reply({ error: 'Delivery service unavailable' }, 503)
  }
})
