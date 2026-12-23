# Admin jobs aur worker details ka plan

## 1. Worker listing se full profile
- Admin worker listing mein worker ke naam ya View Details par click karne se ek hi full-details view khulega.
- Usi view mein available personal/contact details, registration date, education, experience, skills, KYC aur passport details, uploaded documents/photos/videos, applications, selected job, journey progress, interview/assessment results, payments aur change history alag sections mein dikhayenge.
- Missing information ko “Not provided” aur failed loading ko clear error/retry ke saath dikhayenge; failed request ko empty profile nahi batayenge.
- Registration source clearly “Organic”, “Partner-created” ya “Source not confirmed” hoga. Partner-created worker ke saath recorded partner/centre name, partner code aur eMitra ID jahan available ho dikhayenge.
- Missing source ya failed partner lookup ko Organic nahi maanenge. Recorded partner reference hone par naam unavailable ho toh bhi partner-created identity preserve hogi.
- Admin Users ke worker Details aur worker listing dono same full-profile view use karenge, taaki do jagah alag information na dikhe.
- Existing access, worker accounts aur partner soft-delete rules nahi badlenge.

## 2. Saari jobs ek jagah, editing bhi wahin
- Existing admin jobs screen ko consolidated management screen banayenge: har status ki job, search aur status/country filters ke saath.
- Har job ke liye title, country/location, status, saved service charge aur associated test paper/question summary dikhega.
- Job select karne par usi screen mein Job Details, Service Charge aur Questions & Answers sections khulenge.
- Job details aur service charge edit/save ho sakenge; questions, English/Hindi text, options aur correct answer bhi wahin view/edit/save honge.
- Existing test controls reuse honge. Sirf editor kholne se questions create, publish ya replace nahi honge.
- Shared test paper use karne wali jobs ke liye clearly batayenge ki edits un sab jobs par apply honge; save se pehle affected jobs dikha kar confirmation lenge. Is scope mein har job ka naya independent paper nahi banayenge.
- Missing question bank ko clearly batayenge; naya content invent nahi karenge. Existing bundled fallback questions ko saved questions se alag pehchaan denge.
- Unsaved changes, saving state, save success aur failed-save errors clearly dikhayenge.

## 3. Service charge se GST wording remove
- Public listings/details, comparison, worker views aur admin job screens mein service charge ke saath “+GST”, “+ 18% GST” ya equivalent wording remove karenge.
- Saved amounts, payment calculations aur configured gateway fees nahi badlenge. ₹35,400 charge ₹35,400 hi rahega.
- Yeh sirf service-charge display change hai; unrelated tax settings ya legal text nahi badlenge.

## Technical details
- Current code mein admin jobs aur quiz management separate screens hain. JobVerification all-status jobs read karta hai; quiz CMS active jobs ko test paper ke hisaab se group karta hai. Consolidated list mein job rows collapse nahi honge.
- Existing job-edit controls, AdminService saves aur quizCmsService ka paper resolver/editor reuse karenge. Questions aur correct answers admin-only rahenge.
- Current AdminWorkers detail view contact/application/change information dikhata hai; UserManagement mein worker media ka separate view hai. Dono ke liye shared, section-based worker detail loader/view use karenge.
- Implementation ka pehla verification step: live source values, partner relationships, complete worker record relationships, admin read/write permissions aur worker quiz selection confirm karna. Schema dekhkar runtime permissions ya source values assume nahi karenge.
- Full profile ki requests worker ID se keyed hongi; worker switch karne par stale results nahi dikhenge. Section-specific errors aur retry honge.
- Existing jobServiceCharge formatter GST suffix add karta hai; display callers ko plain INR formatter par align karenge, calculation helpers unchanged rahenge.
- Is plan mein nayi tables ya schema changes proposed nahi hain. Verification mein zaroori gap mile toh sirf request ke liye required change consider hoga.

## Verification
- Organic, partner-created, missing-source aur missing-partner-name cases ke tests.
- Worker listing aur Users se same worker ke full details, documents/media aur section errors verify karna; worker switch par stale details nahi aani chahiye.
- Active aur non-active jobs consolidated list mein verify karna.
- Job charge aur question/correct-answer edits save, reload aur worker test selection mein verify karna; shared-paper impact aur non-admin access denial check karna.
- Public jobs, worker aur admin service-charge displays mein GST wording absent verify karna; payment amounts/calculations unchanged hone ke regression tests.
- Desktop/mobile checks aur latest build checks complete karna.
