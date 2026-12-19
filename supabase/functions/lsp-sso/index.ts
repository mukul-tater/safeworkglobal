import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { LSP_ACTIVATABLE_STATUSES } from '../_shared/lspCentreActivation.ts'
import {
  AKSH_MAX_ENC_DATA_LENGTH,
  type AkshOperator,
  akshErrorForStatus,
  akshOperatorSubject,
  akshOperatorSubjects,
  parseAkshVerification,
} from '../_shared/akshLaunch.ts'

type Json = Record<string, unknown>
type OidcConfig = {
  issuer: string
  clientId: string
  clientSecret: string
  redirectUri: string
  discovery: Json
}

const encoder = new TextEncoder()
const keyCache = new Map<string, CryptoKey>()

function response(status: number, body: Json) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function env(name: string, fallback = '') {
  return Deno.env.get(name)?.trim() || fallback
}

function base64url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
}

function randomToken(bytes = 32) {
  const value = new Uint8Array(bytes)
  crypto.getRandomValues(value)
  return base64url(value)
}

async function sha256(value: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

async function digestHex(value: string) {
  return [...await sha256(value)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/')
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function decodeJwtPart<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T
}

async function getConfig(): Promise<OidcConfig> {
  const issuer = env('LSP_OIDC_ISSUER')
  const clientId = env('LSP_OIDC_CLIENT_ID')
  const redirectUri = env('LSP_OIDC_REDIRECT_URI')
  if (!issuer || !clientId || !redirectUri) throw new Error('sso_not_configured')
  if (!issuer.startsWith('https://')) throw new Error('sso_provider_configuration_invalid')
  const discoveryUrl = `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  const discoveryResponse = await fetch(discoveryUrl, { headers: { Accept: 'application/json' } })
  if (!discoveryResponse.ok) throw new Error('sso_provider_unavailable')
  const discovery = await discoveryResponse.json() as Json
  if (discovery.issuer !== issuer || !discovery.authorization_endpoint || !discovery.token_endpoint || !discovery.jwks_uri) {
    throw new Error('sso_provider_configuration_invalid')
  }
  for (const endpoint of [discovery.authorization_endpoint, discovery.token_endpoint, discovery.jwks_uri, discovery.userinfo_endpoint].filter(Boolean)) {
    if (new URL(String(endpoint)).protocol !== 'https:') throw new Error('sso_provider_configuration_invalid')
  }
  return {
    issuer,
    clientId,
    clientSecret: env('LSP_OIDC_CLIENT_SECRET'),
    redirectUri,
    discovery,
  }
}

function serviceClient() {
  const url = env('SUPABASE_URL')
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('sso_server_not_configured')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

async function writeSsoLog(admin: ReturnType<typeof serviceClient>, success: boolean, reason: string) {
  await admin.rpc('lsp_log_sso_event', {
    p_lsp_code: env('LSP_SSO_LSP_CODE', '1STOPAKSH'),
    p_success: success,
    p_reason: reason,
  })
}

function scalarClaim(claims: Json, claimName: string): string {
  const value = claims[claimName]
  return typeof value === 'string' ? value.trim() : ''
}

function hasOperatorRole(claims: Json): boolean {
  const roleClaim = claims[env('LSP_OIDC_ROLE_CLAIM', 'roles')]
  const expected = env('LSP_SSO_ROLE_VALUE', env('LSP_OIDC_ROLE_VALUE', 'emitra_operator')).toLowerCase()
  const values = Array.isArray(roleClaim) ? roleClaim : [roleClaim]
  return values.some((value) => typeof value === 'string' && value.trim().toLowerCase() === expected)
}

function isActiveOperator(claims: Json): boolean {
  const activeClaim = claims[env('LSP_OIDC_ACTIVE_CLAIM', 'operator_active')]
  if (activeClaim === true) return true
  const statusClaim = claims[env('LSP_OIDC_STATUS_CLAIM', 'operator_status')]
  return typeof statusClaim === 'string' && statusClaim.trim().toLowerCase() === 'active'
}

async function importSigningKey(jwk: Json, alg: string, jwksUrl: string): Promise<CryptoKey> {
  const kid = typeof jwk.kid === 'string' ? jwk.kid : ''
  const cacheKey = `${jwksUrl}:${kid}:${alg}`
  const cached = keyCache.get(cacheKey)
  if (cached) return cached

  let key: CryptoKey
  if (alg === 'RS256') {
    key = await crypto.subtle.importKey('jwk', jwk as unknown as JsonWebKey, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  } else if (alg === 'ES256') {
    key = await crypto.subtle.importKey('jwk', jwk as unknown as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  } else {
    throw new Error('sso_signing_algorithm_unsupported')
  }
  keyCache.set(cacheKey, key)
  return key
}

async function verifyIdToken(token: string, config: OidcConfig, expectedNonce: string): Promise<Json> {
  if (token.length > 20000) throw new Error('sso_id_token_invalid')
  const pieces = token.split('.')
  if (pieces.length !== 3) throw new Error('sso_id_token_invalid')
  const header = decodeJwtPart<Json>(pieces[0])
  const claims = decodeJwtPart<Json>(pieces[1])
  const alg = typeof header.alg === 'string' ? header.alg : ''
  const kid = typeof header.kid === 'string' ? header.kid : ''
  if (!kid || !['RS256', 'ES256'].includes(alg)) throw new Error('sso_signing_algorithm_unsupported')

  const jwksUrl = String(config.discovery.jwks_uri)
  const jwksResponse = await fetch(jwksUrl, { headers: { Accept: 'application/json' } })
  if (!jwksResponse.ok) throw new Error('sso_signing_keys_unavailable')
  const jwks = await jwksResponse.json() as { keys?: Json[] }
  const jwk = jwks.keys?.find((candidate) => candidate.kid === kid && (!candidate.alg || candidate.alg === alg))
  if (!jwk) throw new Error('sso_signing_key_not_found')
  const key = await importSigningKey(jwk, alg, jwksUrl)
  const signatureValid = await crypto.subtle.verify(
    alg === 'RS256' ? { name: 'RSASSA-PKCS1-v1_5' } : { name: 'ECDSA', hash: 'SHA-256' },
    key,
    decodeBase64Url(pieces[2]),
    encoder.encode(`${pieces[0]}.${pieces[1]}`),
  )
  if (!signatureValid) throw new Error('sso_id_token_signature_invalid')

  const now = Math.floor(Date.now() / 1000)
  const audience = claims.aud
  const audienceMatches = audience === config.clientId || (Array.isArray(audience) && audience.includes(config.clientId))
  if (claims.iss !== config.issuer || !audienceMatches || claims.nonce !== expectedNonce) throw new Error('sso_id_token_claims_invalid')
  if (typeof claims.exp !== 'number' || claims.exp <= now || typeof claims.iat !== 'number' || claims.iat > now + 60) {
    throw new Error('sso_id_token_expired')
  }
  if (typeof claims.nbf === 'number' && claims.nbf > now + 60) throw new Error('sso_id_token_not_yet_valid')
  if (Array.isArray(audience) && audience.length > 1 && claims.azp !== config.clientId) throw new Error('sso_id_token_claims_invalid')
  if (typeof claims.sub !== 'string' || !claims.sub.trim()) throw new Error('sso_subject_missing')
  return claims
}

async function exchangeCode(code: string, verifier: string, config: OidcConfig) {
  const tokenEndpoint = String(config.discovery.token_endpoint)
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    code_verifier: verifier,
  })
  const headers = new Headers({ 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' })
  const authMethod = env('LSP_OIDC_TOKEN_AUTH_METHOD', config.clientSecret ? 'client_secret_basic' : 'none')
  if (authMethod === 'client_secret_basic') {
    if (!config.clientSecret) throw new Error('sso_token_auth_configuration_invalid')
    headers.set('Authorization', `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}`)
  } else if (authMethod === 'client_secret_post') {
    if (!config.clientSecret) throw new Error('sso_token_auth_configuration_invalid')
    body.set('client_secret', config.clientSecret)
  } else if (authMethod !== 'none' || config.clientSecret) {
    throw new Error('sso_token_auth_configuration_invalid')
  }
  const response = await fetch(tokenEndpoint, { method: 'POST', headers, body })
  if (!response.ok) throw new Error('sso_code_exchange_failed')
  const tokens = await response.json() as Json
  if (typeof tokens.id_token !== 'string' || typeof tokens.access_token !== 'string') throw new Error('sso_token_response_invalid')
  return tokens
}

async function readUserInfo(accessToken: string, config: OidcConfig, idTokenClaims: Json): Promise<Json> {
  const endpoint = config.discovery.userinfo_endpoint
  if (!endpoint) return idTokenClaims
  const response = await fetch(String(endpoint), { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } })
  if (!response.ok) throw new Error('sso_userinfo_unavailable')
  const userInfo = await response.json() as Json
  if (userInfo.sub !== idTokenClaims.sub) throw new Error('sso_userinfo_subject_mismatch')
  return { ...idTokenClaims, ...userInfo }
}

/**
 * 1StopAksh encrypted launch. See ../_shared/akshLaunch.ts for the contract.
 * SafeWork never decrypts encData; it forwards it unchanged to 1StopAksh's decdata API,
 * which performs AES-GCM decryption, JWT checks and one-time-use enforcement.
 */
async function verifyAkshLaunch(encData: string): Promise<AkshOperator> {
  if (!encData || encData.length > AKSH_MAX_ENC_DATA_LENGTH) throw new Error('sso_encrypted_payload_invalid')
  const clientKey = env('AKSH_CLIENT_KEY')
  const url = env('AKSH_DECRYPT_URL', 'https://1stopaksh.in/api/safeGlobal/decdata')
  if (!clientKey) throw new Error('sso_not_configured')
  if (new URL(url).protocol !== 'https:') throw new Error('sso_provider_configuration_invalid')
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-SafeGlobal-Client-Key': clientKey },
      body: JSON.stringify({ encData }),
      signal: AbortSignal.timeout(10000),
    })
  } catch {
    throw new Error('sso_provider_unavailable')
  }
  let body: unknown = null
  try { body = await res.json() } catch { /* non-JSON body handled below */ }
  if (!res.ok) {
    const code = akshErrorForStatus(res.status, body)
    // Our client key was refused: a configuration problem on our side, not the operator's.
    if (code === 'sso_provider_rejected_client') console.error('lsp_sso_aksh_client_key_rejected')
    throw new Error(code)
  }
  return parseAkshVerification(body, env('AKSH_SUB', 'AKSH2026SAFE'))
}

async function consumeEncryptedLaunch(admin: ReturnType<typeof serviceClient>, encData: string) {
  const lspCode = env('LSP_SSO_LSP_CODE', '1STOPAKSH')
  const { data: lsp, error: lspError } = await admin.from('lsp_partners')
    .select('id,status,code,name,state').eq('code', lspCode).maybeSingle()
  if (lspError || !lsp || lsp.status !== 'active') throw new Error('sso_lsp_unavailable')

  const operator = await verifyAkshLaunch(encData)

  // 1StopAksh already rejects a reused JWT; also refuse a replayed encData locally.
  await admin.from('lsp_sso_replay_nonces').delete().lt('expires_at', new Date().toISOString())
  const { error: replayError } = await admin.from('lsp_sso_replay_nonces').insert({
    lsp_id: lsp.id,
    jti_hash: await digestHex(encData),
    // The embedded JWT is valid for five minutes; keep the hash a little longer.
    expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  })
  if (replayError) throw new Error(replayError.code === '23505' ? 'sso_state_expired_or_replayed' : 'sso_replay_check_failed')

  // sub is a fixed integration ID, so the operator's email (or mobile, if no email) is the per-user link key.
  // The contact details 1StopAksh sends can change between launches, so reuse an identity already
  // linked under either form instead of provisioning a second account.
  const issuer = env('AKSH_SUB', 'AKSH2026SAFE')
  const subjects = akshOperatorSubjects(operator)
  const { data: linked, error: linkedError } = await admin.from('lsp_external_identities')
    .select('subject').eq('lsp_id', lsp.id).eq('issuer', issuer).in('subject', subjects)
  if (linkedError) throw new Error('sso_identity_lookup_failed')
  const linkedSubjects = new Set((linked || []).map((row) => row.subject as string))
  const claims: Json = {
    sub: subjects.find((subject) => linkedSubjects.has(subject)) || akshOperatorSubject(operator),
    name: operator.name,
    email: operator.email,
    email_verified: Boolean(operator.email),
    phone: operator.mobile,
    // Not treated as OTP-verified: it never links to an existing account and only pre-fills registration.
    phone_verified: false,
  }
  const identity = await provisionOrResolveIdentity(admin, lsp.id, issuer, claims, 'encrypted_launch_login', false, false)
  if (identity.createdNow) await triggerWelcomeEmail(identity.userId)
  const session = await createSession(admin, identity.authEmail)
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at,
    user_id: identity.userId,
    lsp: { id: lsp.id, code: lsp.code, name: lsp.name, state: lsp.state },
    operator: { emitra_id: identity.emitraId, mobile: operator.mobile, name: identity.name },
  }
}

async function createSession(admin: ReturnType<typeof serviceClient>, email: string) {
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const tokenHash = link?.properties?.hashed_token
  if (linkError || !tokenHash) throw new Error('sso_session_creation_failed')
  const { data, error } = await admin.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
  if (error || !data.session?.access_token || !data.session.refresh_token) throw new Error('sso_session_creation_failed')
  return data.session
}

async function triggerWelcomeEmail(userId: string) {
  const secret = env('JOURNEY_EMAIL_WEBHOOK_SECRET')
  const url = `${env('SUPABASE_URL')}/functions/v1/email-onboarding`
  if (!secret || !env('SUPABASE_URL')) return
  try {
    await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId }),
    })
  } catch {
    console.warn('lsp_sso_onboarding_email_unavailable')
  }
}

async function provisionOrResolveIdentity(
  admin: ReturnType<typeof serviceClient>,
  lspId: string,
  issuer: string,
  claims: Json,
  loginReason = 'oidc_login',
  requireOperatorClaims = true,
  // Only OIDC email_verified is proof of ownership. 1StopAksh launch details are not, so a
  // launch must never attach itself to an existing SafeWork account by email.
  allowEmailAccountLink = true,
) {
  const subject = String(claims.sub)
  const emitraId = scalarClaim(claims, env('LSP_OIDC_EMITRA_ID_CLAIM', 'emitra_id')) || null
  const name = scalarClaim(claims, env('LSP_OIDC_NAME_CLAIM', 'name')).slice(0, 160) || 'eMitra Partner'
  const email = scalarClaim(claims, env('LSP_OIDC_EMAIL_CLAIM', 'email')).toLowerCase()
  const emailVerified = claims[env('LSP_OIDC_EMAIL_VERIFIED_CLAIM', 'email_verified')] === true
  const phone = scalarClaim(claims, env('LSP_OIDC_PHONE_CLAIM', 'phone'))
  const phoneVerified = claims[env('LSP_OIDC_PHONE_VERIFIED_CLAIM', 'phone_verified')] === true
  const lspCode = env('LSP_SSO_LSP_CODE', '1STOPAKSH')

  if (requireOperatorClaims && (!isActiveOperator(claims) || !hasOperatorRole(claims))) throw new Error('sso_operator_not_authorized')
  if (requireOperatorClaims && !emitraId) throw new Error('sso_emitra_id_missing')
  if (email && !emailVerified) throw new Error('sso_email_not_verified')

  const { data: mapped, error: mappedError } = await admin
    .from('lsp_external_identities')
    .select('id,user_id,emitra_id')
    .eq('lsp_id', lspId).eq('issuer', issuer).eq('subject', subject).maybeSingle()
  if (mappedError) throw new Error('sso_identity_lookup_failed')
  if (mapped && mapped.emitra_id && emitraId && mapped.emitra_id.toLowerCase() !== emitraId.toLowerCase()) {
    throw new Error('sso_emitra_id_changed_contact_support')
  }

  let userId = mapped?.user_id as string | undefined
  let authEmail = ''
  let createdNow = false
  let insertIdentity = false

  if (userId) {
    const { data: authUser, error } = await admin.auth.admin.getUserById(userId)
    if (error || !authUser.user) throw new Error('sso_account_lookup_failed')
    authEmail = authUser.user.email || ''
    await admin.from('lsp_external_identities').update({ last_login_at: new Date().toISOString() }).eq('id', mapped.id)
  } else {
    let existingPartnerId: string | null = null
    if (email && emailVerified && allowEmailAccountLink) {
      const { data: profile } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle()
      if (profile?.id) {
        const { data: role } = await admin.from('user_roles').select('role').eq('user_id', profile.id).maybeSingle()
        if (role?.role === 'partner') existingPartnerId = profile.id
      }
    }
    if (!existingPartnerId && phoneVerified && phone) {
      const { data: profile } = await admin.from('profiles').select('id').eq('phone', phone).maybeSingle()
      if (profile?.id) {
        const { data: role } = await admin.from('user_roles').select('role').eq('user_id', profile.id).maybeSingle()
        if (role?.role === 'partner') existingPartnerId = profile.id
      }
    }

    if (existingPartnerId) {
      userId = existingPartnerId
      const { data: authUser, error } = await admin.auth.admin.getUserById(userId)
      if (error || !authUser.user?.email) throw new Error('sso_account_lookup_failed')
      authEmail = authUser.user.email
    } else {
      const subjectAlias = `lsp-${(await digestHex(`${issuer}|${subject}`)).slice(0, 40)}@partners.safeworkglobal.app`
      authEmail = email && emailVerified
        ? email
        : phoneVerified && phone
          ? `emitra${phone.replace(/\D/g, '').slice(-10)}@partners.safeworkglobal.app`
          : subjectAlias
      if (phoneVerified && phone && !(email && emailVerified)) {
        const { data: existingAlias } = await admin.from('profiles').select('id').ilike('email', authEmail).maybeSingle()
        if (existingAlias?.id) {
          const { data: aliasRole } = await admin.from('user_roles').select('role').eq('user_id', existingAlias.id).maybeSingle()
          if (aliasRole?.role === 'partner') {
            userId = existingAlias.id
            const { data: authUser, error } = await admin.auth.admin.getUserById(userId)
            if (error || !authUser.user?.email) throw new Error('sso_account_lookup_failed')
            authEmail = authUser.user.email
          }
        }
      }
      if (userId) {
        // Reuse the existing mobile-login partner account.
      } else {
        const { data: created, error } = await admin.auth.admin.createUser({
          email: authEmail,
          email_confirm: true,
          user_metadata: {
            full_name: name,
            role: 'partner',
            ...(phoneVerified ? { phone } : {}),
            auth_source: 'lsp_sso',
          },
        })
        if (error || !created.user) {
          // Log only auth error identifiers, never account details or token values.
          console.error('lsp_sso_account_creation_error', {
            code: error?.code || 'unknown',
            status: error?.status || null,
            category: /database error/i.test(error?.message || '') ? 'database_error'
              : /already registered|already exists/i.test(error?.message || '') ? 'account_exists'
              : 'account_creation_rejected',
          })
          if (email && emailVerified && /already registered|already exists/i.test(error?.message || '')) {
            throw new Error('sso_existing_account_link_required')
          }
          throw new Error('sso_account_creation_failed')
        }
        userId = created.user.id
        createdNow = true
      }
    }
    insertIdentity = true
  }

  if (!userId) throw new Error('sso_account_lookup_failed')
  const { data: roles, error: roleError } = await admin.from('user_roles').select('role').eq('user_id', userId)
  if (roleError || !roles?.some((row) => row.role === 'partner')) throw new Error('sso_account_not_partner')

  const { data: partner, error: partnerError } = await admin.from('partner_profiles')
    .select('id,status,source_lsp_id,emitra_id,submitted_at,mobile')
    .eq('user_id', userId).maybeSingle()
  if (partnerError) throw new Error('sso_partner_profile_lookup_failed')
  if (partner?.status === 'suspended' || partner?.status === 'rejected') throw new Error('sso_partner_account_inactive')
  if (partner?.source_lsp_id && partner.source_lsp_id !== lspId) throw new Error('sso_partner_link_conflict')
  if (partner?.emitra_id && emitraId && partner.emitra_id.toLowerCase() !== emitraId.toLowerCase()) throw new Error('sso_emitra_id_mismatch')

  let verifiedPhoneCanBeLinked = false
  if (phoneVerified && phone) {
    const { data: phoneOwners, error: phoneLookupError } = await admin.from('profiles').select('id').eq('phone', phone).limit(2)
    if (phoneLookupError) throw new Error('sso_phone_lookup_failed')
    verifiedPhoneCanBeLinked = !phoneOwners?.some((row) => row.id !== userId)
  }

  if (!partner) {
    const { error } = await admin.from('partner_profiles').insert({ user_id: userId })
    if (error && error.code !== '23505') throw new Error('sso_partner_profile_create_failed')
  }

  if (insertIdentity) {
    const { error: identityError } = await admin.from('lsp_external_identities').insert({
      lsp_id: lspId, issuer, subject, user_id: userId, emitra_id: emitraId,
    })
    if (identityError) {
      if (createdNow) await admin.auth.admin.deleteUser(userId)
      if (identityError.code === '23505') throw new Error('sso_identity_already_linked')
      throw new Error('sso_identity_link_failed')
    }
  }

  const prefillMobile = !verifiedPhoneCanBeLinked && Boolean(phone) && !partner?.mobile
  const profilePatch: Json = {
    source_lsp_id: lspId,
    lsp_verified_at: new Date().toISOString(),
    ...(emitraId ? { emitra_id: emitraId } : {}),
    ...(emailVerified ? { email } : {}),
    ...(verifiedPhoneCanBeLinked
      ? { mobile: phone, mobile_verified: true }
      // Unverified mobile only pre-fills an empty registration field; the partner still verifies it by OTP.
      : prefillMobile ? { mobile: phone } : {}),
  }
  let { error: updatePartnerError } = await admin.from('partner_profiles').update(profilePatch).eq('user_id', userId)
  if (updatePartnerError && prefillMobile) {
    // The pre-fill mobile is already registered to another account: skip the pre-fill instead of failing login.
    console.warn('lsp_sso_mobile_prefill_skipped', { code: updatePartnerError.code })
    const { mobile: _skipped, ...patchWithoutMobile } = profilePatch
    ;({ error: updatePartnerError } = await admin.from('partner_profiles').update(patchWithoutMobile).eq('user_id', userId))
  }
  if (updatePartnerError) {
    console.error('lsp_sso_partner_profile_update_error', { code: updatePartnerError.code, message: updatePartnerError.message })
    throw new Error('sso_partner_profile_update_failed')
  }

  // Activate only after provider verification and identity binding succeed.
  // The status filter protects against a concurrent admin suspension/rejection.
  const { error: activationError } = await admin.from('partner_profiles')
    .update({ status: 'active' })
    .eq('user_id', userId)
    .eq('source_lsp_id', lspId)
    .in('status', [...LSP_ACTIVATABLE_STATUSES])
  if (activationError) {
    console.error('lsp_sso_centre_activation_error', { code: activationError.code })
    throw new Error('sso_partner_profile_update_failed')
  }

  if (verifiedPhoneCanBeLinked) {
    await admin.from('profiles').update({ phone, mobile_verified: true }).eq('id', userId)
    await admin.auth.admin.updateUserById(userId, { user_metadata: { full_name: name, phone, mobile_verified: true, role: 'partner', auth_source: 'lsp_sso' } })
  }
  if (emailVerified) await admin.from('partner_profiles').update({ email }).eq('user_id', userId)
  await admin.rpc('lsp_log_sso_event', { p_lsp_code: lspCode, p_success: true, p_reason: loginReason })

  return { userId, authEmail, emitraId: emitraId || partner?.emitra_id || null, phone: phoneVerified ? phone : '', name, createdNow }
}

async function start(admin: ReturnType<typeof serviceClient>) {
  const config = await getConfig()
  const lspCode = env('LSP_SSO_LSP_CODE', '1STOPAKSH')
  const { data: lsp, error } = await admin.from('lsp_partners').select('id,status').eq('code', lspCode).maybeSingle()
  if (error || !lsp || lsp.status !== 'active') throw new Error('sso_lsp_unavailable')

  const state = randomToken(32)
  const nonce = randomToken(32)
  const verifier = randomToken(48)
  const challenge = base64url(await sha256(verifier))
  const { error: insertError } = await admin.from('lsp_sso_transactions').insert({
    lsp_id: lsp.id,
    state_hash: await digestHex(state),
    nonce,
    pkce_verifier: verifier,
    redirect_uri: config.redirectUri,
    expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  })
  if (insertError) throw new Error('sso_transaction_create_failed')

  const authorization = new URL(String(config.discovery.authorization_endpoint))
  authorization.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: env('LSP_OIDC_SCOPES', 'openid profile email phone'),
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  return { authorization_url: authorization.toString() }
}

async function complete(admin: ReturnType<typeof serviceClient>, code: string, state: string) {
  const config = await getConfig()
  if (!code || code.length > 4096 || !state || state.length > 256) throw new Error('sso_callback_invalid')
  const stateHash = await digestHex(state)
  const now = new Date().toISOString()
  const { data: transaction, error: txError } = await admin.from('lsp_sso_transactions')
    .update({ consumed_at: now })
    .eq('state_hash', stateHash).is('consumed_at', null).gt('expires_at', now)
    .select('id,lsp_id,nonce,pkce_verifier,redirect_uri').maybeSingle()
  if (txError || !transaction) throw new Error('sso_state_expired_or_replayed')
  if (transaction.redirect_uri !== config.redirectUri) throw new Error('sso_redirect_uri_mismatch')

  const tokenResponse = await exchangeCode(code, transaction.pkce_verifier, config)
  const idTokenClaims = await verifyIdToken(String(tokenResponse.id_token), config, transaction.nonce)
  const claims = await readUserInfo(String(tokenResponse.access_token), config, idTokenClaims)
  const identity = await provisionOrResolveIdentity(admin, transaction.lsp_id, config.issuer, claims)

  if (identity.createdNow) await triggerWelcomeEmail(identity.userId)
  const session = await createSession(admin, identity.authEmail)
  const { data: lsp, error: lspError } = await admin.from('lsp_partners').select('id,code,name,state,status').eq('id', transaction.lsp_id).maybeSingle()
  if (lspError || !lsp || lsp.status !== 'active') throw new Error('sso_lsp_unavailable')

  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at,
    user_id: identity.userId,
    lsp: { id: lsp.id, code: lsp.code, name: lsp.name, state: lsp.state },
    operator: { emitra_id: identity.emitraId, mobile: identity.phone, name: identity.name },
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return response(405, { error: 'method_not_allowed' })
  let payload: Json
  try { payload = await req.json() as Json } catch { return response(400, { error: 'invalid_request' }) }

  let admin: ReturnType<typeof serviceClient>
  try { admin = serviceClient() } catch { return response(500, { error: 'sso_server_not_configured' }) }
  const action = typeof payload.action === 'string' ? payload.action : ''
  try {
    if (action === 'start') return response(200, await start(admin))
    if (action === 'encrypted_launch') {
      const encData = typeof payload.encData === 'string' ? payload.encData : ''
      const result = await consumeEncryptedLaunch(admin, encData)
      return response(200, result)
    }
    if (action === 'callback') {
      const result = await complete(admin, String(payload.code || ''), String(payload.state || ''))
      return response(200, result)
    }
    return response(400, { error: 'unknown_action' })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'sso_failed'
    const safeErrors = new Set([
      'sso_not_configured', 'sso_provider_unavailable', 'sso_provider_configuration_invalid',
      'sso_operator_not_authorized', 'sso_emitra_id_missing', 'sso_email_not_verified',
      'sso_state_expired_or_replayed', 'sso_existing_account_link_required',
      'sso_identity_already_linked', 'sso_emitra_id_changed_contact_support', 'sso_emitra_id_mismatch',
      'sso_partner_link_conflict', 'sso_partner_account_inactive', 'sso_account_not_partner',
      'sso_lsp_unavailable', 'sso_signing_algorithm_unsupported',
      'sso_encrypted_payload_invalid', 'sso_encrypted_claims_invalid', 'sso_encrypted_payload_expired',
      'sso_verification_failed', 'sso_contact_missing', 'sso_provider_rejected_client',
    ])
    const publicError = safeErrors.has(reason) ? reason : 'sso_failed'
    // Keep the internal reason in server-side logs; only publicError reaches the browser.
    console.error('lsp_sso_failed', { action, reason })
    await writeSsoLog(admin, false, reason)
    const status = publicError === 'sso_not_configured' || publicError === 'sso_provider_rejected_client' ? 503
      : publicError === 'sso_provider_unavailable' ? 502
      : publicError === 'sso_operator_not_authorized' || publicError === 'sso_partner_account_inactive' ? 403
      : publicError.includes('expired') || publicError.includes('replayed') || publicError === 'sso_verification_failed' ? 401 : 400
    return response(status, { error: publicError })
  }
})
