import Header from "@/components/Header";
import Footer from "@/components/Footer";
import MobileBottomNav from "@/components/MobileBottomNav";
import SEOHead from "@/components/SEOHead";
import { SAFEWORK_CONTACT } from "@/config/workerSupport";

const requestLink = (subject: string) =>
  `/privacy/request?type=${encodeURIComponent(subject)}`;

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-background has-mobile-nav">
      <SEOHead title="Privacy Policy | SafeWork Global" description="How SafeWork Global collects and uses personal data and how to exercise your privacy rights." />
      <Header />
      <main className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl">
        <h1 className="text-3xl sm:text-4xl font-bold font-heading text-foreground mb-2">Privacy Notice</h1>
        <p className="text-muted-foreground mb-10 text-sm">Effective date: 29 November 2026</p>
        <div className="prose prose-neutral dark:prose-invert max-w-none space-y-8 text-foreground/90">
          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Who is responsible for your data?</h2>
            <p>SafeWork Global is a service operated by {SAFEWORK_CONTACT.operatingCompany} (“SafeWork”, “we”, “us”). We decide why and how personal data is processed for this service. Contact our privacy/grievance channel at <a href={`mailto:${SAFEWORK_CONTACT.email}`} className="text-primary underline">{SAFEWORK_CONTACT.email}</a> or {SAFEWORK_CONTACT.mobileDisplay}. We aim to resolve privacy grievances within 30 days and will respond within any shorter period required by law. In all cases, we will respond within the period required by applicable law, which may allow up to 90 days for a grievance.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Data we collect and why</h2>
            <p>Depending on the service you use, we collect the following data for the stated purposes:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li><strong>Account and contact data</strong> (name, phone, email, login and verification records): create and secure accounts, communicate with you, and provide support.</li>
              <li><strong>Worker profile and application data</strong> (location, skills, work history, education, preferences, resume, photos, job applications and journey progress): create your profile, assess eligibility, match you to jobs, and share application information with employers you apply to and the recruitment/placement partners supporting that application.</li>
              <li><strong>Identity and verification data</strong> (government ID details and images, passport/PAN/Aadhaar details where supplied, selfie, verification outcomes): confirm identity, assess eligibility, prevent fraud, and complete recruitment, placement, immigration or legal processes. Access is limited to staff and verification or placement providers who need it for those purposes.</li>
              <li><strong>Employer data</strong> (contact, company, job and hiring information): operate employer accounts, publish jobs and manage applications.</li>
              <li><strong>Partner data</strong> (owner and centre details, contact information, business/identity documents, declarations and payout details): verify and administer partner accounts, attribute referrals, calculate payouts and prevent misuse.</li>
              <li><strong>Payment and transaction records</strong> (amounts, status, provider reference and invoices; card/bank credentials are handled by payment providers): collect service charges, reconcile payments, issue refunds and maintain financial records.</li>
              <li><strong>Service and device data</strong> (security logs, device/browser information, pages and actions): operate the service, troubleshoot, protect accounts and detect abuse.</li>
            </ul>
            <p>We ask for information in context and explain when it is required. If required information is not provided, we may be unable to provide the related verification, application, partner or payment service.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Sharing and transfers</h2>
            <p>We share only data needed for the purpose: with an employer for a job you apply to; with our designated recruitment/placement and verification providers for the relevant process; with hosting, communication and payment providers acting on our instructions; and with public authorities where law or a valid process requires it. We do not permit service providers to use your data for their own unrelated purposes. Some providers or employers may process data outside India; we apply safeguards and follow transfer restrictions that apply under Indian law.</p>
            <p>For a partner referral arrangement, we intend to share only the partner identifier and aggregate referral/registration counts unless the service needs specific candidate data and the notice shown to you explains that use. We will identify the partner and the data shared at the relevant collection point before enabling that data flow.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Retention and security</h2>
            <p>We keep personal data only while it is needed for the purpose for which it was collected, to provide an active service, or to meet a legal record-keeping requirement. When the purpose ends and no legal retention requirement applies, we will erase the data or make it non-identifying. Some financial, recruitment and dispute records may need to be retained for legally prescribed periods. We are establishing a retention schedule for each data category; contact us to ask about the applicable period for your records.</p>
            <p>We use access controls and technical safeguards intended to protect data. No online service can promise absolute security. If a personal data breach occurs, we will take steps to contain and investigate it and notify affected people and authorities as required by applicable law.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Browser storage and site visits</h2>
            <p>We use essential browser storage for sign-in and verification state, language preferences, temporary application progress and partner-session continuity. A partner launch cookie is used where needed to preserve a referral session. We also count site visits once per browser session and store aggregate daily totals rather than a per-visitor visit record for that counter. Clearing browser storage may sign you out or remove saved progress.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Your rights and requests</h2>
            <p>You may request access to a summary of your personal data and processing, correction or completion of inaccurate data, erasure where retention is no longer required, and withdrawal of consent where processing relies on consent. You may raise a grievance with us and nominate an individual to exercise your rights as permitted by law. Withdrawing consent does not affect processing already carried out and may mean we cannot continue a service that depends on that data. We may verify your identity before acting.</p>
            <ul className="list-disc pl-6 space-y-1">
              <li><a className="text-primary underline" href={requestLink("access")}>Request access</a></li>
              <li><a className="text-primary underline" href={requestLink("correction")}>Request correction or completion</a></li>
              <li><a className="text-primary underline" href={requestLink("erasure")}>Request erasure</a></li>
              <li><a className="text-primary underline" href={requestLink("withdraw_consent")}>Withdraw consent</a></li>
              <li><a className="text-primary underline" href={requestLink("grievance")}>Raise a privacy grievance</a></li>
              <li><a className="text-primary underline" href={requestLink("nomination")}>Nominate someone to exercise your rights</a></li>
            </ul>
            <p>Sign in to submit and track a request. If you cannot access your account, contact <a href={`mailto:${SAFEWORK_CONTACT.email}?subject=Privacy%20request`} className="text-primary underline">{SAFEWORK_CONTACT.email}</a>; we will verify your identity before handling the request. Do not email identity-document images or passwords. You may also complain to the Data Protection Board of India through the process it makes available.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Children</h2>
            <p>Our recruitment and partner services are intended for people aged 18 and older. If you are under 18, do not create an account or submit personal data. Contact us if you believe a child’s data has been submitted so we can review it.</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold font-heading text-foreground">Changes and contact</h2>
            <p>We will publish material changes here and update the effective date. For privacy questions or requests, write to <a href={`mailto:${SAFEWORK_CONTACT.email}`} className="text-primary underline">{SAFEWORK_CONTACT.email}</a>. Address: {SAFEWORK_CONTACT.officeAddress}.</p>
          </section>
        </div>
      </main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
}
