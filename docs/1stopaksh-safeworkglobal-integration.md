# 1StopAksh ↔ SafeWork Global eMitra Partner Integration

Status: SafeWork-side partner provisioning/linking, eMitra onboarding, registration/placement matrix and configurable payout tracking are implemented on branch `feature/1stopaksh-emitra-integration`. The direct launch follows the agreed contract: 1StopAksh redirects to `/emitra/dashboard?encData=…`, and SafeWork decrypts the value through 1StopAksh's `decdata` API. Payment-success notification back to 1StopAksh is not implemented yet because its callback contract is pending.

> **Merge reminder:** When merging `feature/1stopaksh-emitra-integration` into `main`, apply all LSP migrations before deploying: `20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql`, `20261129120000_lsp_portal_access_and_payouts.sql`, and `20261130140000_lsp_sso_identity_linking.sql` (after `20260729100000_lsp_partners.sql`). Configure the agreed encrypted-launch (or OIDC) Edge Function secrets before enabling the 1StopAksh tile.

## Agreed business flow

1. An eMitra kiosk operator signs in to the 1StopAksh portal and clicks the SafeWork Global tile.
2. 1StopAksh verifies its active operator session and redirects to `https://safeworkglobal.com/emitra/dashboard?encData=<encrypted value>`.
3. SafeWork decrypts `encData` through 1StopAksh's `decdata` API and validates `sub`, the 5-minute `jwt_token` and one-time use (see the agreed contract below).
4. On first launch, SafeWork finds a matching existing eMitra partner account by email or creates a partner account just in time. The operator completes SafeWork's partner profile, notices and terms once; subsequent launches reuse the mapped identity.
6. The operator registers worker accounts through the SafeWork partner flow. SafeWork attributes those accounts to the operator and the 1StopAksh LSP.
7. SafeWork admins generate the weekly report and download a CSV for delivery to 1StopAksh.

The LSP portal is available at `/lsp/portal/login`. SafeWork admins grant access to an existing SafeWork account from `/admin/lsp-portal`. The portal reports registrations and payout totals grouped by attributed eMitra partner; it does not expose worker names, contact details or identity data.

The eMitra kiosk launch URL to configure in the 1StopAksh tile is `https://safeworkglobal.com/emitra/dashboard?encData=<value>`. `/lsp/sso/login` and `/lsp/sso/callback` remain an alternate OIDC path. The portal account `/lsp/portal/login` is a separate company reporting account, not the operator SSO route.

Use **eMitra kiosk operator** unless 1StopAksh confirms its preferred role name. “VLE” is commonly associated with CSC and should not be assumed to be 1StopAksh's term.

## What SafeWork has built or already provides

- The existing `/lsp/entry` route accepts an LSP HMAC launch, verifies it against the registered LSP secret, and establishes a short-lived launch context.
- `/emitra/dashboard?encData=` (and the `/akshLogin` alias) removes `encData` from the visible browser URL and sends it to the `lsp-sso` Edge Function, which decrypts it through 1StopAksh's `decdata` API, validates `sub` and the one-time 5-minute `jwt_token`, then provisions or links a SafeWork eMitra partner account and creates a SafeWork session. `/lsp/sso/login` remains the alternate OIDC adapter.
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

## Agreed launch contract (finalised with 1StopAksh, December 2026)

1. The 1StopAksh "avail service" button redirects the operator to:

   `https://safeworkglobal.com/emitra/dashboard?encData=<opaque encrypted value>&jwt_token=<1StopAksh JWT, valid 5 minutes>`

   The JWT parameter name is not confirmed yet; SafeWork accepts `jwt_token`, `jwtToken`, `token` or `jwt`.

   (`/akshLogin?encData=` and `/akshLogin/encData=` still work as aliases.)
2. SafeWork's browser page immediately removes `encData` and the JWT from the address bar and sends both to the `lsp-sso` Edge Function. It rejects an expired JWT before calling 1StopAksh. The browser never sees the decryption key.
3. The Edge Function calls 1StopAksh server-to-server:

   `POST https://1stopaksh.in/api/safeGlobal/decdata` with header `Authorization: Bearer <the JWT from the redirect URL>` and JSON body `{ "encData": "<value>", "Key": "<shared key>" }`. 1StopAksh verifies the JWT to confirm the call belongs to a launch it issued.
4. 1StopAksh returns the decrypted data:

   ```json
   {
     "sub": "AKSH2026SAFE",
     "details": { "name": "Operator name", "email": "operator@example.com", "mobile": "9876543210" }
   }
   ```

   SafeWork also accepts this object wrapped as `{ "data": { ... } }`, `details` sent as a JSON string, the phone field named `mobile`, `number` or `phone`, and name/email/number at the top level instead of inside `details`.
5. SafeWork checks that `sub` equals `AKSH2026SAFE`, that `details.email` is present, and that the launch JWT has not expired (its `exp` must be within the next 5.5 minutes). The JWT is single use: SafeWork stores a hash of it and rejects a second launch with the same token.
6. SafeWork signs the operator in, creating an eMitra partner account on first launch:
   - `sub` is the same fixed value for every operator, so the operator's **email** is the account-linking key.
   - If a SafeWork eMitra partner account already uses that email, it is linked. Other account types are never converted.
   - `emitra_id` is not required. `mobile` is optional and only pre-fills an empty registration field; the operator still verifies it with an OTP.
