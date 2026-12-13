import { test } from 'node:test';
import assert from 'node:assert/strict';
import { journeyJobDetailPath, journeyJobReturnPath, safeJourneyReturnPath } from './journeyJobNavigation';

const partnerJourney = '/partner/workers/12345678-1234-1234-1234-123456789abc/journey';

test('partner job details return to the same assisted worker rather than the worker-only portal', () => {
  const url = new URL(journeyJobDetailPath('security-guard', partnerJourney), 'https://safeworkglobal.com');
  assert.equal(url.searchParams.get('from'), 'journey');
  assert.equal(journeyJobReturnPath(url.searchParams, 'partner'), partnerJourney);
});

test('independent worker job details still return to their own journey', () => {
  const url = new URL(journeyJobDetailPath('nanny', '/worker/journey'), 'https://safeworkglobal.com');
  assert.equal(journeyJobReturnPath(url.searchParams, 'worker'), '/worker/journey');
});

test('legacy partner links safely return to My Workers instead of a denied worker route', () => {
  assert.equal(journeyJobReturnPath(new URLSearchParams('from=journey'), 'partner'), '/partner/my-workers');
});

test('return hints reject external URLs and unrelated protected addresses', () => {
  for (const value of ['https://example.com', '//example.com', '/admin/users', `${partnerJourney}?worker=other`, '/partner/workers/not-an-id/journey']) {
    assert.equal(safeJourneyReturnPath(value), null);
    assert.equal(journeyJobReturnPath(new URLSearchParams({ journeyReturnTo: value }), 'partner'), '/partner/my-workers');
  }
});

test('the add-worker journey also has an allowed return destination', () => {
  assert.equal(safeJourneyReturnPath('/partner/add-worker'), '/partner/add-worker');
});