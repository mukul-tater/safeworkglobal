# 1StopAksh ↔ SafeWork Global eMitra Partner Integration

Status: SafeWork-side partner provisioning/linking, eMitra onboarding, registration/placement matrix and configurable payout tracking are implemented on branch `feature/1stopaksh-emitra-integration`. The direct launch follows the agreed contract: 1StopAksh redirects to `/emitra/?encData=…`, and SafeWork forwards the opaque value to 1StopAksh's `decdata` API for verification (API specification v1.0, 03 December 2026). Payment and status updates are pushed back to 1StopAksh's `txnData` endpoint (see “Transaction push to 1StopAksh (txnData)” below).

> **Merge reminder:** When merging `feature/1stopaksh-emitra-integration` into `main`, apply all LSP migrations before deploying: `20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql`, `20261129120000_lsp_portal_access_and_payouts.sql`, and `20261130140000_lsp_sso_identity_linking.sql` (after `20260729100000_lsp_partners.sql`). Configure the agreed encrypted-launch (or OIDC) Edge Function secrets before enabling the 1StopAksh tile.

## Agreed business flow

1. An eMitra kiosk operator signs in to the 1StopAksh portal and clicks the SafeWork Global tile.
2. 1StopAksh verifies its active operator session and redirects to `https://safeworkglobal.com/emitra/?encData=<encrypted value>`.
3. SafeWork forwards `encData` unchanged to 1StopAksh's `decdata` API. 1StopAksh decrypts it and validates `sub`, the 5-minute JWT inside it, and one-time use (see the agreed contract below).
4. On first launch, SafeWork finds a matching existing eMitra partner account by email, or creates a partner account just in time. The operator completes SafeWork's partner profile, notices and terms once; subsequent launches reuse the mapped identity.
6. The operator registers worker accounts through the SafeWork partner flow. SafeWork attributes those accounts to the operator and the 1StopAksh LSP.
7. SafeWork admins generate the weekly report and download a CSV for delivery to 1StopAksh.

The LSP portal is available at `/lsp/portal/login`. SafeWork admins grant access to an existing SafeWork account from `/admin/lsp-portal`. The portal reports registrations and payout totals grouped by attributed eMitra partner; it does not expose worker names, contact details or identity data.

The eMitra kiosk launch URL to configure in the 1StopAksh tile is `https://safeworkglobal.com/emitra/?encData=<value>` (`/emitra/dashboard?encData=` also works). `/lsp/sso/login` and `/lsp/sso/callback` remain an alternate OIDC path. The portal account `/lsp/portal/login` is a separate company reporting account, not the operator SSO route.

Use **eMitra kiosk operator** unless 1StopAksh confirms its preferred role name. “VLE” is commonly associated with CSC and should not be assumed to be 1StopAksh's term.

## What SafeWork has built or already provides

