import { describe, expect, test } from 'bun:test'
import { buildPayload, constantTimeEqual, MAX_ATTEMPTS, RETRY_LIMIT, sendWithRetries, signature } from './delivery'
const delivery = { event_id: 'aksh_pay_pay_123', worker_user_id: 'worker' }
const payment = { amount: 36285, currency: 'INR', provider: 'razorpay', status: 'paid', provider_ref: 'pay_123', paid_at: '2026-12-09T12:00:00Z' }
describe('1StopAksh payment contract', () => {
  test('sends stored charged amount without recomputing a service charge', () => {
    const payload = buildPayload(delivery, { id: 'partner', aadhaar_number: 'private', account_number: 'private' }, {}, { full_name: 'Worker' }, payment, { primary_skill: 'Helper' }, null, { title: 'General Production Helper' }, 'AKSH2026SAFE')
    expect(payload.payment.amount).toBe(36285)
    expect(payload.worker.job_title).toBe('General Production Helper')
    expect(JSON.stringify(payload)).not.toContain('private')
    expect(payload.kiosk.mobile).toBeNull()
  })
  test('does not invent a job title from quiz skill', () => {
    expect(buildPayload(delivery, { id: 'partner' }, {}, null, payment, { primary_skill: 'Helper' }, null, null, 'AKSH2026SAFE').worker.job_title).toBeNull()
  })
  test('rejects an invalid stored amount', () => {
    expect(() => buildPayload(delivery, {}, {}, {}, { ...payment, amount: null }, {}, {}, {}, 'AKSH2026SAFE')).toThrow('invalid_payment')
  })
  test('requires the exact Bearer secret', async () => {
    expect(await constantTimeEqual('correct', 'correct')).toBe(true)
    expect(await constantTimeEqual('correct', 'wrong')).toBe(false)
  })
  test('HMAC covers timestamp dot exact raw body', async () => {
    const body = '{"amount":36285}'
    const { createHmac } = await import('node:crypto')
    expect(await signature('test-secret', '123', body)).toBe(createHmac('sha256', 'test-secret').update(`123.${body}`).digest('hex'))
  })
  test('retries 5xx at most 3 times with 1s and 3s backoff', async () => {
    let tries = 0; const pauses: number[] = []
    const result = await sendWithRetries({ url: 'https://example.test', rawBody: '{}', eventId: 'aksh_pay_pay_123', clientKey: 'test', attempt: async () => { tries++; return true }, fetcher: async () => new Response('', { status: 503 }), pause: async ms => { pauses.push(ms) } })
    expect(tries).toBe(3); expect(pauses).toEqual([1000, 3000]); expect(result.sent).toBe(false)
  })
  test('does not retry a 4xx or persist its response body', async () => {
    let tries = 0
    const result = await sendWithRetries({ url: 'https://example.test', rawBody: '{}', eventId: 'aksh_pay_pay_123', clientKey: 'test', attempt: async () => { tries++; return true }, fetcher: async () => new Response('private recipient data', { status: 401 }) })
    expect(tries).toBe(1); expect(result.error).toBe('http_401')
  })
  test('network failures retry then 2xx succeeds with unchanged event id', async () => {
    let tries = 0
    const events: string[] = []
    const result = await sendWithRetries({ url: 'https://example.test', rawBody: '{}', eventId: 'aksh_pay_pay_123', clientKey: 'test', attempt: async () => true, fetcher: async (_url, init) => { tries++; events.push(new Headers(init?.headers).get('X-SafeGlobal-Event-Id') ?? ''); if (tries === 1) throw new Error('offline'); return new Response('', { status: 200 }) }, pause: async () => {} })
    expect(tries).toBe(2); expect(events).toEqual(['aksh_pay_pay_123', 'aksh_pay_pay_123']); expect(result.sent).toBe(true)
  })
  test('caps failed batches at 50 and total attempts at 10', () => { expect(RETRY_LIMIT).toBe(50); expect(MAX_ATTEMPTS).toBe(10) })
  test('does not send after atomic attempt limit rejects', async () => {
    let sent = false
    await sendWithRetries({ url: 'https://example.test', rawBody: '{}', eventId: 'event', clientKey: 'test', attempt: async () => false, fetcher: async () => { sent = true; return new Response('') } })
    expect(sent).toBe(false)
  })
})
