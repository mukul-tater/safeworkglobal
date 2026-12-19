import { test } from 'node:test'
import assert from 'node:assert/strict'
import { akshErrorForStatus, akshOperatorSubject, akshOperatorSubjects, normalizeAkshMobile, parseAkshVerification } from './akshLaunch.ts'

const SUB = 'AKSH2026SAFE'

function ok(details: Record<string, unknown>, sub = SUB) {
  return { success: true, message: 'Data verified successfully.', data: { sub, details } }
}

test('specification sample response yields the operator details', () => {
  const operator = parseAkshVerification(ok({ name: 'Mr. Dexter Kunde', mobile: '', email: 'Admin@Admin.com' }), SUB)
  assert.deepEqual(operator, { name: 'Mr. Dexter Kunde', email: 'admin@admin.com', mobile: '' })
  assert.equal(akshOperatorSubject(operator), 'admin@admin.com')
})

test('mobile-only operator is accepted and keyed by mobile', () => {
  const operator = parseAkshVerification(ok({ name: 'Operator', mobile: '+91 98765-43210', email: '' }), SUB)
  assert.equal(operator.mobile, '9876543210')
  assert.equal(akshOperatorSubject(operator), 'mobile:9876543210')
})

test('success:false or a missing data object is a failed verification', () => {
  assert.throws(() => parseAkshVerification({ success: false, message: 'Verification failed.' }, SUB), /sso_verification_failed/)
  assert.throws(() => parseAkshVerification({ success: 'true', data: ok({}).data }, SUB), /sso_verification_failed/)
  assert.throws(() => parseAkshVerification({ success: true }, SUB), /sso_encrypted_claims_invalid/)
})

test('wrong subject is rejected', () => {
  assert.throws(() => parseAkshVerification(ok({ name: 'A', email: 'a@b.co' }, 'OTHER'), SUB), /sso_encrypted_claims_invalid/)
})

test('name is required; email or mobile is needed to identify the operator', () => {
  assert.throws(() => parseAkshVerification(ok({ name: '', email: 'a@b.co' }), SUB), /sso_encrypted_claims_invalid/)
  assert.throws(() => parseAkshVerification(ok({ name: 'A', email: 'not-an-email', mobile: '123' }), SUB), /sso_contact_missing/)
})

test('mobile normalisation', () => {
  assert.equal(normalizeAkshMobile('09876543210'), '9876543210')
  assert.equal(normalizeAkshMobile('919876543210'), '9876543210')
  assert.equal(normalizeAkshMobile('1234567890'), '')
  assert.equal(normalizeAkshMobile(null), '')
})

test('error responses map to SafeWork codes', () => {
  assert.equal(akshErrorForStatus(401, { success: false, message: 'Unauthorized client.' }), 'sso_provider_rejected_client')
  assert.equal(akshErrorForStatus(401, { success: false, message: 'Verification failed.' }), 'sso_verification_failed')
  assert.equal(akshErrorForStatus(422, { success: false, message: 'Invalid request data.' }), 'sso_encrypted_payload_invalid')
  assert.equal(akshErrorForStatus(500, null), 'sso_provider_unavailable')
})

test('subject candidates include the mobile form when both contacts are present', () => {
  assert.deepEqual(akshOperatorSubjects({ name: 'A', email: 'x@y.in', mobile: '9876543210' }), ['x@y.in', 'mobile:9876543210'])
  assert.deepEqual(akshOperatorSubjects({ name: 'A', email: '', mobile: '9876543210' }), ['mobile:9876543210'])
  assert.deepEqual(akshOperatorSubjects({ name: 'A', email: 'x@y.in', mobile: '' }), ['x@y.in'])
})
