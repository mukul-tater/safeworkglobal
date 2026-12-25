import { describe, expect, test } from 'bun:test';
import { partnerContactMobile, partnerDisplayName, requiresPartnerContact } from './partnerContact';
describe('partner contact capture', () => {
  test('missing mobile blocks a verified LSP partner', () => expect(requiresPartnerContact({source_lsp_id:'lsp',lsp_verified_at:'date',mobile:null})).toBe(true));
  test('saved valid mobile never prompts again', () => expect(requiresPartnerContact({source_lsp_id:'lsp',lsp_verified_at:'date',mobile:'+91 98765 43210'})).toBe(false));
  test('ordinary incomplete registrations retain their own flow', () => expect(requiresPartnerContact({mobile:null})).toBe(false));
  test('invalid saved mobile still requires capture', () => expect(requiresPartnerContact({source_lsp_id:'lsp',lsp_verified_at:'date',mobile:'123'})).toBe(true));
  test('normalizes valid Indian prefix without truncating arbitrary input', () => {
    expect(partnerContactMobile('09876543210')).toBe('9876543210');
    expect(partnerContactMobile('919876543210')).toBe('9876543210');
    expect(partnerContactMobile('999919876543210')).toBeNull();
    expect(partnerContactMobile('1234567890')).toBeNull();
  });
  test('shows full genuine partner name rather than generic provider fallback', () => {
    expect(partnerDisplayName('eMitra Partner','Mukul Tater')).toBe('Mukul Tater');
    expect(partnerDisplayName('Ravi Kumar','Other')).toBe('Ravi Kumar');
  });
});
