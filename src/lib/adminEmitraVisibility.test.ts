import { expect, test } from 'bun:test';
import { isAdminEmitraVisible } from './adminEmitraVisibility';

test('verified 1StopAksh centre appears without separate registration', () => {
  expect(isAdminEmitraVisible({ submitted_at: null, source_lsp_id: '1stopaksh', lsp_verified_at: '2026-12-06T06:59:43Z' })).toBe(true);
});

test('ordinary submitted centres remain visible', () => {
  expect(isAdminEmitraVisible({ submitted_at: '2026-11-29T15:35:04Z' })).toBe(true);
});

test('unsubmitted placeholder profiles remain excluded', () => {
  expect(isAdminEmitraVisible({ submitted_at: null, lsp_verified_at: null })).toBe(false);
  expect(isAdminEmitraVisible({ lsp_verified_at: '2026-12-06T06:59:43Z', source_lsp_id: null })).toBe(false);
});