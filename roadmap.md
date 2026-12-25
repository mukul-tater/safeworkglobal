
- [x] Replace and deploy `phone-verified-account` exactly as supplied; verify Active with JWT off.
- [x] Replace and deploy `worker-otp-login` exactly as supplied; verify Active with JWT off.
- [x] Fix the worker sign-in service boot failure and verify login requests reach the handler.
- [x] Restore production journey-step emails with a shared webhook secret, locked helpers, and a new-event test.
- [x] Deploy production signup email OTP function and verify signup endpoint; redeploy phone account function.
- [x] Restore the deleted production UAE public job catalog from the approved existing SQL files and verify counts/categories.
- [ ] Confirm inbox receipt and successful ticket verification for signup email OTP. Blocked: the requested Gmail address hard-bounced and is globally suppressed until 2026-10-22; a working recipient must supply the received code.
- [x] Fix expired Firebase SMS token reuse after the email OTP step and verify worker account creation reaches validation with a fresh token.

## Requested Profile and Job Updates
- [x] Set search branding to SafeWorkGlobal; confirmed homepage title and site-name data. Google refresh requires publishing and recrawling.
- [x] Add persisted male/female/couples options to admin job creation and editing; five rule tests pass and existing admin guards retained. Live admin save walkthrough unavailable with the current worker session.
- [x] Remove expected salary and wage controls from worker onboarding/profile exports without deleting stored data; signed-in profile checked.
- [x] Remove the completed-step Journey job Linked preview; checked signed-in Find jobs review.

## SEO, Google Jobs & AI Search
- [ ] Technical SEO foundation, stable slugs, redirects, canonical host, and crawler rules.
- [ ] Complete public job pages with accurate structured data, status handling, and related jobs.
- [ ] Database-backed landing pages, public employers, resources, and internal linking.
- [ ] Dynamic sitemap architecture with accurate last-modified values.
- [ ] Admin SEO controls, health reporting, and privacy-conscious conversion analytics.
- [ ] Responsive, metadata, structured-data, route protection, and regression verification.

## Selected Security Findings
- [x] Fix only the six named permissive RLS findings and two named storage owner-binding findings; mark only those findings resolved.

## Admin Firebase Account Cleanup
- [x] Release a user's Firebase phone identity before admin account deletion, with Firebase Admin credentials stored securely and the protected function deployed.

## Signup Email Identity Check
- [x] Restore the existing unique-signup migration, match RPC arguments, reload the schema cache, and verify service-only access and safe signup errors.

## SMS Session Recovery
- [x] Preserve pending SMS confirmation on resend failure, reject redirect-only sends, audit all web callers, and verify recovery behavior with simulated Firebase responses and the worker login page.

## Razorpay Saved Job Service Charge
- [x] Enforce saved job charges plus the configured Razorpay percentage, reject missing amounts, preserve service-only completion, deploy and test pricing and recovery (mocked orders; no real payment charged).

## Find Jobs Catalog
- [x] Activate the prepared nanny listing in the live catalog; verified live search, details and Apply now entry. Preserved both 20-question banks.
- [x] Activate Security Guard in UAE at ₹35,400 with three supplied videos and 10 random questions from the existing 20-question bank; browsing/details checked and publishing requested, completion not yet verified.
- [x] Remove Filters from Find Jobs on desktop and phones.
- [x] Audit missing Dubai listings and previous category changes; correct confirmed browsing defects and verify all 20 UAE trade choices against live data on phone and desktop (20 UAE records, including 12 Dubai; no records changed).

## Journey Email Trade Labels
- [x] Confirm the reported worker's application/job linkage; unify journey email trade labels, test the Helper regression (2 passing tests), and deploy the correction without replaying old emails.

## Onboarding Emails
- [x] Deploy KYC submission email trigger; rollback-only production checks confirm submission, duplicate prevention, resubmission and protected email enqueue. Review/approval remains unchanged; actual inbox delivery awaits the next real submission.
- [x] Add and deploy new-account welcome emails and an admin notification per signup, preserving OTP/journey flows; recipient rules passed tests, live preflight returned 200, unauthorized sends returned 401, and helpers remain service-only.
- [ ] Confirm both onboarding emails arrive after a real new signup. Blocked: no new account has registered since activation; inbox receipt cannot be verified without a new signup and recipient confirmation.

- [x] Created Test Center eMitra test login

## 1StopAksh Direct Dashboard Launch
- [x] Let server-verified 1StopAksh partners skip separate SafeWorkGlobal registration and open the eMitra dashboard immediately; keep ordinary incomplete partner registrations unchanged.

## eMitra Add Worker Default
- [x] Deploy 1StopAksh payment delivery trigger, protected sender, admin list/retry and regression tests; ten unit tests, rollback-only trigger/idempotency/exclusion/lease checks, signed-in admin list/refresh/retry and live preflight/401 verified.
- [ ] Verify a real 1StopAksh-onboarded worker payment reaches the external endpoint once. Blocked: external webhook URL/shared secret and real payment/provider session required.
- [x] Show verified registration-free centres in the admin eMitra list; admin RLS unchanged, seven tests pass and production data confirms inclusion. Admin UI walkthrough unavailable with the current partner session.
- [x] Enable Add Worker for non-blocked eMitra partners without requiring registration approval; five tests pass and signed-in dashboard → Add Worker verified. Admin restrictions retained.
- [x] Deploy default pending-centre activation after verified LSP sign-in; existing verified 1StopAksh centre is active with registration untouched. Seven tests pass; dashboard shows the existing compliance agreement, which still requires the partner's consent.