- The existing `/lsp/entry` route accepts an LSP HMAC launch, verifies it against the registered LSP secret, and establishes a short-lived launch context.
- `/emitra/?encData=` (plus the `/emitra/dashboard?encData=` and `/akshLogin` aliases) removes `encData` from the visible browser URL and sends it to the `lsp-sso` Edge Function. The function forwards it to 1StopAksh's `decdata` API, checks the `success` flag and `sub`, then provisions or links a SafeWork eMitra partner account and creates a SafeWork session. `/lsp/sso/login` remains the alternate OIDC adapter.
- OIDC identities are stored against `(LSP, issuer, subject)`, not email. A verified existing partner email/mobile can link to that partner account; a non-partner account is never silently converted into an eMitra partner account.
- First-time SSO users are sent to `/emitra/register` to complete their SafeWork profile and consent. Returning users with a submitted partner profile go to `/emitra/dashboard`. The operator can still use SafeWork sign-in separately after the first SSO; a verified mobile maps to the existing eMitra mobile-login account pattern.
- This branch adds atomic nonce replay protection and binds the verified launch nonce to the signed-in SafeWork partner account. Browser-provided LSP IDs cannot set report attribution by themselves.
- The existing `/emitra/login`, `/emitra/register`, and `/lsp/verify` flows handle SafeWork authentication and eMitra partner onboarding. The launch context is used to attribute the eMitra partner profile to the LSP.
- Existing worker-account attribution links partner-registered workers to their eMitra partner profile.
- The new `admin_lsp_weekly_registrations` RPC reports counts for a date range, grouped by attributed eMitra partner. It only returns counts and partner directory details, not worker personal data.
- Admins can open `/admin/lsp-weekly-report`, choose the report dates, generate the 1StopAksh report, and download CSV. The default range is the previous complete Monday-to-Monday week in India time.
- Admins can grant/revoke 1StopAksh portal access and configure rupee rates per registered worker and per placement from `/admin/lsp-portal`.
- Qualifying events create immutable amount snapshots in an LSP payout ledger. Admins can mark a date range as paid with an optional payment reference; the 1StopAksh portal shows pending and paid amounts separately. Changing a rate affects future events only.
- The company reporting portal uses admin-granted existing SafeWork accounts. The individual kiosk operator accounts are instead created or linked automatically on first SSO.

The launch proves the kiosk identity only if 1StopAksh creates it after checking the currently authenticated portal account. A static SafeWork URL or a URL whose kiosk ID is supplied by the browser alone does not verify the operator.

## Agreed launch contract (1StopAksh API specification v1.0, 03 December 2026)

1. After the operator signs in, 1StopAksh generates a one-time JWT (HS256, issuer `https://1stopaksh.in`, `sub` `AKSH2026SAFE`, unique `jti`, valid 5 minutes), encrypts `{ sub, details: { name, mobile, email }, jwt_token }` with AES-256-GCM, and redirects the browser to:

   `https://safeworkglobal.com/emitra/?encData=<Base64URL value>`

   `/emitra/dashboard?encData=`, `/akshLogin?encData=` and `/akshLogin/encData=` still work as aliases.
2. SafeWork's page immediately removes `encData` from the address bar and sends it to the `lsp-sso` Edge Function. SafeWork treats `encData` as opaque: it never decrypts it and never sees the JWT. Only percent-encoding is undone.
3. The Edge Function calls 1StopAksh server-to-server:

   `POST https://1stopaksh.in/api/safeGlobal/decdata` with headers `Content-Type: application/json` and `X-SafeGlobal-Client-Key: <SAFEGLOBAL_CLIENT_KEY>`, and body `{ "encData": "<unchanged value>" }`.
4. 1StopAksh authenticates the client key, decrypts the payload, and checks `sub`, the JWT signature, issuer and expiry, the token's database record and one-time use. It returns:

   ```json
   { "success": true, "message": "Data verified successfully.",
     "data": { "sub": "AKSH2026SAFE", "details": { "name": "…", "mobile": "", "email": "…" } } }
   ```

5. SafeWork accepts the launch only when the HTTP status is 200, `success` is `true`, `data.sub` equals `AKSH2026SAFE`, and `details.name` is present. Any other response creates no session:

   | 1StopAksh response | SafeWork error shown to the operator |
   | --- | --- |
   | 401 `Unauthorized client.` | `sso_provider_rejected_client` — our client key is wrong. Shown as "not available"; logged server-side. |
   | 401 `Verification failed.` | `sso_verification_failed` — the link has expired, was reused or was tampered with. |
   | 422 `Invalid request data.` | `sso_encrypted_payload_invalid` |
   | network error / 5xx | `sso_provider_unavailable` |

   SafeWork also stores a hash of each accepted `encData` value for 15 minutes and rejects a repeat, in addition to 1StopAksh's one-time JWT check.
