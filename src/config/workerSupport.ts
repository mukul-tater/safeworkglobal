/** Worker-facing support contact — used for help links. */
export const WORKER_SUPPORT_EMAIL = "mukultater@safeworkglobal.com";

export function getWorkerSupportMailtoUrl(subject = "SafeWork Global – Worker Help"): string {
  return `mailto:${SAFEWORK_CONTACT.email}?subject=${encodeURIComponent(subject)}`;
}

/** Verified SafeWork Global contact details used on public pages. Do not invent numbers. */
export const SAFEWORK_CONTACT = {
  email: WORKER_SUPPORT_EMAIL,
  officeAddress: "Ward No. 12, Pratap Choraha, Fatehnagar, Udaipur, Rajasthan 313205",
  workingAddress: "Near Ajanta Marble PVT LTD, NH 8, Karjia Ghati, Gunjol, Nathdwara, Rajasthan 313001",
  /** Shown on the public Contact page in place of the registered address. */
  contactOfficeAddressLine:
    "4th Floor, Ozone Arcade, Jupiter Enclave, D1, Hazipur, Sector 104, Noida, Uttar Pradesh, India",
  /** Shown in the site footer in place of the registered and working addresses. */
  vestaOfficeAddresses: [
    "Near Ajanta Marble PVT LTD, NH 8, Karjia Ghati, Gunjol, Nathdwara, Rajasthan 313001",
    "4th Floor, Ozone Arcade, Jupiter Enclave, D1, Hazipur, Sector 104, Noida, Uttar Pradesh, India",
  ],
  brand: "SafeWork Global",
  operatingCompany: "AgriFox Smart Solutions Private Limited",
  founderName: "Mukul Tater",
  founderTitle: "Founder & CEO",
  websiteDisplay: "www.safeworkglobal.com",
  websiteUrl: "https://www.safeworkglobal.com",
  /** Support-center WhatsApp / mobile (India). */
  mobileDigits: "8320111413",
  mobileDisplay: "+91 83201 11413",
  mobileTel: "tel:+918320111413",
  whatsappDisplay: "+91 83201 11413",
  whatsappUrl: "https://wa.me/918320111413",
  /** Digits used for wa.me and tel links, including the country code. */
  whatsappDigits: "918320111413",
  instagramUrl: "https://www.instagram.com/safeworkofficial",
  facebookUrl: "https://www.facebook.com/safeworkglobal",
  linkedinUrl: "https://www.linkedin.com/company/safeworkglobal",
};

/** Partnership enquiries — MEA-registered recruiting agencies and migration organisations. */
export const PARTNERSHIP_CONTACT = {
  email: "mukultater@safeworkglobal.com",
  mailtoUrl: `mailto:mukultater@safeworkglobal.com?subject=${encodeURIComponent(
    "SafeWork Global – Partnership Enquiry",
  )}`,
} as const;

export const SAFEWORK_SOCIAL_LINKS = [
  { label: "Instagram", href: SAFEWORK_CONTACT.instagramUrl },
  { label: "Facebook", href: SAFEWORK_CONTACT.facebookUrl },
  { label: "LinkedIn", href: SAFEWORK_CONTACT.linkedinUrl },
] as const;

/** Licensed overseas recruitment is conducted through this designated partner — not by SafeWork Global. */
export const RECRUITMENT_PARTNER = {
  name: "Vesta Immigration LLP",
  designation: "Registered Recruitment Agent (MEA)",
  rcNo: "B-2069/UP/PART/1000+/5/10331/2023",
} as const;

export function getSafeworkMailtoUrl(subject = "SafeWork Global – Enquiry", body?: string): string {
  const params = new URLSearchParams({ subject });
  if (body) params.set("body", body);
  return `mailto:${SAFEWORK_CONTACT.email}?${params.toString()}`;
}

/** Official Government of India overseas-employment channels (not SafeWork). */
export const MEA_PBSK = {
  name: "MEA Pravasi Bharatiya Sahayata Kendra (PBSK)",
  phoneDisplay: "1800-11-3090",
  phoneTel: "tel:1800113090",
  whatsappDisplay: "+91 74283 21144",
  whatsappUrl: "https://wa.me/917428321144",
  email: "helpline@mea.gov.in",
  overseasPhoneDisplay: "+91-11-2688-5021",
  overseasPhoneTel: "tel:+911126885021",
} as const;

export const EMIGRATE_PORTAL_URL = "https://emigrate.gov.in/";
export const MADAD_PORTAL_URL = "https://www.madad.gov.in/madad/";
