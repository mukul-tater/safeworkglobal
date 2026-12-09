export const MAX_ATTEMPTS = 10
export const RETRY_LIMIT = 50
export function shouldRetry(status: number | null): boolean {
  return status === null || status >= 500
}
export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const encode = new TextEncoder()
  const [x, y] = await Promise.all([a, b].map(value => crypto.subtle.digest('SHA-256', encode.encode(value))))
  const left = new Uint8Array(x), right = new Uint8Array(y)
  let difference = 0
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i]
  return difference === 0
}
export async function signature(secret: string, timestamp: string, body: string): Promise<string> {
  const encode = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encode.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = await crypto.subtle.sign('HMAC', key, encode.encode(`${timestamp}.${body}`))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}
export function buildPayload(delivery: any, partner: any, worker: any, profile: any, payment: any, verification: any, identity: any, job: any, sub: string) {
  const amount = Number(payment.amount)
  if (!Number.isFinite(amount) || amount < 1 || payment.currency !== 'INR' || payment.provider !== 'razorpay' || payment.status !== 'paid') throw new Error('invalid_payment')
  return {
    event: 'worker.service_charge.paid', event_id: delivery.event_id, sub,
    occurred_at: payment.paid_at ?? null,
    kiosk: {
      kiosk_id: partner.emitra_id ?? null, aksh_operator_ref: identity?.subject ?? null,
      partner_code: partner.partner_code ?? null, center_name: partner.center_name ?? null,
      owner_name: partner.owner_name ?? null, email: partner.email ?? null, mobile: partner.mobile ?? null,
      district: partner.district ?? null, village_city: partner.village_city ?? null, address: partner.address ?? null,
      safework_partner_id: partner.id,
    },
    worker: { safework_worker_id: delivery.worker_user_id, name: profile?.full_name ?? null,
      mobile: profile?.phone ?? null, email: profile?.email ?? null, job_title: job?.title ?? null,
      onboarded_at: worker.onboarded_at ?? null },
    payment: { type: 'service_charge', status: 'paid', amount, currency: 'INR', provider: 'razorpay',
      payment_id: payment.provider_ref, order_id: verification?.razorpay_order_id ?? null, paid_at: payment.paid_at ?? null },
  }
}
export async function sendWithRetries(input: {
  url: string; rawBody: string; eventId: string; clientKey: string; secret?: string;
  attempt: () => Promise<boolean>; fetcher?: typeof fetch; pause?: (ms: number) => Promise<void>;
}) {
  const fetcher = input.fetcher ?? fetch
  const pause = input.pause ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))
  let status: number | null = null
  let error = 'attempt_limit'
  for (let i = 0; i < 3; i++) {
    if (!await input.attempt()) break
    const timestamp = String(Math.floor(Date.now() / 1000))
    const headers: Record<string, string> = { 'Content-Type': 'application/json',
      'X-SafeGlobal-Client-Key': input.clientKey, 'X-SafeGlobal-Event-Id': input.eventId,
      'X-SafeGlobal-Timestamp': timestamp }
    if (input.secret) headers['X-SafeGlobal-Signature'] = await signature(input.secret, timestamp, input.rawBody)
    try {
      const response = await fetcher(input.url, { method: 'POST', headers, body: input.rawBody,
        signal: AbortSignal.timeout(10_000), redirect: 'error' })
      status = response.status
      await response.body?.cancel()
      if (response.ok) return { sent: true, status, error: null }
      // Never persist external response bodies: they can echo personal data or credentials.
      error = `http_${status}`
    } catch {
      status = null
      error = 'network_error'
    }
    if (!shouldRetry(status) || i === 2) break
    await pause(i === 0 ? 1000 : 3000)
  }
  return { sent: false, status, error }
}