6. SafeWork signs the operator in, creating an eMitra partner account on first launch:
   - `sub` is the same fixed value for every operator, so SafeWork keys the operator by **email**. If 1StopAksh sends no email, SafeWork uses the **mobile number** instead. If both are missing, the launch is refused (`sso_contact_missing`).
   - If a SafeWork eMitra partner account already uses that email, it is linked. Other account types are never converted.
   - Mobile is not treated as OTP-verified. It never links to an existing account and only pre-fills an empty registration field; the operator still verifies it with an OTP.
7. First-time operators go to `/emitra/register` to complete the partner profile and terms. Returning operators go to `/emitra/dashboard`.

### Keys and Edge Function secrets (`lsp-sso`)

Of the three keys in the specification, SafeWork configures only the client key. SafeWork does not decrypt `encData`, so it does not need `SAFEGLOBAL_ENCRYPTION_KEY`, and `SAFEGLOBAL_JWT_SECRET` stays with 1StopAksh. None of these keys are sent in URLs or request bodies, and none are logged.

| Secret | Required | Purpose |
| --- | --- | --- |
| `AKSH_CLIENT_KEY` | Yes | The `SAFEGLOBAL_CLIENT_KEY` value, sent as `X-SafeGlobal-Client-Key`. Replaces the earlier draft's `AKSH_DECRYPT_KEY`, which is no longer read. |
| `AKSH_DECRYPT_URL` | No | Defaults to `https://1stopaksh.in/api/safeGlobal/decdata`. Set the UAT URL in staging. Must be HTTPS. |
| `AKSH_SUB` | No | Expected `sub`; defaults to `AKSH2026SAFE`. |
| `LSP_SSO_LSP_CODE` | No | SafeWork LSP registry code; defaults to `1STOPAKSH`. The LSP must exist and be active in `/admin/lsps`. |

### Open points with 1StopAksh

- **IP allowlisting:** Supabase Edge Functions do not have a fixed outbound IP. If 1StopAksh allowlists callers of `decdata`, agree on key-only authentication or a fixed-IP proxy.
- **Stable operator ID:** an operator whose email changes on 1StopAksh, or who launches once without an email and later with one, gets a separate SafeWork account. A stable per-operator ID in `details` would avoid this.
- **Mobile verification:** confirm whether `details.mobile` is OTP-verified on 1StopAksh. If it is, SafeWork could link existing partner accounts by mobile.
- **UAT:** a UAT `decdata` URL, test client key and sample launches for each case in section 11 of the specification.

The current HMAC entry remains available as a compatibility/UAT path, but it is **not** the new direct-login flow:

`https://<SafeWork-domain>/lsp/entry?lsp=1STOPAKSH&exp=<unix-seconds>&nonce=<random>&sig=<hex-signature>&emitra_id=<operator-id>`

Sign the UTF-8 string below using HMAC-SHA256 with the LSP secret supplied securely by SafeWork:

`1STOPAKSH|<exp>|<nonce>|<emitra_id>|`

- `exp`: Unix time in seconds, no more than 15 minutes in the future.
- `nonce`: fresh, random value of at least 16 characters for every click; never reuse it.
- `emitra_id`: optional verified kiosk identifier. The query value and signed value must match exactly. Do not include mobile, email, Aadhaar, or other personal data in the launch URL.
- `sig`: lowercase or uppercase hex HMAC-SHA256 output.
- `lsp`: SafeWork-issued public LSP code `1STOPAKSH`.

The HMAC secret must exist only on the 1StopAksh server and in SafeWork's server-side LSP record. The SafeWork entry point validates the signature and atomically rejects a repeated nonce. The portal should only issue a launch for its authenticated, active kiosk operator and should redirect immediately after generating the URL. 1StopAksh should not embed a fixed or pre-signed launch URL in browser code.

The OIDC adapter and encrypted-launch adapter are isolated inside `supabase/functions/lsp-sso/index.ts`. Both use the same SafeWork account linking, onboarding, attribution, reporting and payout services. The encrypted adapter implements 1StopAksh's API specification v1.0; SafeWork never holds the AES key or the JWT secret.

