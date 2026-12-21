import { benefitCatalogItem, getBenefitCatalog, jobBenefitInfo, listPublicJobBenefits } from '@/lib/jobBenefits';
import { annotateEuropePayDescription, formatJobSalaryAedAndInr } from '@/lib/jobSalaryUtils';

/** Categories we currently list under UAE on Find jobs / Choose a job. */
export const UAE_LISTED_JOBS = [
  'Electrician',
  'Welder',
  'MIG Welder',
  'TIG Welder',
  'Plumber',
  'Shuttering Carpenter',
  'Mason (tiles/marble)',
  'Mason (bricks/plaster)',
  'Construction Labour/Helper',
  'Pipe Fitter',
  'Furniture Carpenter - Finishing, All Rounder',
  'Steel Fixer',
  'AC Technician',
  'Warehouse Helper',
  'Cleaner (Male)',
  'Cleaner (Female)',
  'Scaffolder',
  'Painter',
  'Aluminium Fixer/Fabricator',
  'Delivery',
  'Nanny / House Maid',
] as const;

export type UaeListedJob = (typeof UAE_LISTED_JOBS)[number];

/** Card title: English / Hindi, shown next to each other on Find jobs. */
export const UAE_LISTED_JOB_LABELS: Record<UaeListedJob, { en: string; hi: string }> = {
  Electrician: { en: 'Electrician', hi: 'इलेक्ट्रीशियन' },
  Welder: { en: 'Welder', hi: 'वेल्डर' },
  'MIG Welder': { en: 'MIG Welder', hi: 'MIG वेल्डर' },
  'TIG Welder': { en: 'TIG Welder', hi: 'TIG वेल्डर' },
  Plumber: { en: 'Plumber', hi: 'प्लंबर' },
  'Shuttering Carpenter': { en: 'Shuttering Carpenter', hi: 'शटरिंग (साँचा बढ़ई)' },
  'Mason (tiles/marble)': { en: 'Mason (Raj Mistri / Tiles / Marble)', hi: 'राजमिस्त्री (टाइल्स एंड मार्बल)' },
  'Mason (bricks/plaster)': { en: 'Mason (Bricks / Plaster)', hi: 'ईंट प्लास्टर राजमिस्त्री' },
  'Construction Labour/Helper': { en: 'Construction Labour', hi: 'कंस्ट्रक्शन लेबर / हेल्पर' },
  'Pipe Fitter': { en: 'GI Steel Pipe Fitter', hi: 'GI स्टील पाइप फिटर' },
  'Furniture Carpenter - Finishing, All Rounder': {
    en: 'Furniture Carpenter',
    hi: 'फर्नीचर कारपेंटर',
  },
  'Steel Fixer': { en: 'Steel Fixer', hi: 'सरिया बांधने वाला' },
  'AC Technician': { en: 'AC Technician', hi: 'एसी मिस्त्री' },
  'Warehouse Helper': { en: 'Warehouse Helper', hi: 'वेयरहाउस हेल्पर' },
  'Cleaner (Male)': { en: 'Cleaner (Male)', hi: 'क्लीनर (सफाई वाला)' },
  'Cleaner (Female)': { en: 'Cleaner (Female)', hi: 'क्लीनर (सफाई वाली)' },
  Scaffolder: { en: 'Scaffolder', hi: 'पाड़ बाँधने वाला / मचान बनाने वाला' },
  Painter: { en: 'Painter', hi: 'पेंटर' },
  'Aluminium Fixer/Fabricator': { en: 'Aluminium Fixer', hi: 'एल्युमिनियम फिक्सर' },
  Delivery: { en: 'Bike delivery persons (Food and Parcel)', hi: 'बाइक डिलीवरी (खाना और पार्सल)' },
  'Nanny / House Maid': { en: 'Nanny / House Maid', hi: 'नैनी / हाउस मेड' },
};

/**
 * Work the worker should be shown doing in skill-proof photos/videos.
 * Fits “doing {phrase}” / “{phrase} करते हुए” — welding for a welder, painting for a painter.
 */
export const UAE_LISTED_JOB_WORK: Record<UaeListedJob, string> = {
  Electrician: 'electrical work',
  Welder: 'welding',
  'MIG Welder': 'MIG welding',
  'TIG Welder': 'TIG welding',
  Plumber: 'plumbing',
  'Shuttering Carpenter': 'shuttering',
  'Mason (tiles/marble)': 'tile and marble work',
  'Mason (bricks/plaster)': 'brick and plaster work',
  'Construction Labour/Helper': 'construction work',
  'Pipe Fitter': 'pipe fitting',
  'Furniture Carpenter - Finishing, All Rounder': 'furniture work',
  'Steel Fixer': 'steel fixing',
  'AC Technician': 'AC work',
  'Warehouse Helper': 'warehouse work',
  'Cleaner (Male)': 'cleaning',
  'Cleaner (Female)': 'cleaning',
  Scaffolder: 'scaffolding',
  Painter: 'painting',
  'Aluminium Fixer/Fabricator': 'aluminium fitting',
  Delivery: 'bike delivery',
  'Nanny / House Maid': 'housekeeping and child care',
};

