import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildAkshTxnPayload, classifyAkshTxnResponse, daysBetween, publicEmail } from './akshTxn.ts'

const base = {
  txnKey: 'SWG-PAY-pay_123',
  event: 'service_charge.paid' as const,
  eventAt: '2026-12-10T10:00:00.000Z',
  sub: 'AKSH2026SAFE',
  now: new Date('2026-12-20T10:00:00.000Z'),
  partner: {
    id: 'partner-1', emitra_id: 'KIOSK-77', partner_code: 'EM123', center_name: 'Jaipur eMitra',
    owner_name: 'Ravi', email: 'ravi@example.com', mobile: '9876543210', district: 'Jaipur', village_city: 'Sanganer',
    aadhaar_number: '123412341234', account_number: '000111',
  },
  operatorRef: 'ravi@example.com',
  profile: { id: 'worker-1', full_name: 'Sita Devi', phone: '9123456780', email: 'emitra9123456780@workers.safeworkglobal.app' },
  workerProfile: { onboarded_at: '2026-12-01T10:00:00.000Z', passport_number: 'P123' },
  verification: {
    user_id: 'worker-1', stage: 'trade_test', payment_status: 'paid', payment_amount: 35400,
    paid_at: '2026-12-10T10:00:00.000Z', razorpay_payment_id: 'pay_123', razorpay_order_id: 'order_9',
    kyc_status: 'verified', deployed_at: null, gender: 'female', district: 'Jaipur', state: 'Rajasthan',
  },
  payment: { amount: 35400, currency: 'INR', provider: 'razorpay', provider_ref: 'pay_123', paid_at: '2026-12-10T10:00:00.000Z', status: 'paid' },
  job: { id: 'job-1', title: 'Security Guard', service_charge: 99999 },
  formalities: null,
}

test('payment payload carries kiosk, worker, stored amount and unique key', () => {
  const payload = buildAkshTxnPayload(base)
  assert.equal(payload.txn_key, 'SWG-PAY-pay_123')
  assert.equal(payload.kiosk.kiosk_id, 'KIOSK-77')
  assert.equal(payload.kiosk.aksh_operator_ref, 'ravi@example.com')
  assert.equal(payload.worker.name, 'Sita Devi')
  assert.equal(payload.worker.job_title, 'Security Guard')
  assert.equal(payload.payment.amount, 35400)
  assert.equal(payload.payment.payment_id, 'pay_123')
  assert.equal(payload.status.is_deployed, false)
  assert.equal(payload.time.days_onboarding_to_payment, 9)
  assert.equal(payload.time.days_since_deployment, null)
})

test('internal alias emails and sensitive fields are not sent', () => {
  const payload = buildAkshTxnPayload(base)
  assert.equal(payload.worker.email, null)
  const text = JSON.stringify(payload)
  for (const secret of ['123412341234', '000111', 'P123', '99999']) assert.equal(text.includes(secret), false)
})

test('deployment snapshot computes time fields', () => {
  const payload = buildAkshTxnPayload({
    ...base,
    event: 'worker.deployed',
    verification: { ...base.verification, stage: 'deployment', deployed_at: '2026-12-15T10:00:00.000Z' },
    formalities: { departure_date: '2026-12-15', actual_joining_date: '2026-12-17', contract_expiry_date: '2028-12-14' },
  })
  assert.equal(payload.status.is_deployed, true)
  assert.equal(payload.time.days_payment_to_deployment, 5)
  assert.equal(payload.time.days_onboarding_to_deployment, 14)
  assert.equal(payload.time.days_since_deployment, 5)
  assert.equal(payload.time.days_contract_remaining, 724)
})

test('daysBetween and publicEmail edge cases', () => {
  assert.equal(daysBetween(null, '2026-01-01'), null)
  assert.equal(daysBetween('2026-01-05', '2026-01-01'), null)
  assert.equal(publicEmail('A@Example.com'), 'a@example.com')
  assert.equal(publicEmail('x@partners.safeworkglobal.app'), null)
})

test('response classification', () => {
  assert.equal(classifyAkshTxnResponse(200, { success: true }).outcome, 'sent')
  assert.equal(classifyAkshTxnResponse(200, null).outcome, 'sent')
  assert.equal(classifyAkshTxnResponse(200, { success: false, message: 'Duplicate txn_key' }).outcome, 'sent')
  assert.equal(classifyAkshTxnResponse(200, { success: false, message: 'Invalid kiosk' }).outcome, 'failed')
  assert.equal(classifyAkshTxnResponse(409, {}).outcome, 'sent')
  assert.equal(classifyAkshTxnResponse(503, {}).outcome, 'retry')
  assert.equal(classifyAkshTxnResponse(429, {}).outcome, 'retry')
  assert.equal(classifyAkshTxnResponse(401, { message: 'Unauthorized client.' }).outcome, 'failed')
})