### Alternate OIDC configuration

Set these as Supabase Edge Function secrets for `lsp-sso` in each environment. Never put client secrets in frontend environment variables. Discovery is loaded from `<LSP_OIDC_ISSUER>/.well-known/openid-configuration`; the issuer must match the ID token's `iss` claim exactly and all discovered endpoints must use HTTPS.

| Secret | Required | Purpose |
| --- | --- | --- |
| `LSP_OIDC_ISSUER` | Yes | Exact issuer identifier from 1StopAksh's discovery document. |
| `LSP_OIDC_CLIENT_ID` | Yes | SafeWork's registered OIDC client ID. |
| `LSP_OIDC_CLIENT_SECRET` | No | Server-side secret for a confidential client; omit for a public PKCE client. |
| `LSP_OIDC_TOKEN_AUTH_METHOD` | No | Token endpoint client authentication: `client_secret_basic` (default with secret), `client_secret_post`, or `none`. Must match the client registration. |
| `LSP_OIDC_REDIRECT_URI` | Yes | Exact registered callback, `https://<SafeWork-domain>/lsp/sso/callback`. |
| `LSP_SSO_LSP_CODE` | No | SafeWork LSP code; defaults to `1STOPAKSH`. |
| `LSP_OIDC_SCOPES` | No | Requested scopes; defaults to `openid profile email phone`. |
| `LSP_OIDC_ROLE_CLAIM`, `LSP_OIDC_ROLE_VALUE` | No | Operator role claim and expected value; defaults to `roles` and `emitra_operator`. |
| `LSP_OIDC_ACTIVE_CLAIM`, `LSP_OIDC_STATUS_CLAIM` | No | Active boolean or status claim; defaults to `operator_active` or `operator_status=active`. |
| `LSP_OIDC_EMITRA_ID_CLAIM` | No | Stable operator eMitra ID claim; defaults to `emitra_id`. |
| `LSP_OIDC_NAME_CLAIM`, `LSP_OIDC_EMAIL_CLAIM`, `LSP_OIDC_EMAIL_VERIFIED_CLAIM` | No | Profile claim mapping; defaults to `name`, `email`, `email_verified`. |
| `LSP_OIDC_PHONE_CLAIM`, `LSP_OIDC_PHONE_VERIFIED_CLAIM` | No | Optional verified phone claim mapping; defaults to `phone`, `phone_verified`. |

The adapter accepts ID token signing algorithms RS256 and ES256. It requires the operator role, active status and eMitra ID. The provider should return these claims in the ID token or its OIDC UserInfo response. SafeWork uses a verified email/mobile to link a pre-existing partner account; without those, it creates a new partner account under a SafeWork-managed alias. Existing non-partner accounts are not converted automatically.

## Transaction push to 1StopAksh (txnData)

SafeWork POSTs a JSON snapshot to `https://1stopaksh.in/api/safeGlobal/txnData` (override with the `AKSH_TXN_URL` secret) for workers whose eMitra partner is linked to `1STOPAKSH`.

**When:** the trigger `trg_enqueue_aksh_txn` on `worker_verification` creates one delivery per committed change:

| `event` | Fires when |
|---|---|
| `service_charge.paid` | `payment_status` becomes `paid` (any payment path) |
| `worker.stage_changed` | `stage` changes after payment |
| `worker.deployed` / `worker.undeployed` | `deployed_at` is set / cleared after payment |

Nothing is sent before the worker has paid, or for workers not attributed to a 1StopAksh eMitra.

**Duplicate check:** every request has a unique `txn_key` in the body and in the `X-Idempotency-Key` header. Retries of the same delivery reuse the same key; a payment always uses `SWG-PAY-<payment id>`. 1StopAksh should store `txn_key` and acknowledge a repeat with 2xx or 409 without processing it again.