export const UAE_LISTED_JOB_MATCHERS: Array<{ job: UaeListedJob; needles: string[] }> = [
  { job: 'Nanny / House Maid', needles: ['nanny / house maid', 'nanny/ house maid', 'nanny/house maid', 'nanny/housemaid', 'nanny / housemaid', 'house maid', 'housemaid', 'nanny', 'maid cc', 'house help', 'maid'] },
  { job: 'Delivery', needles: ['bike rider', 'delivery rider', 'bike delivery', 'delivery boy'] },
  { job: 'Aluminium Fixer/Fabricator', needles: ['aluminium fixer', 'aluminum fixer', 'aluminium fabricator', 'aluminum fabricator', 'glazing fabricator'] },
  { job: 'Shuttering Carpenter', needles: ['shuttering carpenter', 'shuttering', 'formwork carpenter', 's. carpenter'] },
  { job: 'MIG Welder', needles: ['mig welder', 'mig welding', 'mag welder'] },
  { job: 'TIG Welder', needles: ['tig welder', 'tig welding'] },
  { job: 'Mason (bricks/plaster)', needles: ['mason (bricks/plaster)', 'bricks/plaster', 'brick mason', 'plaster mason', 'block & plaster', 'block plaster', 'brick and plaster'] },
  { job: 'Mason (tiles/marble)', needles: ['mason (tiles/marble)', 'tiles/marble', 'tile mason', 'tile fixer', 'marble mason', 'marble finisher', 'granite mason', 'marble / granite', 'marble/granite'] },
  { job: 'Cleaner (Female)', needles: ['cleaner (female)', 'female cleaner', 'lady cleaner'] },
  { job: 'Cleaner (Male)', needles: ['cleaner (male)', 'male cleaner', 'cleaner', 'housekeeping', 'janitor'] },
  { job: 'Warehouse Helper', needles: ['warehouse helper', 'supermarket helper', 'warehouse/supermarket', 'general labour - warehouse', 'warehouse'] },
  { job: 'Construction Labour/Helper', needles: ['construction labour', 'construction labor', 'construction helper', 'civil helper', 'civil labour', 'civil labor', 'mechanical helper', 'general helper'] },
  { job: 'Pipe Fitter', needles: ['pipe fitter', 'pipefitter'] },
  { job: 'Steel Fixer', needles: ['steel fixer', 'rebar fixer'] },
  { job: 'AC Technician', needles: ['ac technician', 'air conditioning technician', 'air conditioner technician', 'hvac technician'] },
  { job: 'Scaffolder', needles: ['scaffolder', 'scaffolding'] },
  { job: 'Painter', needles: ['painter', 'painting'] },
  { job: 'Furniture Carpenter - Finishing, All Rounder', needles: ['furniture carpenter', 'finishing, all rounder', 'finishing all rounder', 'finishing carpenter', 'pop / gypsum', 'pop/gypsum', 'gypsum carpenter', 'pop carpenter'] },
  { job: 'Electrician', needles: ['electrician', 'electrical'] },
  { job: 'Plumber', needles: ['plumber', 'plumbing'] },
  { job: 'Welder', needles: ['welder', 'welding'] },
  { job: 'Mason (tiles/marble)', needles: ['mason'] },
  { job: 'Construction Labour/Helper', needles: ['helper', 'labour', 'labor'] },
];

/** UAE trade copy applies to UAE listings. Other countries keep their own title, pay and duties. */
function usesUaeListingTemplate(country?: string | null): boolean {
  if (country == null) return true;
  const value = country.trim().toLowerCase();
  if (!value) return true;
  return value === 'uae';
}

/** Map a job title/description onto the UAE listed trades. Exact title, then specific needles. */
export function inferUaeListedJob(
  title: string,
  description = '',
  country?: string | null,
  applicantType?: string | null,
): UaeListedJob | null {
  if (!usesUaeListingTemplate(country)) return null;
  const titleLower = title.toLowerCase().trim();
  const exact = UAE_LISTED_JOBS.find((job) => job.toLowerCase() === titleLower);
  if (exact) return exact;

  const appType = applicantType?.toLowerCase().trim();
  if (appType === 'female' && (titleLower.includes('cleaner') || description.toLowerCase().includes('cleaner'))) {
    return 'Cleaner (Female)';
  }
  if (appType === 'male' && (titleLower.includes('cleaner') || description.toLowerCase().includes('cleaner'))) {
    return 'Cleaner (Male)';
  }

  const titleMatch = UAE_LISTED_JOB_MATCHERS.find(({ needles }) =>
    needles.some((needle) => titleLower.includes(needle)),
  );
  if (titleMatch) return titleMatch.job;

  const haystack = `${title} ${description}`.toLowerCase();
  const match = UAE_LISTED_JOB_MATCHERS.find(({ needles }) => needles.some((needle) => haystack.includes(needle)));
  return match?.job ?? null;
}

/** Public English name for a listed trade key (internal ids stay unchanged). */
export function listedJobDisplayName(job: string): string {
  return job in UAE_LISTED_JOB_LABELS ? UAE_LISTED_JOB_LABELS[job as UaeListedJob].en : job;
}

export type PublicListingOptions = {
  /** Saved title, description, duties, benefits and pay replace the trade template. */
  useSavedCopy?: boolean;
  benefitsHi?: string | null;
};

export function listingOptions(job: {
  use_saved_copy?: boolean | null;
  benefits_hi?: string | null;
}): PublicListingOptions {
  return {
    useSavedCopy: Boolean(job.use_saved_copy),
    benefitsHi: typeof job.benefits_hi === 'string' ? job.benefits_hi : null,
  };
}

