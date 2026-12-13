# DPDP readiness and operating checklist

**Scope:** SafeWork Global, operated by AgriFox Smart Solutions Private Limited. This is an engineering and operations checklist, not a legal opinion. Review it with Indian privacy counsel before treating the service as compliant.

## Implemented in this change

- Replaced the generic privacy page with an India-focused notice describing main data classes, purposes, recipients, user requests, security and retention principles.
- Added an authenticated request form and user history for access, correction/completion, erasure, consent withdrawal, grievances and nomination, plus an admin review queue with status and response summary. Users who cannot sign in can still use the published email channel.
- Added contextual worker profile and identity notices before profile/KYC submission, plus notice version, acceptance time and authenticated recorder account (including assisted onboarding) in the worker profile.
- Added partner, E-Mitra and legacy partner onboarding notices describing collected data and purposes, with a privacy request link; onboarding acceptance stores notice version and timestamp.

The database migrations `20261129100000_add_kyc_consent_notice_version.sql` and `20261129110000_privacy_request_intake.sql` must be applied before deploying the UI changes.

## Required before claiming operational compliance

1. **Approve collection and processing purposes.** Product and counsel should validate every purpose and field in the public and in-product notices against the actual service, including age eligibility, identity verification, overseas placement, employers, the designated recruitment agent and partner payouts.
2. **Approve a retention schedule.** Engineering must implement and periodically verify deletion or de-identification for the data classes below, with legal holds and statutory retention separated. Do not keep a category indefinitely under a generic “business purposes” label. Rule 6 requires security logs and personal data for one year for the stated security purposes; other applicable laws may require additional records.
3. **Run the rights/grievance queue and mailbox.** Assign a named role and backup to `mukultater@safeworkglobal.com`; check the admin queue each working day, meet the published 30-day grievance target, verify requester identity proportionately, log request and response dates, and route corrections/erasures/withdrawals to every system that holds the data. Do not place identity documents in ordinary email. Add a secure request channel if email is not adequate for the volume or sensitivity.
4. **Approve processors and contracts.** Maintain the real inventory of hosting, authentication, SMS, analytics, email, payments, verification and recruitment processors; document each region, data category, purpose, retention and security terms. Confirm cross-border transfers against current government restrictions.
5. **Operate breach response.** Maintain an on-call owner, incident log, containment steps and affected-person contact plan. Under Rule 7, affected people are to be notified without delay; the Board is to be notified without delay, with detailed information within 72 hours (or a longer period allowed by the Board). Record decision-making and delivery evidence.
6. **Record notice/consent versions consistently.** The KYC flow stores a notice version and timestamp. Extend this evidence to signup, partner/employer onboarding, later-purpose consent and withdrawals where consent is the chosen basis. Avoid treating a general terms checkbox as consent for unrelated purposes.
7. **Minimise identity data.** Review whether full Aadhaar numbers and front/back images are necessary for each workflow, restrict storage and admin access, and define deletion of raw document files after verification/legal needs end. Mask values in exports and logs.
8. **Enforce adult-only eligibility.** The public notice says these services are for people aged 18+. The product does not yet consistently screen age across email, OAuth, phone and assisted-partner signup. Add a proportionate age gate and a process to stop/review data submitted for a child; do not collect parental data unless the business intends to support child users and counsel approves that flow.
9. **Review the 1StopAksh integration before launch.** Agree which party is responsible for each processing purpose, the verification fields exchanged, security and incident contacts, retention/deletion, and rights routing. Prefer a short-lived signed partner assertion and aggregate weekly counts; do not send candidate identities in the report unless a documented purpose and notice require it.

For account-level erasure, the current admin deletion path is in `src/services/AdminService.ts` and `supabase/migrations/20260825120000_admin_delete_user_full.sql`; it releases the Firebase phone identity before removing records. The privacy queue does not automatically invoke account deletion. An admin must first verify the requester and legal-retention exceptions, then select the appropriate account-level or targeted action and record the result in the request. Financial or statutory records must not be removed just to close a request.

### Vendor inventory inferred from repository code (deployment confirmation required)

| Service | Code evidence | Processing purpose | Still to confirm |
| --- | --- | --- | --- |
| Supabase | `src/integrations/supabase/client.ts`, Edge Functions | Authentication, database, file storage, APIs | Production project/region, backups, subprocessors, retention, DPA |
| Firebase | `src/lib/firebase.ts`, `_shared/firebasePhone.ts` | Phone OTP and phone identity administration | Firebase project/region, SMS provider routing, retention, DPA |
| Google | OAuth helper and Google login components | Authentication | Production OAuth configuration, user data fields, regions/terms |
| Razorpay | `supabase/functions/razorpay-*` | Payment processing | Account/settlement configuration, transaction retention, DPA |
| Resend | `supabase/functions/send-notification/index.ts` | Transactional email when configured | Confirm production use, regions, DPA, delivery log retention |
| YouTube | Job/training video URLs and embeds | Display third-party video content | Whether embeds set cookies or transfer identifiers and the applicable notice/controls |

This is a source-code inventory, not proof that each integration is active in production or a complete list of processors. The service owner must validate it against production settings and contracts.

## Retention schedule to approve and implement

The triggers below are proposed control points, not approved legal durations. The business owner and counsel must set the retention period for each category and identify statutory exceptions before engineering configures automated deletion.

| Data category | Proposed retention trigger | Period to approve | Deletion / exception owner |
| --- | --- | --- | --- |
| Account and contact data | Account closure or end of service purpose | Needs legal/product approval | Identity / account owner |
| Worker profile, applications and journey | Application or placement purpose ends | Needs legal/product approval | Worker operations |
| KYC identifiers and uploaded ID images | Verification and placement need ends | Needs legal/product approval | KYC operations |
| Partner identity and business documents | Partner relationship ends | Needs legal/product approval | Partner operations |
| Payment, invoices and payout records | Transaction completed | Statutory period to confirm | Finance |
| Support and grievance records | Case closed | Needs legal/product approval | Privacy/grievance owner |
| Security and access logs | Each processing/security event | At least one year where Rule 6 applies; verify scope and lawful extensions | Security owner |
| Backups and derived copies | Source record deletion | Needs technical and legal approval | Engineering |

Deletion must include storage objects, replicas, exports, search indexes and processor copies where applicable. Document exceptions, legal holds, and backup expiry behavior.

## Rules timing

The DPDP Rules, 2025 were published on 13 November 2025. Rules 1, 2 and 17–21 commenced on publication; Rule 4 is scheduled one year after publication; Rules 3, 5–16, 22 and 23 are scheduled eighteen months after publication. Confirm the Act's corresponding commencement notifications and any later amendments with counsel.