## Admin Contact Address Change
- [x] Replace mukultater@ with mukul@ across site contact/privacy links, employer pages, journey ops emails and contact-enquiry; functions redeployed.
- [x] Point the Contact page partnership section back to mukultater@safeworkglobal.com.
- [ ] mukul@, admin@ and ops@ mailboxes hard-bounce (dead mailbox); only mukultater@ receives mail. Blocked: SafeWorkGlobal must create those mailboxes in Google Workspace before mail can be sent to them.

## Passport and Identity Updates
- [x] Replace contact/notification email with mukultater@ and deploy affected functions; live contact test returned emailed:true (inbox receipt not confirmed).
- [x] Add passport issue date/category with demo guidance; separate from education.
- [x] Remove worker KYC PAN collection and blockers, preserving historical records.
- [x] Add bilingual qualification declaration to all job video examples; Nanny and Security Guard checked.
- [x] Verify rules (15 passing tests), signed-in worker/authorised partner submissions, saved ECR/ECNR details and mobile/desktop layouts.

## eMitra Assisted Worker Job Navigation
- [x] Preserve the selected partner worker on Back from job details; five regression tests and desktop/mobile signed-in browser checks with controlled access fixtures passed, including reload and independent worker return. Real 1StopAksh launch was not replayed; route and ownership guards remain unchanged.

## 1StopAksh Redirect Crash
- [x] Fix the reproduced `/partner/add-worker` crash caused by a removed third document after PAN removal. Browser checks passed for controlled 1StopAksh launch → Add Worker → document notice, reload and mobile declaration continuation; build passed. Authentication and permissions unchanged.
- [ ] Confirm the scheduled Add Worker repair deployment on safeworkglobal.com. The immediate published-site check still served the old crashing version; preview checks passed. Waiting on deployment completion. A real provider session is unavailable, so provider responses are controlled in browser checks.
- [x] Republish requested for safeworkglobal.com; scheduling confirmed, deployment completion not verified. A refreshed security scan found one informational public job-media listing finding and no critical findings.

## Registration and Worker Account Controls
- [x] Format onboarding registration dates in human-readable India time; five email tests passed and email-onboarding redeployed.
- [x] Make worker password reset accessible from the initial sign-in screen; browser checks passed for the dialog, controlled recovery request and invalid-link rejection.
- [x] Add server-enforced creator-only eMitra soft deletion, retaining accounts/uploads and hiding removed workers from centre lists; three action tests passed.
- [x] Verify creator archive/restore, list and journey-access exclusion, account preservation and unrelated-worker rejection in a rolled-back live transaction. Controlled partner UI checks passed for cancel, confirmation, removal, reload and mobile; no real worker was removed.
- [ ] Confirm real password-reset email delivery and successful password change. Waiting on a worker receiving and using a recovery link; checks used a controlled email response.
- [ ] Publish the worker account-control screen changes. Waiting on publishing approval; email function and archive rules are already deployed.

## UAE Marble Recruitment
- [x] Add active Marble Mason and Marble Finisher in Dubai / Sharjah with 30 openings each and ₹35,400 service charge; catalog grew from 37 to 39 and the original 37-row hash is unchanged.
- [x] Keep advertised AED salary and unspecified experience/pay period accurate; 18 tests and real-data desktop/mobile browsing, details, reload and Back to Jobs checks passed. Frontend matching changes need publishing; no application or payment was made.

## Consolidated Admin Management
- [x] Worker full profile shared by Workers and Users, with confirmed registration source and section errors.
- [x] All-status jobs with inline details/charge/question editing and shared-paper confirmation.
- [x] Remove service-charge GST wording without changing payment calculations.
- [x] Rule tests, admin desktop/mobile checks and latest build verification: 40 tests passed; temporary draft job/charge/question saves, shared-paper confirmation, real worker/eMitra source, Users entry, missing-source/section retry, unsaved edits, public charge display and non-admin denial verified. Test jobs/questions/profile/access were removed.

- [x] Correct the existing duplicate custom-field assignment in admin job saving; primary RPC saves passed without errors and admin-only access remained enforced.

## Admin partner attribution and contact
- [x] Add real registered-partner/source counts and paginated partner-worker drilldown; live dashboard showed 5 partners, 74 direct and 4 partner-created workers, with zero-worker partners and full-profile entry.
- [x] Require missing 1StopAksh partner mobile once, preserve genuine operator names and existing auth; signed-in checks covered invalid/duplicate/save failure, reload, generic dashboard and direct Add Worker, plus unverified contact preservation.
- [x] Enrich onboarding admin emails after committed worker attribution, without replaying old accounts; deployed email-onboarding, lsp-sso and phone-verified-account. One controlled partner-created worker email was sent to mukultater@safeworkglobal.com; account idempotency prevented another dispatch on role changes.
- [x] Verify rules, secure access, browser behavior and email delivery: 27 rule tests + 3 read-only integration tests passed; live admin/partner desktop/mobile checks, report-error retry, service-only creation and anonymous/non-admin denial verified. Independent review found no critical/high issues. Temporary fixtures removed. Real 1StopAksh provider launch and end-to-end Firebase SMS signup were not replayed; inbox receipt is not observable from send logs. Screen changes await publishing.

## Test eMitra Partner for Production
- [x] Create a live test eMitra partner login (Test E-Mitra Centre, mobile 9999900002) approved and linked to the 1StopAksh centre with no contact mobile saved.
- [x] Verify sign-in, mandatory mobile popup, invalid/duplicate rejection, save success and reload persistence in the browser; contact mobile reset to empty afterwards.
