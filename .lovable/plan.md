# Admin dashboard aur eMitra partner attribution ka plan

## Confirmed decisions
- Partner count mein **sab registered partner accounts** aayenge, chahe registration incomplete ho. Har partner sirf ek baar count hoga, har session/login nahi.
- 1StopAksh se mobile na mile aur saved mobile bhi na ho toh **mandatory popup** aayega. Successful save ke bina dashboard use nahi hoga; full registration dobara nahi hogi.
- Admin ko Direct / Partner-created worker source, partner details aur har eMitra partner ka worker registration count dikhna chahiye.
- Partner-created worker ki admin onboarding email mein **“New worker registered by emitra partner”** aur basic details honi chahiye.

## Current verified position
- Live records mein 5 partner profiles hain; 4 mein mobile missing hai. Worker profiles mein 74 organic aur 4 eMitra records hain; chaaron eMitra records mein partner reference saved hai. Yeh current baseline hai, display mein hardcode nahi hoga.
- Main dashboard ka Partner network abhi active, pending aur suspended counts dikhata hai. Recent sign-ups mein worker source nahi aata.
- Complete admin worker profile mein registration-source section already hai; usi meaning ko dashboard aur email mein consistent rakhenge.
- Admin onboarding email abhi name, account type, email, phone aur registration time bhejti hai; partner attribution nahi bhejti.
- eMitra dashboard ka welcome abhi account name ka first word use karta hai. 1StopAksh launch operator ka name/mobile return karta hai.

## Implementation order

### 1. Registration counts aur attribution
- Admin dashboard par **Total registered partners** dikhayein; active/approved aur pending status counts alag rahein.
- Worker source summary: Direct, Partner-created aur Source not confirmed. Missing/failed lookup ko Direct na maanein.
- Registration ka matlab created worker account ho, completed KYC ya completed journey nahi. Counts ko clearly label karein.
- Ek worker account sirf ek baar count ho; account aur legacy partner-worker record ko double-count na karein.

### 2. Partner-wise worker table
- Main admin dashboard par table: partner full name, centre name, available partner/eMitra ID, mobile, status, registered workers.
- Zero-worker partners bhi dikhayein. Search, pagination aur worker count sorting dein.
- Total registrations aur selected-period registrations alag labelled hon; period selection existing dashboard ke saath match kare.
- Partner par click karne se uske attributed workers ki filtered list khule; worker par click karne se existing complete profile khule.
- Soft-archived worker account historical registration total mein rahe; current assisted lists ka existing archive exclusion na badle.
- Missing name/mobile ko “Not provided” dikhayein, fabricated details nahi. Failed counts ko zero na dikhayein; retry available ho.

### 3. Mandatory mobile popup
- Successful 1StopAksh session ke baad trusted launch data aur saved partner mobile check karein.
- Usable mobile already available ho toh popup na dikhayein; launch se mila number securely persist karein, taaki future launches bhi repeat popup na karein.
- Dono jagah missing/unusable ho toh mobile entry popup dikhayein. Invalid, blank ya duplicate number par clear error aur retry ho; failed save par popup open rahe.
- Popup ko close/skip karke dashboard use na kar sakein. Refresh, direct dashboard entry aur partner operational entry paths par same rule lage; logout available rahe.
- Number contact information ke roop mein save ho. Sirf entry karne ya provider se aane par OTP-verified mark na karein, aur sign-in identity/account linking na badlein.
- Saved valid mobile par popup dobara na aaye. Ordinary partner registration aur suspended/rejected restrictions unchanged rahein.

### 4. Correct partner name
- 1StopAksh ka valid operator name save karein; existing genuine saved name ko blank/default provider value se overwrite na karein.
- Partner dashboard par full partner name dikhayein; centre aur 1StopAksh company name ko separate labels mein rakhein.
- Admin partner table, worker-source details aur emails mein same identity use karein. Real name absent ho toh explicit fallback, invented person name nahi.

### 5. Onboarding email source aur details
- Pehle worker creation ke sab relevant paths mein verify karein ki email request ke time partner attribution committed aur available hai.
- Existing admin onboarding email enrich karein: worker name, available phone/email, worker reference, readable registration time, Direct / Partner-created source.
- eMitra-created worker ke liye requested message aur partner full name, available centre/ID/mobile include karein.
- Source lookup fail ho toh Organic/Direct notice na bhejein; retryable failure ho. Source genuinely absent ho toh “Source not confirmed”.
- Existing recipient mukultater@safeworkglobal.com, welcome email, secret-protected send aur account-based duplicate protection preserve karein.
- Agar creation timing adjust karni pade toh sirf relevant post-commit trigger path change karein; old registrations replay na karein, email queues/state tables na banayein.

## Technical details
- Lovable Cloud mein existing partner_profiles, profiles aur worker_profiles ke saved records/reference reuse karein; extra contact ya attribution tables nahi.
- Admin aggregate aur paginated partner-worker reads server-side, admin-only RPCs mein rakhein; existing admin role/scope protections preserve karein.
- Mobile save authenticated current partner tak limited ho; server-side normalization, validation aur duplicate checks karein. Source LSP, roles, activation aur verification flags browser se editable na banayein.
- Existing dashboard layout, worker profile, source helper, eMitra launch flow aur transactional email templates reuse karein.
- Zaroori function changes additive migrations se karein; previously merged migration files rewrite na karein. Generated types platform tool se refresh hon.
- Authentication/provider, worker application eligibility, payments, KYC aur partner-assisted session switching unchanged rahenge.

## Verification
- Tests: partner counted once despite repeat login; zero-worker partner visible; worker deduplication; direct/partner/unknown source; archived historical registration preserved.
- Mobile checks: missing number blocks use; invalid/duplicate/save failure keeps popup open; saved/provider number bypasses popup; reload/direct entry cannot bypass mandatory capture; unverified contact stays unverified.
- Name checks: valid provider name saved, repeated launch preserves genuine name, partner name and LSP name remain distinct.
- Email checks: direct and partner-created new workers, source committed before send, required details, retry without duplicate email, no old-account replay. Controlled test delivery ka email log verify karein.
- Desktop/mobile admin checks: real counts, table filtering/sorting/pagination, partner-to-worker profile link, failure/retry states.
- Non-admin access reject ho; partner sirf apna mobile update kar sake. Partner khud jobs apply na kar sake, eligible partner-created worker apply kar sake.
- Final checks ke baad temporary test records clean up karein aur sirf verified outcomes report karein.
