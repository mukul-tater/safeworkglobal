# Project Architecture Rules
- eMitra worker removal uses creator-validated archive markers, not account or storage deletion; assisted lists and journey access exclude those markers while independent worker access remains intact.
- Render pre-journey document notices from the configured items, never fixed array positions, so document removal cannot crash worker or partner onboarding.
- Journey job detail links carry an allowlisted return path from WorkerKioskContext, so partners return to the same assisted worker and existing route authorization remains authoritative.
- 1StopAksh payment reporting originates from committed paid transitions, uses stored payment amounts and unique payment references, and exposes admin-only list/retry RPCs; private sender leases prevent concurrent delivery without changing checkout.
- The admin eMitra list includes submitted or server-verified LSP profiles, so registration-free launches remain visible without fabricating submission dates; existing admin RLS remains authoritative.
- Verified LSP sign-in activates pending centres server-side with a conditional status update, so default activation cannot override concurrent admin suspension or rejection and does not fabricate KYC or registration completion.
- Resolve eMitra Add Worker access through the shared status/permission helper rather than approval status, so registration bypass does not leave worker creation disabled and admin restrictions remain intact.
- Preview mobile sign-in uses portal-specific dev accounts only when they exist, otherwise normal account lookup and server-side email resolution apply, so real partner accounts remain usable in preview.
- KYC submission notifications originate from committed worker-profile status transitions, independently of journey stage changes, so awaiting admin review still triggers email without approving identity.
- Admin job applicant groups share a validated configuration field saved by the existing admin job RPCs; unspecified jobs remain unset and application eligibility is unchanged.
- Search brand metadata is centralized in the SEO constants with matching crawlable homepage WebSite data, so page titles and search site-name signals stay consistent.
- Worker profile forms and exports omit expected-pay fields while preserving historical stored values, so profile edits cannot erase old records.

- Admin user deletion must release the target's Firebase phone identity server-side before removing storage or database records, so failed Firebase cleanup cannot leave a partially deleted account.
- Signup identity checks must run through service-role functions with explicit RPC arguments and safe client errors, so browser clients cannot access cross-account uniqueness queries.
- Firebase SMS send failures must clear only the verifier and preserve pending confirmation; redirect-only sends must reject, so callers advance only after an SMS session exists.
- Assessment checkout must price the journey job server-side and persist the charged total; verification and recovery must use that stored total, never recompute from mutable job prices or default charges.
- Find Jobs resolves specific UAE trade keys, including Security Guard, independently of broad stored SEO/admin categories, so category backfills cannot make active listings unreachable.
- Journey email trade labels prefer the applied job title over the stored quiz skill bucket, so stage and assessment emails cannot misrepresent the selected job.
- New-account emails read committed role and source records with account-based idempotency; assisted creation commits attribution in the service-only wrapper before queued emails run, so no direct-source notice races partner attachment; never add email queues or email-state tables.
- Worker journey passport category is explicitly collected with passport evidence, independently of education; PAN is omitted from new KYC writes so historical identity data is preserved.

- Admin Workers and Users share the same worker-ID-keyed full-profile view, so contact, source, records and media do not diverge between entry points.
- Consolidated admin job editing reuses the existing job and quiz editors; resolve papers like the worker journey and confirm shared-paper impact before writes, so management does not create independent test banks accidentally.
- Job-application eligibility is decided in one place, the `worker_can_apply_to_jobs` database function, which requires the applicant to hold the worker role and no partner/employer/admin/agent/interviewer role; application RPCs and RLS policies must keep calling it rather than adding parallel role checks, so no apply path can drift.
- Admin access is granted only by a super admin through `admin_grant_admin` to an existing confirmed account; no signup trigger, email allow-list or public admin sign-up may assign the admin role.
- Admin scopes (`admin_scopes`) only narrow the existing admin role, and an admin with no row is a super admin; enforce them on the server (deleting users is checked in `admin-release-firebase-phone` before any cleanup and again in `admin_delete_user`, fees and admin changes to money, journey, partner, job and support tables by `enforce_admin_scope` triggers, other people's messages by restrictive policy; `admin_grant_admin` never changes an existing admin), and use the UI only to hide what the server refuses.
- Admin status changes are recorded in `admin_actions` by database triggers that never block the change; don't add client-side inserts that duplicate a status change the trigger already records.
- Dashboard queue counts and Work queue tabs share one definition (`src/lib/adminQueues.ts`, mirrored in `admin_dashboard_summary`); a count that fails to load is null and shown as unknown, never as 0.
- Admin lists page on the server with exact counts, and admin analytics aggregate in admin-only RPCs; revenue figures use the stored amounts of paid `worker_assessment_payments`, never the unused `payments` table.

- Partner registration analytics count unique accounts and aggregate worker attribution server-side with operations-scope checks; historical registration totals include archived accounts to avoid erasing recruitment history.
- Verified LSP partners capture missing contact mobile through the shared operational gate and own-user RPC; contact capture never changes authentication or verification flags, so registration-free sign-in stays intact.
