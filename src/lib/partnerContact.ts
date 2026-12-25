/** Contact capture never implies OTP verification or changes sign-in identity. */
export function partnerContactMobile(value?: string | null): string | null {
  const digits = (value || '').replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return digits;
  if (/^(91|0)[6-9]\d{9}$/.test(digits)) return digits.slice(-10);
  return null;
}
export function partnerDisplayName(owner?: string | null, account?: string | null): string {
  const genuine = (v?: string | null) => v?.trim() && !/^(emitra partner|partner)$/i.test(v.trim()) ? v.trim() : null;
  return genuine(owner) || genuine(account) || 'Partner';
}
export function requiresPartnerContact(profile?: { source_lsp_id?: string | null; lsp_verified_at?: string | null; mobile?: string | null } | null): boolean {
  return !!(profile?.source_lsp_id && profile.lsp_verified_at && !partnerContactMobile(profile.mobile));
}