**Headers:** `Content-Type: application/json`, `X-SafeGlobal-Client-Key` (same `AKSH_CLIENT_KEY` as `decdata`), `X-Idempotency-Key`, `X-SafeGlobal-Timestamp` (Unix seconds) and, when `AKSH_WEBHOOK_SECRET` is set, `X-SafeGlobal-Signature` = hex HMAC-SHA256 of `<timestamp>.<raw body>`.

**Body:** each message is a full snapshot, so the latest message per `worker.safework_worker_id` is the current state.

```json
{
  "txn_key": "SWG-PAY-pay_ABC123",
  "event": "service_charge.paid",
  "event_at": "2026-12-10T10:00:00Z",
  "sent_at": "2026-12-10T10:00:02Z",
  "sub": "AKSH2026SAFE",
  "source": "safeworkglobal",
  "kiosk": { "kiosk_id": "…", "aksh_operator_ref": "operator email or mobile:<10 digits>", "partner_code": "…", "center_name": "…", "owner_name": "…", "email": "…", "mobile": "…", "district": "…", "village_city": "…", "safework_partner_id": "uuid" },
  "worker": { "safework_worker_id": "uuid", "name": "…", "mobile": "…", "email": null, "gender": "…", "district": "…", "state": "…", "job_id": "uuid", "job_title": "Security Guard", "onboarded_at": "…" },
  "payment": { "type": "service_charge", "status": "paid", "amount": 35400, "currency": "INR", "provider": "razorpay", "payment_id": "pay_ABC123", "order_id": "order_XYZ", "paid_at": "…" },
  "status": { "current_stage": "trade_test", "kyc_status": "…", "interview_status": "…", "trade_test_status": "…", "medical_status": "…", "visa_status": "…", "ticket_status": "…", "emigration_status": "…", "is_deployed": false, "deployed_at": null, "departure_date": null, "joining_date": null, "contract_expiry_date": null },
  "time": { "days_onboarding_to_payment": 9, "days_payment_to_deployment": null, "days_onboarding_to_deployment": null, "days_since_deployment": null, "days_contract_remaining": null }
}
```

`amount` is the stored charged amount. Missing values are `null`. `kiosk_id` is the eMitra ID SafeWork holds; `decdata` does not supply one, so `aksh_operator_ref` (the email/mobile used at launch) is included for matching. Identity documents, bank details, medical reports and internal login-alias emails are never sent.

**Responses:** 2xx = accepted (a 2xx body with `"success": false` is a failure unless the message says duplicate/already); 409 = already received; 408/429/5xx are retried up to 3 times with backoff; other statuses are recorded as failed. Failed deliveries are retried automatically when later events are sent (up to 10 attempts), and admins can call `admin_retry_aksh_txn_deliveries()`. Delivery state is in `lsp_txn_deliveries` (admin-readable).

## Weekly report definition

- **Metric:** distinct worker accounts attached to an eMitra partner account during the selected period (`worker_profiles.onboarded_at`).
- **Grouping:** eMitra ID, centre, operator/owner, district, partner status.
- **Attribution:** partner profile's `source_lsp_id` points to the 1StopAksh LSP record; worker attribution points to that partner profile.
- **Period:** India time, start inclusive and end exclusive. Use Monday 00:00 to the next Monday 00:00 for a standard weekly report.
- **Delivery:** CSV download is implemented. Automated email delivery is not configured because the recipient list, delivery channel, and schedule/approval process have not been supplied.

The report depends on the 1StopAksh launch context being carried through partner registration and the worker being registered through that partner's SafeWork account. Manually created accounts with no trusted LSP attribution will not be counted under 1StopAksh.

## LSP payout rules and ledger