/** Hindi name saved on the job, otherwise the trade catalog label. */
export function publicJobHindiTitle(
  title: string,
  description = '',
  country?: string | null,
  titleHi?: string | null,
  applicantType?: string | null,
): string | null {
  const custom = titleHi?.trim();
  if (custom) return custom;
  const listed = inferUaeListedJob(title, description, country, applicantType);
  return listed ? UAE_LISTED_JOB_LABELS[listed].hi : null;
}

/**
 * Public title. An admin edit is shown as saved.
 * A title that is still the internal trade id (Pipe Fitter, Delivery, …)
 * is shown as the display name.
 */
export function getPublicJobTitle(
  title: string,
  _description = '',
  _country?: string | null,
  _options?: PublicListingOptions,
  applicantType?: string | null,
): string {
  const saved = title.trim();
  if (!saved) return title;
  const exact = UAE_LISTED_JOBS.find((job) => job.toLowerCase() === saved.toLowerCase());
  if (exact && UAE_LISTED_JOB_LABELS[exact].en !== exact) return UAE_LISTED_JOB_LABELS[exact].en;
  if (saved.toLowerCase() === 'cleaner') {
    const appType = applicantType?.toLowerCase().trim();
    if (appType === 'female') return UAE_LISTED_JOB_LABELS['Cleaner (Female)'].en;
    if (appType === 'male') return UAE_LISTED_JOB_LABELS['Cleaner (Male)'].en;
  }
  return saved;
}

/** Skill chip: internal trade ids use the same display name as the job title. */
export function publicSkillName(skill: string): string {
  const trimmed = skill.trim();
  if (!trimmed) return skill;
  return getPublicJobTitle(trimmed);
}

/** True when an admin hid this listing from Find jobs. */
export function isHiddenPublicJob(
  _title: string,
  _slug?: string | null,
  hiddenFromPublic?: boolean | null,
): boolean {
  return hiddenFromPublic === true;
}

/** True when the listing maps onto a Find-jobs / homepage trade. */
export function isPublicListedJob(
  title: string,
  description = '',
  slug?: string | null,
  country?: string | null,
  hiddenFromPublic?: boolean | null,
): boolean {
  if (isHiddenPublicJob(title, slug, hiddenFromPublic)) return false;
  return inferUaeListedJob(title, description, country) != null;
}

export type ListedJobSalary = {
  salary_min: number | null;
  salary_max: number | null;
  salary_display: string;
};

export function listedSalaryIsMonthly(
  salary: ListedJobSalary | null | undefined,
): salary is ListedJobSalary & { salary_min: number; salary_max: number } {
  return salary != null && salary.salary_min != null && salary.salary_max != null;
}

function inrBand(salary_min: number, salary_max: number): ListedJobSalary {
  return {
    salary_min,
    salary_max,
    salary_display: formatJobSalaryAedAndInr(salary_min, salary_max, 'INR') ?? '',
  };
}

/** Monthly salary for the public UAE listings, shown in AED and INR. */
export const UAE_LISTED_JOB_SALARIES: Record<UaeListedJob, ListedJobSalary> = {
  Electrician: inrBand(35000, 42000),
  Welder: inrBand(39000, 42000),
  'MIG Welder': inrBand(39000, 42000),
  'TIG Welder': inrBand(39000, 42000),
  Plumber: inrBand(35000, 41000),
  'Shuttering Carpenter': inrBand(36000, 42000),
  'Mason (tiles/marble)': inrBand(35000, 41000),
  'Mason (bricks/plaster)': inrBand(35000, 41000),
  'Construction Labour/Helper': inrBand(30000, 32000),
  'Pipe Fitter': inrBand(35000, 41000),
  'Furniture Carpenter - Finishing, All Rounder': inrBand(37000, 41000),
  'Steel Fixer': inrBand(35000, 41000),
  'AC Technician': inrBand(39000, 50000),
  'Warehouse Helper': inrBand(30000, 32000),
  'Cleaner (Male)': inrBand(28000, 32000),
  'Cleaner (Female)': inrBand(28000, 32000),
  Scaffolder: inrBand(36000, 42000),
  Painter: inrBand(36000, 42000),
  'Aluminium Fixer/Fabricator': inrBand(39000, 42000),
  Delivery: {
    salary_min: 78000,
    salary_max: 91000,
    salary_display: 'AED 3,000 – 3,500 (₹78,000 – ₹91,000)',
  },
  'Nanny / House Maid': {
    salary_min: 18400,
    salary_max: 36800,
    salary_display: 'AED 800 – 1,600 (₹18,400 – ₹36,800)',
  },
};

/** UAE trades other than bike delivery. Stored total is ₹30,000 + 18% GST. */
export const UAE_SERVICE_CHARGE_INR = 35400;

/** Dubai bike delivery. Stored total is ₹80,000 + 18% GST. */
export const UAE_DELIVERY_SERVICE_CHARGE_INR = 94400;

/** Every Ukraine listing. Stored total is ₹2,00,000 + 18% GST. */
export const UKRAINE_SERVICE_CHARGE_INR = 236000;

/** Czech Republic listings (country Europe). Stored total is ₹3,00,000 + 18% GST. */
export const EUROPE_SERVICE_CHARGE_INR = 354000;

