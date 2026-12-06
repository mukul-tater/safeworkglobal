import { expect, test } from 'bun:test';
import { emitraCanAddWorkers } from './emitraWorkerAccess';

test('Add Worker defaults to enabled for every non-blocked eMitra status', () => {
  for (const status of ['applied', 'under_review', 'approved', 'active']) {
    expect(emitraCanAddWorkers(status)).toBe(true);
  }
});

test('admin disabling and suspended/rejected accounts remain restricted', () => {
  expect(emitraCanAddWorkers('active', false)).toBe(false);
  expect(emitraCanAddWorkers('suspended')).toBe(false);
  expect(emitraCanAddWorkers('rejected')).toBe(false);
  expect(emitraCanAddWorkers(null)).toBe(false);
});