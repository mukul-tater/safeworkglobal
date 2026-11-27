# 1StopAksh ↔ SafeWork Global eMitra Partner Integration

Status: SafeWork-side launch verification and weekly registration reporting are prepared on branch `feature/1stopaksh-emitra-integration`. Production handoff still depends on 1StopAksh confirming its identity claims and configuring the launch signer.

## Agreed business flow

1. An eMitra kiosk operator signs in to the 1StopAksh portal.
2. The operator clicks the SafeWork Global tile.
3. 1StopAksh confirms that the current portal account is an active, authorized eMitra operator and creates a fresh signed launch URL.
4. SafeWork validates the signature, expiry and single-use nonce, then directs the operator to SafeWork partner sign-in or registration.
5. The operator completes SafeWork eMitra partner onboarding. SafeWork links the partner profile to 1StopAksh using the trusted LSP launch context.
6. The operator registers worker accounts through the SafeWork partner flow. SafeWork attributes those accounts to the operator and the 1StopAksh LSP.
7. SafeWork admins generate the weekly report and download a CSV for delivery to 1StopAksh.

Use **eMitra kiosk operator** unless 1StopAksh confirms its preferred role name. “VLE” is commonly associated with CSC and should not be assumed to be 1StopAksh's term.

## What SafeWork has built or already provides

- The existing `/lsp/entry` route accepts an LSP HMAC launch, verifies it against the registered LSP secret, and establishes a short-lived launch context.
- This branch adds atomic nonce replay protection and binds the verified launch nonce to the signed-in SafeWork partner account. Browser-provided LSP IDs cannot set report attribution by themselves.
- The existing `/emitra/login`, `/emitra/register`, and `/lsp/verify` flows handle SafeWork authentication and eMitra partner onboarding. The launch context is used to attribute the eMitra partner profile to the LSP.
- Existing worker-account attribution links partner-registered workers to their eMitra partner profile.
- The new `admin_lsp_weekly_registrations` RPC reports counts for a date range, grouped by attributed eMitra partner. It only returns counts and partner directory details, not worker personal data.
- Admins can open `/admin/lsp-weekly-report`, choose the report dates, generate the 1StopAksh report, and download CSV. The default range is the previous complete Monday-to-Monday week in India time.

The launch proves the kiosk identity only if 1StopAksh creates it after checking the currently authenticated portal account. A static SafeWork URL or a URL whose kiosk ID is supplied by the browser alone does not verify the operator.

## Proposed launch contract for 1StopAksh

SafeWork already supports this server-signed launch:

`https://<SafeWork-domain>/lsp/entry?lsp=1STOPAKSH&exp=<unix-seconds>&nonce=<random>&sig=<hex-signature>&emitra_id=<operator-id>`

Sign the UTF-8 string below using HMAC-SHA256 with the LSP secret supplied securely by SafeWork:

`1STOPAKSH|<exp>|<nonce>|<emitra_id>|`

- `exp`: Unix time in seconds, no more than 15 minutes in the future.
- `nonce`: fresh, random value of at least 16 characters for every click; never reuse it.
- `emitra_id`: optional verified kiosk identifier. The query value and signed value must match exactly. Do not include mobile, email, Aadhaar, or other personal data in the launch URL.
- `sig`: lowercase or uppercase hex HMAC-SHA256 output.
- `lsp`: SafeWork-issued public LSP code `1STOPAKSH`.

The HMAC secret must exist only on the 1StopAksh server and in SafeWork's server-side LSP record. The SafeWork entry point validates the signature and atomically rejects a repeated nonce. The portal should only issue a launch for its authenticated, active kiosk operator and should redirect immediately after generating the URL. 1StopAksh should not embed a fixed or pre-signed launch URL in browser code.

SafeWork does not currently call a 1StopAksh verification API. The proposed trust boundary is that 1StopAksh authenticates the operator and signs the launch server-side. If 1StopAksh cannot safely sign launches, agree a server-to-server one-time code exchange instead; do not put a long-lived secret in a browser or URL.

