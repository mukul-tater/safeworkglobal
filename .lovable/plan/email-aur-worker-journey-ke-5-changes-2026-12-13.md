# Email aur worker journey ke 5 changes

## Jo verify hua
- Support/privacy notices aur automated email recipients mein abhi bhi `mukul@safeworkglobal.com` hai; partnership section already `mukultater@safeworkglobal.com` use karta hai.
- Passport expiry date pehle se hai; issue date ka field worker profile mein nahi hai.
- Class 10 ka answer abhi ECR/ECNR category automatically set aur save karta hai.
- KYC mein PAN number/photo dikhte hain aur later-stage checks PAN maang sakte hain.
- Skill-proof intro video ka example selected job aur country use karta hai, lekin qualification wala sentence nahi hai.

## 1. Email address replace
- Active support/privacy text, clickable email links, contact enquiries, onboarding admin emails aur journey email recipients mein `mukul@safeworkglobal.com` ko `mukultater@safeworkglobal.com` se replace karna.
- Contact enquiries mein replacement ke baad same address ko do baar email na bhejna.
- Admin login/account, email subject/body aur baaki recipients unchanged rahenge; purane emails dobara nahi bhejne.

## 2. Passport details aur info button
Passport upload section mein yeh fields honge:

```text
Passport Number
Passport Issue Date       Passport Expiry Date
Passport Category:  ( ) ECR  ( ) ECNR   [ⓘ]
Passport First Page       Passport Last Page
```

- Passport diya ja raha ho toh number, issue date, expiry date, category aur dono page uploads complete hone chahiye; existing optional/required passport stage rules preserve karna.
- Issue date future ki nahi ho aur expiry se pehle ho. Existing minimum 6-month expiry rule unchanged rahega.
- Category ke paas chhota accessible info button rahega, jo phone par tap karne se bhi khulega.
- Popup mein clearly labelled **Demo passport — asli document nahi** ka diagram: last page par ECR endorsement ki jagah highlight karna; ECR aur ECNR/Non-ECR ka English/Hindi explanation dena.
- Yeh galat impression nahi dena ki har passport par “ECNR” printed hota hai: modern Indian passport par ECR endorsement na ho toh generally Non-ECR hota hai; unclear document ko review ke liye flag karna, education se guess nahi karna.
- Guidance source: [Passport Seva — Non-ECR documents](https://www.passportindia.gov.in/psp/onlineHtml/NonEcrDocuments), aur [ECR endorsement location explanation](https://www.zurichkotak.com/knowledge-center/travel-insurance/ecnr-in-passport).

## 3. KYC se PAN hatana
- Worker journey KYC form se PAN number, PAN photo upload aur PAN info button remove karna.
- Isi flow ke descriptions, privacy notice aur completed KYC summary se PAN references remove karna.
- Early aur later-stage submission PAN ke bina chale; hidden PAN validation ya incomplete-document gate worker ko na roke.
- Pehle se saved PAN values/files delete ya null nahi karna; partner/business PAN aur unrelated bond requirements ko nahi badalna.
- Aadhaar, selfie, consent aur admin KYC approval unchanged rahenge.

## 4. Har job ke video example mein qualification declaration
Selected job/country wala existing example preserve karke add karna:

**English:** “My name is {name} and I am applying for {jobTitle} in {country}, and I meet all the qualifications of this job.”

**Hindi:** “मेरा नाम {name} है और मैं {country} में {jobTitle} के लिए आवेदन कर रहा/रही हूँ। मैं इस नौकरी की सभी आवश्यक योग्यताएँ पूरी करता/करती हूँ।”

- Upar wali video instruction mein bhi yahi declaration add karna.
- Shared instruction har job ke liye apply ho, sirf Nanny ke liye nahi.
- Yeh user ka video statement hai; isse automatic eligibility approval ya naya checkbox gate nahi banana.

## 5. ECR/ECNR ko education se alag karna
- Class 10 question aur education information rehne dena.
- Uske neeche automatic ECR/ECNR text hatana aur education save se passport category overwrite band karna.
- Class 10 answer ko passport category se derive karna bhi band karna.
- ECR/ECNR passport upload section mein user se poochna aur KYC summary mein wahi selection dikhana; Essentials summary mein category nahi dikhani.
- Existing historical categories mass-reset nahi karna; passport add/edit ke waqt user apni category confirm karega.

## Technical details
- Main changes: `WorkerVerificationPage.tsx`, `verificationService.ts`, `CompletedStepReview.tsx`, passport validation helpers aur relevant email configuration/functions.
- Existing `worker_profiles.passport_expiry`, `ecr_category` aur `ecr_status` reuse karna; issue date ke liye nullable date field add karna, purane records ke liye fabricated dates nahi bharna.
- Passport dates/category ki client aur database-side validation rakhna; existing worker, assigned-partner aur admin access restrictions preserve karna.
- KYC data reload hone par issue date, expiry aur selected category wapas dikhni chahiye.
- Changed email functions deploy karna; auth, OTP, checkout, job catalog aur journey approval sequence ko redesign nahi karna.

## Verification
- Tests: education badalne se passport category na badle; ECR/ECNR selection save/reload ho; PAN absent hone se KYC block na ho; invalid/future issue dates aur invalid date order reject hon; existing expiry rule rahe; new email recipient correct ho.
- Signed-in test worker aur authorised partner ke flow mein passport upload → KYC submit → saved details read-back verify karna, bina kisi real worker ka data badle.
- Desktop/mobile par info popup, removed PAN fields, education section aur do alag jobs ke English/Hindi video instructions check karna.
- Production email test ka provider result report karna; inbox receipt verify kiye bina delivery ka claim nahi karna.

Approval ke baad sirf ye requested changes implement honge; abhi app mein koi change nahi kiya gaya hai.
