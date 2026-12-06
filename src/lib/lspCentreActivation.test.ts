import { expect, test } from 'bun:test';
import { shouldActivateLspCentre } from '../../supabase/functions/_shared/lspCentreActivation';

test('verified launches activate applied and under-review centres by default', () => {
  expect(shouldActivateLspCentre('applied')).toBe(true);
  expect(shouldActivateLspCentre('under_review')).toBe(true);
});

test('verified launches never reactivate suspended or rejected centres', () => {
  expect(shouldActivateLspCentre('suspended')).toBe(false);
  expect(shouldActivateLspCentre('rejected')).toBe(false);
  expect(shouldActivateLspCentre('active')).toBe(false);
  expect(shouldActivateLspCentre('approved')).toBe(false);
});