/** Service charge saved on the job. Missing or invalid amounts are 0. */
export function getPublicJobServiceCharge(
  _title: string,
  _description = '',
  stored?: number | null,
  _country?: string | null,
): number {
  const n = Number(stored);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

export function getPublicJobSalary(
  title: string,
  description = '',
  country?: string | null,
  options?: PublicListingOptions,
) {
  if (options?.useSavedCopy) return null;
  const listed = inferUaeListedJob(title, description, country);
  return listed ? UAE_LISTED_JOB_SALARIES[listed] : null;
}

/** Unique “About the Role” copy on public job pages. */
export const UAE_LISTED_JOB_ABOUT: Record<UaeListedJob, string> = {
  Electrician:
    'UAE sites need electricians for LV wiring, distribution boards, lighting circuits and fault-finding on construction and facilities packages. You will work from drawings and single-line diagrams, terminate DBs/MCBs, and follow LOTO and permit-to-work. Visa sponsorship for shortlisted candidates.',
  Welder:
    'Structural and fabrication welding openings in the UAE for ARC, MIG and TIG work on steel, plates, pipes and supports. You will fit, tack and weld to WPS and drawings, grind joints, and complete visual quality checks with hot-work controls. Visa sponsorship for shortlisted candidates.',
  'MIG Welder':
    'MIG welder openings for UAE fabrication and construction. You will set up MIG/MAG plant, weld structural steel, plates and ducts to WPS, grind between passes and complete visual quality checks with hot-work controls. Visa sponsorship for shortlisted candidates.',
  'TIG Welder':
    'TIG welder openings for UAE pipe, tank and precision fabrication. You will TIG-weld stainless, aluminium or carbon steel, run root and fill passes, keep the gas shield and inspect joints. Visa sponsorship for shortlisted candidates.',
  Plumber:
    'Residential and commercial plumbing packages in the UAE covering PVC, CPVC, PPR and GI supply and drainage. You will fit sanitary ware, pressure-test lines, leak-test stacks and close punch-list items before handover. Visa sponsorship for shortlisted candidates.',
  'Shuttering Carpenter':
    'Formwork / shuttering carpenter openings for UAE high-rise and infrastructure pours. You will erect, align and strike timber, plywood or system formwork to line and level, install props and ties, and coordinate pour sequence with civil and steel-fixer teams. Visa sponsorship for shortlisted candidates.',
  'Mason (tiles/marble)':
    'Tile, marble and granite mason openings for UAE finishing packages. You will set out floors and walls, bed tiles and stone to falls, cut around fittings, grout joints and fix skirting, dado and cladding. Visa sponsorship for shortlisted candidates.',
  'Mason (bricks/plaster)':
    'Brick, block and plaster mason openings for UAE building works. You will lay bricks and blocks to line and level, apply internal and external plaster, mix mortar and keep corners and surfaces within tolerance. Visa sponsorship for shortlisted candidates.',
  'Construction Labour/Helper':
    'Construction labour and helper openings supporting masons, carpenters, steel fixers and site gangs. You will shift materials, mix mortar or concrete, keep the work area tidy and follow supervisor instructions and site HSE. Visa sponsorship for shortlisted candidates.',
  'Pipe Fitter':
    'Pipe fitter openings for UAE mechanical and plumbing packages. You will read isometrics, cut and align CS/GI/SS pipe, install flanges, valves and supports, and assist hydrotest and punch-list close-out with welders and riggers. Visa sponsorship for shortlisted candidates.',
  'Furniture Carpenter - Finishing, All Rounder':
    'Furniture and finishing carpentry openings for UAE interiors. You will build cabinets, wardrobes and wooden joinery, install doors, frames, panelling and fittings, and handle sanding, polish and snag close-out as an all-rounder. Visa sponsorship for shortlisted candidates.',
  'Steel Fixer':
    'Steel fixer openings for UAE high-rise and infrastructure. You will read bar-bending schedules, cut, bend, place and tie reinforcement for slabs, beams, columns and walls, and keep cover, laps and chairs as specified. Visa sponsorship for shortlisted candidates.',
  'AC Technician':
    'AC technician openings for UAE facilities and residential packages. You will install, service and repair split, window and package units, run copper and drain lines, vacuum and charge circuits, and diagnose cooling faults. Visa sponsorship for shortlisted candidates.',
  'Warehouse Helper':
    'Warehouse helper openings for UAE warehouses and stores. You will load, unload, pick, pack, stack and replenish stock, keep aisles and docks clear, and help with receiving and simple inventory counts. Visa sponsorship for shortlisted candidates.',
  'Cleaner (Male)':
    'Male cleaner openings for UAE camps, offices, sites and facilities. You will sweep, mop, empty bins, clean toilets and keep assigned areas tidy under supervisor instructions. Visa sponsorship for shortlisted candidates.',
  'Cleaner (Female)':
    'Female cleaner openings for UAE camps, offices, residences and facilities. You will sweep, mop, empty bins, clean toilets and keep assigned areas tidy under supervisor instructions. Visa sponsorship for shortlisted candidates.',
  Scaffolder:
    'Scaffolder openings for UAE high-rise and industrial access. You will erect, alter and dismantle tube-and-coupler or system scaffold, set standards, ledgers, braces and platforms, and tag incomplete or unsafe work. Visa sponsorship for shortlisted candidates.',
  Painter:
    'Painter openings for UAE interiors and structural steel. You will prepare surfaces, apply emulsion, enamel and texture finishes by brush, roller or spray, protect adjacent work and close snags before handover. Visa sponsorship for shortlisted candidates.',
  'Aluminium Fixer/Fabricator':
    'Aluminium fixer and fabricator openings for UAE windows, doors, cladding and shop-fronts. You will cut, mill, assemble and install aluminium frames from fabrication drawings, join sections and prepare surfaces for powder coat or anodising. Visa sponsorship for shortlisted candidates.',
  Delivery:
    'Bike rider openings for full-time delivery work in the UAE (Keta). You need a valid Indian driving license and an ECNR passport, and you must be physically fit for flexible shifts. Riding experience is preferred; freshers may be considered. Pay is AED 3,000 – 3,500 (₹78,000 – ₹91,000) per month. Duty is 8–10 hours a day, with overtime paid extra. Age 22–37 years. The UAE license fee of AED 4,500 is deducted over up to 10 months. Accommodation is provided until the license is issued. Food is usually included in the salary, with a minimum of 200 and kitchen facilities until the 2-wheeler license is issued. Selection is through an online interview. Visa sponsorship for shortlisted candidates.',
  'Nanny / House Maid':
    'Nanny and House Maid recruitment in the UAE for employer Maid Cc. Openings for cleaning, cooking, and house help across residences. Total demand 200+ vacancies. Salary is AED 1,600 per month after work allocation, and AED 800 per month while on standby. Food and accommodation are provided in both conditions. Duty is 12 hours a day. Selection is through personal or video interview. Requirements: basic English is mandatory, ECNR passport only, minimum 1 year of experience, and age 25–45 years. Processing time is 20–25 days. Service charge is ₹25,000 including flight ticket. Visa sponsorship and legal contract for shortlisted candidates.',
};

export function getPublicJobAbout(
  title: string,
  stored?: string | null,
  description = '',
  country?: string | null,
  options?: PublicListingOptions,
): string {
  const text = stored?.trim() || '';
  if (options?.useSavedCopy) {
    if ((country ?? '').trim().toLowerCase() === 'europe') return annotateEuropePayDescription(text);
    return text;
  }
  const listed = inferUaeListedJob(title, description || stored || '', country);
  if (listed) return UAE_LISTED_JOB_ABOUT[listed];
  if ((country ?? '').trim().toLowerCase() === 'europe') return annotateEuropePayDescription(text);
  return text;
}

export type DisplayedJobBenefit = {
  en: string;
  hi?: string;
  info?: string;
  infoHi?: string;
};

function deliveryBenefits(): DisplayedJobBenefit[] {
  return getBenefitCatalog().delivery.map((item) => ({
    en: item.en,
    hi: item.hi,
    info: item.info,
    infoHi: item.infoHi,
  }));
}

function benefitsFromLines(english: string[], hindi?: string | null): DisplayedJobBenefit[] {
  const hindiText = hindi?.trim() || '';
  const hindiLines = hindiText.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  return english.map((en, index) => {
    const item = benefitCatalogItem(en);
    return {
      en,
      hi: hindiLines[index] || (hindiText ? undefined : item?.hi),
      info: item?.info || jobBenefitInfo(en),
      infoHi: item?.infoHi,
    };
  });
}

export function listDisplayedJobBenefits(
  title: string,
  description = '',
  country?: string | null,
  raw?: string | null,
  options?: PublicListingOptions,
): DisplayedJobBenefit[] {
  if (options?.useSavedCopy) return benefitsFromLines(listPublicJobBenefits(raw), options.benefitsHi);
  if (options?.benefitsHi?.trim()) {
    const english = inferUaeListedJob(title, description, country) === 'Delivery'
      ? deliveryBenefits().map((benefit) => benefit.en)
      : listPublicJobBenefits(raw);
    return benefitsFromLines(english, options.benefitsHi);
  }
  if (inferUaeListedJob(title, description, country) === 'Delivery') return deliveryBenefits();
  return listPublicJobBenefits(raw).map((en) => {
    const item = benefitCatalogItem(en);
    return { en, hi: item?.hi, info: item?.info || jobBenefitInfo(en), infoHi: item?.infoHi };
  });
}

/** Newline benefits text used by compare and stored listings. */
export function publicJobBenefitsText(
  title: string,
  description = '',
  country?: string | null,
  stored?: string | null,
  options?: PublicListingOptions,
): string | null {
  if (options?.useSavedCopy) return stored ?? null;
  if (inferUaeListedJob(title, description, country) === 'Delivery') {
    return deliveryBenefits().map((benefit) => benefit.en).join('\n');
  }
  return stored ?? null;
}

/** Role-specific duties shown on public job pages. */
export const UAE_LISTED_JOB_RESPONSIBILITIES: Record<UaeListedJob, string[]> = {
  Electrician: [
    'Read electrical drawings, single-line diagrams and site layouts',
    'Install, terminate and test LV wiring, DBs, MCB/RCCB and lighting circuits',
    'Carry out fault finding on power, lighting and equipment circuits',
    'Follow LOTO, permit-to-work and UAE HSE procedures',
    'Coordinate first-fix and second-fix with civil and finishing teams',
    'Maintain tools, report daily progress and raise material requests',
  ],
  Welder: [
    'Perform ARC, MIG and/or TIG welding as per WPS and drawings',
    'Fit, tack and weld structural steel, plates, pipes or supports',
    'Grind, clean and prepare joints; carry out visual quality checks',
    'Read fabrication drawings and mark cutting lists',
    'Use PPE, screens and fire watch for hot work',
    'Report defects and complete rework as directed',
  ],
  'MIG Welder': [
    'Set up MIG / MAG plant, wire, gas and parameters as per WPS',
    'MIG-weld structural steel, plates, ducts and fabrication spools',
    'Fit, tack and weld joints to drawings; grind and clean between passes',
    'Carry out visual checks for undercut, porosity and incomplete fusion',
    'Use screens, fire watch and PPE for hot work',
    'Report defects and complete rework as directed',
  ],
  'TIG Welder': [
    'Set up TIG plant, tungsten, filler and argon as per WPS',
    'TIG-weld stainless, aluminium or carbon-steel pipe and sheet',
    'Run root and fill passes on pipe, tanks and precision joints',
    'Keep the purge and gas shield; inspect for oxidation and undercut',
    'Read isometric and fabrication drawings',
    'Follow hot-work, PPE and UAE HSE procedures',
  ],
  Plumber: [
    'Install PVC, CPVC, PPR and GI pipes for water supply and drainage',
    'Fit sanitary ware, taps, floor traps and bathroom accessories',
    'Pressure-test supply lines and leak-test drainage stacks',
    'Chase walls, set levels and connect to existing risers as per drawings',
    'Clear blockages and close punch-list items before handover',
    'Follow plumbing drawings and site HSE rules',
  ],
  'Shuttering Carpenter': [
    'Erect, align and strike timber, plywood or system formwork',
    'Set shuttering to line, level and plumb from drawings',
    'Install props, walers, ties and working platforms safely',
    'Coordinate pour sequence with civil and steel-fixer teams',
    'Dismantle formwork without damaging concrete',
    'Follow working-at-height and site HSE rules',
  ],
  'Mason (tiles/marble)': [
    'Set out floor and wall tiles, marble and stone from drawings and datum lines',
    'Prepare substrate, mix adhesive and bed tiles or stone to line and level',
    'Cut tiles and stone around openings, edges and sanitary fittings',
    'Grout joints, polish stone and complete movement joints as specified',
    'Fix skirting, dado, wet-area tiles and marble / granite cladding',
    'Keep the work area clean and follow HSE',
  ],
  'Mason (bricks/plaster)': [
    'Lay bricks and AAC / concrete blocks to line, level and plumb',
    'Build walls, columns, partitions and openings as marked out',
    'Apply scratch and finish plaster coats to walls and soffits',
    'Mix mortar and plaster to the specified ratio',
    'Install lintels, mesh and corner beads as required',
    'Keep joints, corners and surfaces within tolerance and follow HSE',
  ],
  'Construction Labour/Helper': [
    'Assist masons, carpenters, steel fixers and other skilled trades',
    'Shift blocks, cement, tools and materials as directed',
    'Mix mortar or concrete and keep the work area tidy',
    'Help with shuttering, curing and simple site tasks',
    'Follow supervisor instructions and site safety rules',
    'Wear PPE at all times on site',
  ],
  'Pipe Fitter': [
    'Read isometrics and piping drawings for routing and supports',
    'Cut, bevel, fit and align CS/GI/SS pipes and fittings',
    'Install flanges, gaskets, valves and pipe supports',
    'Assist hydrotest / leak test and punch-list close-out',
    'Coordinate with welders and riggers for spool installation',
    'Follow HSE, hot-work and quality procedures',
  ],
  'Furniture Carpenter - Finishing, All Rounder': [
    'Build and finish furniture, cabinets, wardrobes and wooden joinery',
    'Cut, assemble, sand and fix timber to drawings and site measures',
    'Install doors, frames, panelling, skirting and furniture fittings',
    'Handle finishing, polish and snag-list close-out before handover',
    'Work as an all-rounder across furniture and finishing carpentry as directed',
    'Follow site HSE and protect completed interiors',
  ],
  'Steel Fixer': [
    'Read bar-bending schedules and rebar drawings',
    'Cut, bend, place and tie reinforcement for slabs, beams, columns and walls',
    'Maintain cover, laps, chairs and spacers as specified',
    'Fix starter bars, couplers and extra steel at openings',
    'Coordinate pour sequence with shuttering and civil teams',
    'Follow working-at-height, lifting and site HSE rules',
  ],
  'AC Technician': [
    'Install, service and repair split, window and package AC units',
    'Run copper piping, drain lines and indoor/outdoor connections',
    'Vacuum, charge and leak-test refrigerant circuits',
    'Diagnose cooling faults and replace filters, capacitors and fans',
    'Keep plant rooms and work areas clean',
    'Follow electrical isolation and site HSE rules',
  ],
  'Warehouse Helper': [
    'Load, unload and shift goods in warehouses and stores',
    'Pick, pack, stack and replenish stock as directed',
    'Keep aisles, docks and storage areas clean and clear',
    'Help with receiving, put-away and simple inventory counts',
    'Follow supervisor instructions and warehouse safety rules',
    'Wear PPE at all times on site',
  ],
  'Cleaner (Male)': [
    'Sweep, mop and keep assigned floors, rooms and common areas clean',
    'Empty bins and take waste to the designated collection point',
    'Clean toilets, pantries and wash areas with the chemicals provided',
    'Follow the daily cleaning checklist and supervisor instructions',
    'Report spills, damage and missing supplies promptly',
    'Wear PPE and follow site HSE and hygiene rules',
  ],
  'Cleaner (Female)': [
    'Sweep, mop and keep assigned floors, rooms and common areas clean',
    'Empty bins and take waste to the designated collection point',
    'Clean toilets, pantries and wash areas with the chemicals provided',
    'Follow the daily cleaning checklist and supervisor instructions',
    'Report spills, damage and missing supplies promptly',
    'Wear PPE and follow site HSE and hygiene rules',
  ],
  Scaffolder: [
    'Erect, alter and dismantle tube-and-coupler or system scaffold',
    'Set base plates, standards, ledgers, braces, platforms and ties',
    'Install guardrails, toe boards, ladders and working platforms',
    'Inspect components and tag incomplete or unsafe scaffold',
    'Follow working-at-height, lifting and site HSE rules',
    'Coordinate with civil and finishing trades for access',
  ],
  Painter: [
    'Prepare surfaces: filling, sanding, priming and masking',
    'Apply emulsion, enamel and texture paint to walls, ceilings and steel',
    'Spray or roll to an even finish as per the specification',
    'Protect adjacent finishes and clean up after each area',
    'Touch up snags before handover',
    'Follow site HSE including working-at-height and solvent controls',
  ],
  'Aluminium Fixer/Fabricator': [
    'Read fabrication drawings and mark cutting lists for aluminium sections',
    'Cut, mill, drill and assemble aluminium frames, cladding and joinery',
    'Fit, tack and weld or mechanically join aluminium components',
    'Install windows, doors, curtain-wall and shop-front frames as directed',
    'File, grind and prepare surfaces for powder coat or anodising',
    'Follow workshop and site HSE, including hot-work controls',
  ],
  Delivery: [
    'Deliver orders safely and on time',
    'Follow assigned delivery routes and schedules',
    'Keep clear communication with the company and team',
    'Handle deliveries carefully',
    'Follow UAE traffic and road-safety rules',
    'Complete the deliveries assigned for the day',
  ],
  'Nanny / House Maid': [
    'Perform household cleaning including sweeping, mopping, dusting, and tidying',
    'Assist with daily family cooking, meal preparation, and kitchen maintenance',
    'Provide caring and attentive childcare and nanny supervision',
    'Handle laundry, ironing, and general housekeeping duties',
    'Maintain high standards of hygiene and cleanliness throughout the home',
    'Communicate in basic English and follow household instructions and routines',
  ],
};

export function listPublicJobResponsibilities(
  title: string,
  stored?: string | null,
  description = '',
  country?: string | null,
  options?: PublicListingOptions,
): string[] {
  const saved = (stored || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (options?.useSavedCopy) return saved;
  if (isSecurityGuardTitle(title)) return SECURITY_GUARD_RESPONSIBILITIES;
  const listed = inferUaeListedJob(title, description, country);
  if (listed) return UAE_LISTED_JOB_RESPONSIBILITIES[listed];
  return saved;
}

export type ListedJobVideo = { youtubeId: string; startSeconds?: number };

/** YouTube clips Mukul sent for each trade. Each ID is shown as its own embed. */
export const UAE_LISTED_JOB_VIDEOS: Record<UaeListedJob, ListedJobVideo[]> = {
  Electrician: [
    { youtubeId: 'y4mS3RU2fdk', startSeconds: 17 },
    { youtubeId: 'YqLV_kT8KFs' },
    { youtubeId: '5cNVMHiDZ7I' },
    { youtubeId: 'mc4XG2D05uI' },
    { youtubeId: 'dXck9UX9eVc' },
    { youtubeId: 'KSFF77dhFQQ' },
    { youtubeId: 'hIg3ulllRPQ' },
    { youtubeId: 'zL5yjxgPoCA' },
  ],
  Welder: [
    { youtubeId: 'd2YeclasnjI' },
    { youtubeId: 'PzrHWzNsJyE' },
    { youtubeId: 'mbpPz2vdjLM' },
    { youtubeId: 'av-5yUbu6WU' },
    { youtubeId: 'bFNDpgbB9P4' },
    { youtubeId: 'IsZuZdE99T4' },
    { youtubeId: 'uE0yq1BUeYk' },
  ],
  'MIG Welder': [
    { youtubeId: 'rj-FaVlieC8' },
    { youtubeId: 'dmU9CdmChsQ' },
    { youtubeId: 'y9R1-ZoHoBw' },
    { youtubeId: 'j4lCfSxUio4' },
    { youtubeId: 'd2YeclasnjI' },
  ],
  'TIG Welder': [
    { youtubeId: 'IEO_yaeFKlA', startSeconds: 15 },
    { youtubeId: 'bFNDpgbB9P4' },
    { youtubeId: '9I46o-xnyLg' },
    { youtubeId: 'C44edJcOe-U' },
  ],
  Plumber: [
    { youtubeId: 'gWUtDhS3-SY' },
    { youtubeId: '28BXeowy8Ik' },
    { youtubeId: '6QzM_HhKO-M' },
    { youtubeId: 'sQxCfztlRvM' },
    { youtubeId: 'Di4eJO39KB8' },
    { youtubeId: 'f72wv4A9oYA' },
    { youtubeId: 'oywhmEenRhs' },
  ],
  'Shuttering Carpenter': [
    { youtubeId: '7tHqE8uD1WY' },
    { youtubeId: 'jfoIdlaiUsQ' },
    { youtubeId: 'BEFRlLUkjgs' },
    { youtubeId: 'ROdYO2yzDeU' },
    { youtubeId: '-v5AlV_td1w' },
    { youtubeId: 'ndurB3hkWOY' },
  ],
  'Mason (tiles/marble)': [
    { youtubeId: 'zc6oD3xhleE' },
    { youtubeId: 'kv4RoL-5sjE' },
    { youtubeId: '94n8_jm6-lE' },
    { youtubeId: 'H4iBocERDRs' },
    { youtubeId: '0wJ68LNU_EI' },
  ],
  'Mason (bricks/plaster)': [],
  'Construction Labour/Helper': [
    { youtubeId: '5-WAwzGtJbQ' },
    { youtubeId: 'EN0RKQBIUSM' },
    { youtubeId: 'dgxM2qpuRh0' },
    { youtubeId: 'XI1o-C-1MK4' },
  ],
  'Pipe Fitter': [
    { youtubeId: '1-ngwzGeq8Q' },
    { youtubeId: 'FdCbRTSWH7g' },
    { youtubeId: 'xAsKpckUj6g' },
    { youtubeId: 'aUtzmTsSOUg' },
    { youtubeId: 'N5_h1kTq7Yk' },
    { youtubeId: '_nKpUYXYjKI' },
    { youtubeId: '0ljxKfplUgo' },
    { youtubeId: '_JNm3nBHVwo' },
  ],
  'Furniture Carpenter - Finishing, All Rounder': [
    { youtubeId: 'piL7_XJG0k4' },
    { youtubeId: 'YXkruBOAMD8' },
    { youtubeId: 'fcuod3D9v_s' },
  ],
  'Steel Fixer': [{ youtubeId: 'NT2IeAdO7eg' }],
  'AC Technician': [{ youtubeId: 'sRy3zy84hwg' }],
  'Warehouse Helper': [{ youtubeId: 'e8RgNqmSh2c' }],
  'Cleaner (Male)': [
    { youtubeId: 'a_K0yfcJamw' },
    { youtubeId: '7MWw1J8x_f0' },
    { youtubeId: 'CmR-bYHkUgk' },
    { youtubeId: 'GSX_G5Pz_Fc' },
  ],
  'Cleaner (Female)': [
    { youtubeId: 'a_K0yfcJamw' },
    { youtubeId: '7MWw1J8x_f0' },
    { youtubeId: 'CmR-bYHkUgk' },
    { youtubeId: 'GSX_G5Pz_Fc' },
  ],
  Scaffolder: [
    { youtubeId: '87oUrUvPaNg' },
    { youtubeId: 'vxUSsnpUM18' },
    { youtubeId: 'Q77bEb6dAls' },
    { youtubeId: 'HRduiZsbdv0' },
    { youtubeId: 'mCijicwSucA' },
    { youtubeId: 'jm7MfSSUOj0' },
  ],
  Painter: [
    { youtubeId: '1J55ifnYB5k' },
    { youtubeId: 'FPzHpVRiNE8' },
    { youtubeId: 'vgaRcs22Q1A' },
    { youtubeId: 'mmsn1S2Ojks' },
  ],
  'Aluminium Fixer/Fabricator': [{ youtubeId: 'ovEDLzbAWpg' }],
  Delivery: [
    { youtubeId: '1k5yecjHlq0' },
    { youtubeId: 'KvA00e5EIwk' },
    { youtubeId: 'gl-UDyQIq8Y' },
  ],
  'Nanny / House Maid': [{ youtubeId: 'RRO5WlOKHEY' }, { youtubeId: '_2KfkWREdwc' }],
};

/** Security Guard listings are not a UAE catalog trade yet; match them by title. */
export const SECURITY_GUARD_VIDEOS: ListedJobVideo[] = [
  { youtubeId: 'W-v_bbPeq6Q' },
  { youtubeId: 'Xo_8xaVkSCQ' },
  { youtubeId: 'h_A5SotBhuc' },
];

export const SECURITY_GUARD_RESPONSIBILITIES = [
  'Access Control: Monitor and control the entry and exit of visitors, employees, contractors, and vehicles, checking IDs and issuing visitor passes.',
  'Patrolling: Conduct regular foot or vehicle patrols across assigned residential, commercial, industrial, or event properties to deter unauthorized access and security breaches.',
  'CCTV & Surveillance: Monitor closed-circuit television (CCTV) systems, alarms, and perimeter security equipment.',
  'Incident Response: Respond promptly to alarms, emergencies, medical calls, or suspicious activities, and coordinate with Dubai Police or emergency services when necessary.',
  'Reporting & Documentation: Maintain accurate daily shift logs, visitor registers, key logs, and detailed incident reports.',
  'Customer Service: Provide polite guidance, directions, and assistance to tenants, guests, and the public.',
];

export function isSecurityGuardTitle(title: string | null | undefined): boolean {
  return /security\s*guard|सिक्योरिटी/i.test(title || '');
}

export function getPublicJobVideos(title: string, description = '', country?: string | null): ListedJobVideo[] {
  if (isSecurityGuardTitle(title)) return SECURITY_GUARD_VIDEOS;
  const listed = inferUaeListedJob(title, description, country);
  return listed ? UAE_LISTED_JOB_VIDEOS[listed] : [];
}