7. First-time operators go to `/emitra/register` to complete the partner profile and terms. Returning operators go to `/emitra/dashboard`.

### Edge Function secrets (`lsp-sso`)

| Secret | Required | Purpose |
| --- | --- | --- |
| `AKSH_DECRYPT_KEY` | Yes | The `Key` value 1StopAksh issued for the decryption API. |
| `AKSH_DECRYPT_URL` | No | Defaults to `https://1stopaksh.in/api/safeGlobal/decdata`. Set the UAT URL in staging. |
| `AKSH_SUB` | No | Expected `sub`; defaults to `AKSH2026SAFE`. |
| `LSP_SSO_LSP_CODE` | No | SafeWork LSP registry code; defaults to `1STOPAKSH`. The LSP must exist and be active in `/admin/lsps`. |

### Open points with 1StopAksh

- **Response format and errors:** confirm the exact success JSON, and the HTTP status/body for an invalid or expired `encData`.
- **IP allowlisting:** Supabase Edge Functions do not have a fixed outbound IP. If 1StopAksh allowlists callers of `decdata`, agree on key-only authentication or a fixed-IP proxy.
- **JWT parameter and signature:** confirm the URL parameter name for the JWT. SafeWork reads only its `exp`/`iat` and relies on 1StopAksh to verify it on the `decdata` call; to also verify the signature on our side, 1StopAksh must share the algorithm and public key or secret.
- **Email changes:** an operator whose email changes on 1StopAksh will get a new SafeWork account. A stable per-operator ID would avoid this.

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

The OIDC adapter and encrypted-launch adapter are isolated inside `supabase/functions/lsp-sso/index.ts`. Both use the same SafeWork account linking, onboarding, attribution, reporting and payout services. The encrypted adapter supports a draft AES-256-GCM envelope and can be changed when 1StopAksh supplies its actual service format.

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

1. Provide the 1StopAksh UAT/production callback URL and the event types they expect (at minimum successful worker service-charge payment, if required).
2. Specify authentication/signature headers, timestamp tolerance, request schema, required SafeWork and 1StopAksh identifiers, response status/body, retry policy and idempotency key.
3. Confirm whether payment failure/refund/reversal events are also required. The portal currently shows aggregate worker registrations, placements and payout status; a payment callback to 1StopAksh is not yet implemented.

### Operational agreement

1. Provide technical and operational contacts, support hours, incident escalation, and credential rotation contacts.
2. Agree consent/privacy language and data retention for the user/operator attributes exchanged.
3. Confirm how a reassigned or deactivated kiosk account should affect existing attribution and future report counts.

## SafeWork launch checklist

1. Apply migrations `20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql`, `20261129120000_lsp_portal_access_and_payouts.sql`, and `20261130140000_lsp_sso_identity_linking.sql` after the base LSP migration.
2. Create or activate `1STOPAKSH` in `/admin/lsps` and securely deliver the generated secret to the 1StopAksh backend team.
3. Create the agreed SafeWork account for 1StopAksh and grant access from `/admin/lsp-portal`; set and enable the agreed payout rates before go-live.
4. Set `AKSH_DECRYPT_KEY` (and `AKSH_DECRYPT_URL` for UAT) on `lsp-sso`, and confirm 1StopAksh's button redirects to `/emitra/dashboard?encData=…`.
5. Test first-login account creation, verified existing partner linking, mobile/email standalone SafeWork login, expired/replayed launch, wrong key/audience/issuer, inactive operators and SafeWork-suspended partner accounts.
6. Register sample workers from at least two kiosk accounts, record a placement, and verify both the LSP portal totals and CSV output.
7. Agree the report recipient and delivery policy before automating email. Until then, an admin exports and sends the admin report CSV manually; 1StopAksh can also download its own portal CSV.

## Code locations

- `src/modules/lsp/` — launch parsing, LSP session, partner verification.
- `src/modules/emitra/pages/EmitraOnboardingPage.tsx` — eMitra partner registration and LSP attribution.
- `src/pages/admin/AdminLsps.tsx` — LSP registration and secret management.
- `src/pages/admin/AdminLspWeeklyReport.tsx` — weekly report and CSV export.
- `src/pages/admin/AdminLspPortal.tsx` — LSP user access, payout rate configuration and settlement recording.
- `src/modules/lsp/pages/LspPortalDashboardPage.tsx` — partner matrix and payout dashboard for authorized LSP users.
- `src/modules/lsp/pages/AkshLoginPage.tsx` — direct encrypted launch receiver and SafeWork session establishment.
- `src/modules/lsp/pages/LspSsoStartPage.tsx`, `LspSsoCallbackPage.tsx` and `services/lspSsoProvider.ts` — alternate OIDC redirect flow and provider service.
- `supabase/functions/lsp-sso/index.ts` — draft AES-GCM and OIDC adapters, assertion/token validation, external identity linking and SafeWork session creation.
- `supabase/migrations/20260729100000_lsp_partners.sql` — existing LSP schema and launch contract.
- `supabase/migrations/20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql` — nonce replay protection and admin reporting RPC.
- `supabase/migrations/20261129120000_lsp_portal_access_and_payouts.sql` — LSP access mapping, configurable payout ledger and portal report RPCs.
- `supabase/migrations/20261130140000_lsp_sso_identity_linking.sql` — one-time OIDC state/PKCE transactions and stable external subject mapping.
