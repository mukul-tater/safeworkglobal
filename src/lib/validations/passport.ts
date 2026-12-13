import { parseDateInput } from '@/lib/validations/common';

export const PASSPORT_NUMBER_REGEX = /^[A-Z0-9]{6,9}$/;
export const PASSPORT_MIN_VALIDITY_MONTHS = 6;

export function normalizePassportNumber(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9);
}

export function isValidPassportNumber(value: string): boolean {
  return PASSPORT_NUMBER_REGEX.test(normalizePassportNumber(value));
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addCalendarMonths(date: Date, months: number): Date {
  const base = startOfLocalDay(date);
  const day = base.getDate();
  const next = new Date(base.getFullYear(), base.getMonth() + months, 1);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(day, lastDay));
  return next;
}

export function minPassportExpiryDate(from = new Date()): Date {
  return addCalendarMonths(from, PASSPORT_MIN_VALIDITY_MONTHS);
}

export function formatMinPassportExpiryDate(from = new Date()): string {
  return minPassportExpiryDate(from).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Same helper shown on Identity (KYC) and the passport info popup. */
export function passportMinValidityHintEn(from = new Date()): string {
  return `Must not be expired, and must stay valid until at least ${formatMinPassportExpiryDate(from)} (6 months from today).`;
}

export function passportMinValidityHintHi(from = new Date()): string {
  return `समाप्त नहीं होना चाहिए, और कम से कम ${formatMinPassportExpiryDate(from)} तक वैध रहना चाहिए (आज से 6 महीने)।`;
}

export function toDateInputValue(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** `YYYY-MM-DD` date-only values from Postgres. */
export function toDateInputValueFromIso(value: string | null | undefined): string {
  if (!value) return '';
  const ymd = value.slice(0, 10);
  return parseDateInput(ymd) ? ymd : '';
}

export function passportExpiryIssue(expiryYmd: string, from = new Date()): string | null {
  const expiry = parseDateInput(expiryYmd);
  if (!expiry) return 'Enter your passport expiry date';
  const today = startOfLocalDay(from);
  if (expiry < today) {
    return 'This passport has expired. Use a passport that is still valid.';
  }
  const minExpiry = minPassportExpiryDate(from);
  if (expiry < minExpiry) {
    return 'Passport must be valid for at least 6 months from today.';
  }
  return null;
}

export function assertValidPassportKyc(opts: { number: string; expiry: string }): {
  passportNumber: string;
  passportExpiry: string;
} {
  const passportNumber = normalizePassportNumber(opts.number);
  if (!isValidPassportNumber(passportNumber)) {
    throw new Error('Enter a valid passport number (6–9 letters and digits)');
  }
  const issue = passportExpiryIssue(opts.expiry);
  if (issue) throw new Error(issue);
  return { passportNumber, passportExpiry: opts.expiry.trim().slice(0, 10) };
}

/** Empty is allowed; if any field is filled, the passport must be complete and valid. */
export function parseOptionalPassportKyc(opts: { number: string; expiry: string }): {
  passportNumber: string | null;
  passportExpiry: string | null;
  hasPassport: boolean;
} {
  const number = normalizePassportNumber(opts.number);
  const expiry = opts.expiry.trim();
  if (!number && !expiry) {
    return { passportNumber: null, passportExpiry: null, hasPassport: false };
  }
  const parsed = assertValidPassportKyc(opts);
  return { ...parsed, hasPassport: true };
}

export function parseJourneyPassport(opts: {
  number: string; expiry: string; issueDate: string; category: string;
}, required = false, from = new Date()) {
  const anyField = Object.values(opts).some((value) => value.trim());
  if (!anyField && !required) {
    return { passportNumber: null, passportExpiry: null, passportIssueDate: null,
      ecrCategory: null, ecrStatus: null, hasPassport: false };
  }
  const passportNumber = normalizePassportNumber(opts.number);
  if (!isValidPassportNumber(passportNumber)) throw new Error('Enter a valid passport number');
  const expiryError = passportExpiryIssue(opts.expiry, from);
  if (expiryError) throw new Error(expiryError);
  const issue = parseDateInput(opts.issueDate);
  const expiry = parseDateInput(opts.expiry);
  if (!issue || !expiry || toDateInputValue(issue) !== opts.issueDate) throw new Error('Enter your passport issue date');
  if (toDateInputValue(expiry) !== opts.expiry) throw new Error('Enter your passport expiry date');
  if (issue > startOfLocalDay(from)) throw new Error('Passport issue date cannot be in the future');
  if (issue >= expiry) throw new Error('Passport expiry must be after issue date');
  if (opts.category !== 'ECR' && opts.category !== 'ECNR') throw new Error('Select passport category ECR or ECNR');
  return { passportNumber, passportExpiry: opts.expiry, passportIssueDate: opts.issueDate,
    ecrCategory: opts.category, ecrStatus: opts.category === 'ECR' ? 'required' : 'not_required', hasPassport: true };
}

/** Education is saved independently and must never overwrite passport declarations. */
export function educationIdentityFields(tenthPass: boolean) {
  return { tenth_pass_confirmed: tenthPass };
}