- Admins configure the registration and placement rates independently for each LSP. A disabled rule creates no payout ledger entry. Configure rates before go-live; events that occurred before a rate was enabled are not backfilled.
- A registration payout is recorded when a worker profile is created with eMitra attribution to a partner attributed to that LSP. A placement payout is recorded when a job application reaches `HIRED` for that worker.
- Each ledger row snapshots the configured amount at the event time. Later rate changes do not rewrite old entries. Admins mark pending entries paid by LSP and event-date range, with an optional payment reference.
- The portal access screen grants access to existing SafeWork accounts by email. If a 1StopAksh user does not yet have an account, SafeWork must provision it through the approved account creation process first; initial credentials must be delivered outside the portal.
- The ledger is distinct from eMitra kiosk partner incentives and placement rewards. This avoids treating the kiosk's existing reward amount as the LSP's negotiated payout.
- Current period counts use `worker_profiles.onboarded_at`; payout totals use ledger event creation time, both with India-time inclusive-start/exclusive-end periods.

For the first report, use a period starting on the agreed go-live date. Existing partner records may have been attributed under the earlier, less restrictive LSP onboarding flow and should be reviewed before sharing historical counts.

## Details needed from 1StopAksh

### Identity and launch

1. Confirm the official term and stable unique identifier for an eMitra kiosk operator. Is it the eMitra ID, a 1StopAksh account ID, or a different operator reference?
2. Confirm the production and UAT portal URLs and the exact SafeWork tile location.
3. Provide the encrypted URL payload specification: envelope/encoding, AES mode and tag format, key generation and secure exchange, rotation/versioning, and exact Additional Authenticated Data/signature/MAC rules.
4. Provide sample encrypted UAT payloads and the expected normalized values for stable operator ID, eMitra ID, role, active status, issue/expiry times, one-use event ID, and optional verified email/mobile/name. Specify timestamp units, accepted expiry and exact status/role literals.
5. Confirm the production and UAT redirect allowlist, query parameter name and maximum URL length. Prefer an opaque short-lived one-time code exchanged server-to-server if available, since query strings can appear in browser and proxy logs.
6. Confirm operator session revocation, kiosk reassignment behavior, key-rotation contacts and incident process.
7. Provide test kiosk accounts and expected behavior for disabled, suspended, unknown, reassigned and duplicate operator identities.
8. If OIDC is also supported, provide discovery URL, issuer, client ID/secret (if confidential), token authentication method, signing/JWKS details and callback registration.

### Weekly reporting

1. Provide the report recipient names/emails or secure delivery destination, plus backup recipients.
2. Confirm report day, timezone, week boundaries, CSV columns, and whether zero-registration kiosks should appear (the current report includes them when their partner profiles are attributed).
3. Confirm whether 1StopAksh needs its own kiosk reference in addition to the Rajasthan eMitra ID. If so, add that claim to the launch contract and persist it as a distinct external operator ID.
4. Confirm report retention, delivery security, and who may access the report.

### LSP portal and payouts

1. Provide the names and email addresses for the 1StopAksh users who need portal access. SafeWork provisions or verifies each SafeWork login, then an admin grants access to the `1STOPAKSH` account. Share initial credentials or password-reset links through an agreed secure channel.
2. Agree the actual registration and placement rates with SafeWork finance. An admin configures the agreed amounts per qualifying event; this branch intentionally does not assume a rate.
3. Confirm that the payout events match the commercial agreement: a worker account with eMitra attribution is a registration, and an application reaching `HIRED` is a placement. Confirm settlement cadence, payment reference format, reversals/disputes and whether tax withholding needs to be reflected in the portal.

### Payment event callback

1. Endpoint agreed: `https://1stopaksh.in/api/safeGlobal/txnData` (implemented, see above). Confirm the UAT URL, that `X-SafeGlobal-Client-Key` (plus optional HMAC signature) is accepted, and the success/duplicate response format.
2. Confirm 1StopAksh de-duplicates on `txn_key` and whether the payload field names suit their system.
3. Confirm whether payment failure/refund/reversal events are also required, and whether kiosk ID can be added to the `decdata` response.

### Operational agreement