## Weekly report definition

- **Metric:** distinct worker accounts attached to an eMitra partner account during the selected period (`worker_profiles.onboarded_at`).
- **Grouping:** eMitra ID, centre, operator/owner, district, partner status.
- **Attribution:** partner profile's `source_lsp_id` points to the 1StopAksh LSP record; worker attribution points to that partner profile.
- **Period:** India time, start inclusive and end exclusive. Use Monday 00:00 to the next Monday 00:00 for a standard weekly report.
- **Delivery:** CSV download is implemented. Automated email delivery is not configured because the recipient list, delivery channel, and schedule/approval process have not been supplied.

The report depends on the 1StopAksh launch context being carried through partner registration and the worker being registered through that partner's SafeWork account. Manually created accounts with no trusted LSP attribution will not be counted under 1StopAksh.

For the first report, use a period starting on the agreed go-live date. Existing partner records may have been attributed under the earlier, less restrictive LSP onboarding flow and should be reviewed before sharing historical counts.

## Details needed from 1StopAksh

### Identity and launch

1. Confirm the official term and stable unique identifier for an eMitra kiosk operator. Is it the eMitra ID, a 1StopAksh account ID, or a different operator reference?
2. Confirm the production and UAT portal URLs and the exact SafeWork tile location.
3. Confirm the 1StopAksh team can create the HMAC launch URL on its server after authenticating the operator. If not, provide its preferred one-time authorization-code exchange/API specification.
4. Confirm what operator claims can be asserted safely (stable operator ID, eMitra ID, name, district). Avoid mobile/email unless there is a specific need and agreed consent.
5. Provide test kiosk accounts and the expected behavior for disabled, suspended, unknown, and duplicate kiosk IDs.
6. Provide 1StopAksh outbound IP addresses only if its backend must call a SafeWork server endpoint; browser redirects do not use those IPs.

### Weekly reporting

7. Provide the report recipient names/emails or secure delivery destination, plus backup recipients.
8. Confirm report day, timezone, week boundaries, CSV columns, and whether zero-registration kiosks should appear (the current report includes them when their partner profiles are attributed).
9. Confirm whether 1StopAksh needs its own kiosk reference in addition to the Rajasthan eMitra ID. If so, add that claim to the launch contract and persist it as a distinct external operator ID.
10. Confirm report retention, delivery security, and who may access the report.

### Operational agreement

11. Provide technical and operational contacts, support hours, incident escalation, and credential rotation contacts.
12. Agree consent/privacy language and data retention for the user/operator attributes exchanged.
13. Confirm how a reassigned or deactivated kiosk account should affect existing attribution and future report counts.

## SafeWork launch checklist

1. Create or activate `1STOPAKSH` in `/admin/lsps` and securely deliver the generated secret to the 1StopAksh backend team.
2. Configure the production and UAT origins/domains, then test the signed launch and replay rejection.
3. Test an existing partner login, a new partner signup, invalid/expired/reused signatures, and an inactive 1StopAksh kiosk.
4. Register sample workers from at least two kiosk accounts and verify weekly counts and CSV output.
5. Agree the report recipient and delivery policy before automating email. Until then, an admin exports and sends the CSV manually.

## Code locations

- `src/modules/lsp/` — launch parsing, LSP session, partner verification.
- `src/modules/emitra/pages/EmitraOnboardingPage.tsx` — eMitra partner registration and LSP attribution.
- `src/pages/admin/AdminLsps.tsx` — LSP registration and secret management.
- `src/pages/admin/AdminLspWeeklyReport.tsx` — weekly report and CSV export.
- `supabase/migrations/20260729100000_lsp_partners.sql` — existing LSP schema and launch contract.
- `supabase/migrations/20261127130000_lsp_nonce_replay_protection_and_weekly_report.sql` — nonce replay protection and admin reporting RPC.
