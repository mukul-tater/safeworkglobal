/**
 * 1StopAksh → SafeWork e-Mitra launch contract (API specification v1.0, 03 Dec 2026).
 *
 * - The browser lands on /emitra/?encData=<opaque Base64URL value>. The 1StopAksh JWT is
 *   inside encData, so SafeWork never sees it and cannot check expiry itself.
 * - SafeWork forwards encData unchanged to POST https://1stopaksh.in/api/safeGlobal/decdata
 *   with header `X-SafeGlobal-Client-Key` and body `{ "encData": "…" }`.
 * - 1StopAksh decrypts it and validates sub, JWT signature/issuer/expiry and one-time use.
 * - 200 → { success: true, message, data: { sub, details: { name, mobile, email } } }
 *   401 → "Unauthorized client." (our client key) or "Verification failed." (bad/expired/reused)
 *   422 → "Invalid request data."
 *
 * Kept free of Deno/Supabase imports so it can be unit-tested with node:test.
 */

export type AkshOperator = {
  name: string
  email: string
  mobile: string
}

export const AKSH_MAX_ENC_DATA_LENGTH = 24000

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function asObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { return null }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
}

/** Indian mobile as 10 digits, or '' when absent/unusable. Accepts +91 / 0 prefixes and separators. */
export function normalizeAkshMobile(value: unknown): string {
  let digits = text(value).replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  return /^[6-9]\d{9}$/.test(digits) ? digits : ''
}

/** Maps a non-2xx decdata HTTP status/body to a SafeWork error code. */
export function akshErrorForStatus(status: number, body: unknown): string {
  const message = text(asObject(body)?.message).toLowerCase()
  if (status === 401 && message.includes('unauthorized client')) return 'sso_provider_rejected_client'
  if (status === 401 || status === 403) return 'sso_verification_failed'
  if (status === 400 || status === 422) return 'sso_encrypted_payload_invalid'
  return 'sso_provider_unavailable'
}

/**
 * Validates a 200 decdata body and returns the operator details.
 * Throws an Error whose message is a SafeWork error code.
 */
export function parseAkshVerification(body: unknown, expectedSub: string): AkshOperator {
  const root = asObject(body)
  if (!root || root.success !== true) throw new Error('sso_verification_failed')
  const data = asObject(root.data)
  if (!data || text(data.sub) !== expectedSub) throw new Error('sso_encrypted_claims_invalid')
  const details = asObject(data.details)
  if (!details) throw new Error('sso_encrypted_claims_invalid')

  const name = text(details.name).slice(0, 160)
  const rawEmail = text(details.email).toLowerCase()
  const email = rawEmail && rawEmail.length <= 254 && EMAIL_PATTERN.test(rawEmail) ? rawEmail : ''
  const mobile = normalizeAkshMobile(details.mobile)

  if (!name) throw new Error('sso_encrypted_claims_invalid')
  // email and mobile are both optional in the contract, but SafeWork needs one of them to
  // recognise the same operator on their next launch (sub is a fixed integration ID).
  if (!email && !mobile) throw new Error('sso_contact_missing')
  return { name, email, mobile }
}

/**
 * Stable per-operator key used for `lsp_external_identities.subject`.
 * Email is preferred (and matches identities linked under the earlier draft contract);
 * mobile is used only when 1StopAksh sends no email.
 */
export function akshOperatorSubject(operator: AkshOperator): string {
  return operator.email || `mobile:${operator.mobile}`
}

/**
 * Every subject form this operator may already be linked under, primary form first.
 * Lets a launch that now carries an email find an identity first linked by mobile only.
 */
export function akshOperatorSubjects(operator: AkshOperator): string[] {
  const subjects = [akshOperatorSubject(operator)]
  if (operator.email && operator.mobile) subjects.push(`mobile:${operator.mobile}`)
  return subjects
}