1. Provide technical and operational contacts, support hours, incident escalation, and credential rotation contacts.
2. Agree consent/privacy language and data retention for the user/operator attributes exchanged.
3. Confirm how a reassigned or deactivated kiosk account should affect existing attribution and future report counts.

## SafeWork launch checklist

1. Apply migrations `20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql`, `20261129120000_lsp_portal_access_and_payouts.sql`, and `20261130140000_lsp_sso_identity_linking.sql` after the base LSP migration.
2. Create or activate `1STOPAKSH` in `/admin/lsps` and securely deliver the generated secret to the 1StopAksh backend team.
3. Create the agreed SafeWork account for 1StopAksh and grant access from `/admin/lsp-portal`; set and enable the agreed payout rates before go-live.
4. Set `AKSH_CLIENT_KEY` (and `AKSH_DECRYPT_URL` for UAT) on `lsp-sso`, and confirm 1StopAksh's button redirects to `/emitra/?encData=…`.
5. Run the specification's acceptance cases (section 11): valid launch, wrong client key, modified `encData`, wrong subject, bad JWT signature, expired JWT, reused JWT and missing `encData`. Also test first-login account creation, existing partner linking by email, a mobile-only operator, inactive operators and SafeWork-suspended partner accounts.
6. Register sample workers from at least two kiosk accounts, record a placement, and verify both the LSP portal totals and CSV output.
7. Apply `20261219120000_aksh_txn_webhook.sql`, deploy `aksh-txn-webhook`, make sure `AKSH_CLIENT_KEY` and `JOURNEY_EMAIL_WEBHOOK_SECRET` are set on it, then complete a test payment for a kiosk-onboarded worker and confirm a `sent` row in `lsp_txn_deliveries`.
8. Agree the report recipient and delivery policy before automating email. Until then, an admin exports and sends the admin report CSV manually; 1StopAksh can also download its own portal CSV.

## Code locations

- `src/modules/lsp/` — launch parsing, LSP session, partner verification.
- `src/modules/emitra/pages/EmitraOnboardingPage.tsx` — eMitra partner registration and LSP attribution.
- `src/pages/admin/AdminLsps.tsx` — LSP registration and secret management.
- `src/pages/admin/AdminLspWeeklyReport.tsx` — weekly report and CSV export.
- `src/pages/admin/AdminLspPortal.tsx` — LSP user access, payout rate configuration and settlement recording.
- `src/modules/lsp/pages/LspPortalDashboardPage.tsx` — partner matrix and payout dashboard for authorized LSP users.
- `src/modules/lsp/pages/AkshLoginPage.tsx` — direct encrypted launch receiver and SafeWork session establishment.
- `src/modules/lsp/pages/LspSsoStartPage.tsx`, `LspSsoCallbackPage.tsx` and `services/lspSsoProvider.ts` — alternate OIDC redirect flow and provider service.
- `supabase/functions/lsp-sso/index.ts` — 1StopAksh `decdata` and OIDC adapters, external identity linking and SafeWork session creation.
- `supabase/functions/_shared/akshLaunch.ts` (+ `.test.ts`) — `decdata` response/error parsing and operator key for the v1.0 contract.
- `supabase/functions/aksh-txn-webhook/index.ts` and `_shared/akshTxn.ts` (+ `.test.ts`) — txnData snapshot builder, delivery and retries.
- `supabase/migrations/20261219120000_aksh_txn_webhook.sql` — `lsp_txn_deliveries`, the `worker_verification` trigger and admin retry RPC.
- `supabase/migrations/20260729100000_lsp_partners.sql` — existing LSP schema and launch contract.
- `supabase/migrations/20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql` — nonce replay protection and admin reporting RPC.
- `supabase/migrations/20261129120000_lsp_portal_access_and_payouts.sql` — LSP access mapping, configurable payout ledger and portal report RPCs.
- `supabase/migrations/20261130140000_lsp_sso_identity_linking.sql` — one-time OIDC state/PKCE transactions and stable external subject mapping.
