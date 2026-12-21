import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobBrowseCategory } from './jobBrowseCategory';
import { withPayPeriod } from './jobSalaryUtils';

const affectedTrades = [
  ['MIG Welder', 'Welder', 'MIG Welder'],
  ['TIG Welder', 'Welder', 'TIG Welder'],
  ['Cleaner (Male)', 'Cleaner', 'Cleaner (Male)'],
  ['Cleaner (Female)', 'Cleaner', 'Cleaner (Female)'],
  ['Construction Labour', 'Construction', 'Construction Labour/Helper'],
  ['Furniture Carpenter - सुथार , बढ़ई', 'Carpenter', 'Furniture Carpenter - Finishing, All Rounder'],
  ['GI Steel Pipe Fitter', 'Fitter', 'Pipe Fitter'],
  ['Shuttering Carpenter - शटरिंग , सेंटरिंग मिस्त्री', 'Carpentry', 'Shuttering Carpenter'],
  ['Steel Fixer', 'Construction', 'Steel Fixer'],
  ['Warehouse Helper', 'Driver & Logistics', 'Warehouse Helper'],
  ['Mason (Bricks / Plaster)', 'Mason', 'Mason (bricks/plaster)'],
  ['Mason (Raj Mistri / Tiles / Marble)', 'Mason', 'Mason (tiles/marble)'],
  ['Nanny / House Maid', 'Cleaning & Maintenance', 'Nanny / House Maid'],
  ['Nanny/ House Maid', 'Cleaning & Maintenance', 'Nanny / House Maid'],
];

for (const [title, saved, expected] of affectedTrades) {
  test(`${title} remains reachable through its UAE trade despite broad category ${saved}`, () => {
    assert.equal(jobBrowseCategory(title, '', 'UAE', saved), expected);
  });
}

test('non-UAE listings retain their saved categories', () => {
  assert.equal(jobBrowseCategory('Welder', '', 'Europe', 'Manufacturing'), 'Manufacturing');
});

for (const title of ['Marble Mason', 'Marble Finisher']) {
  test(`${title} appears under the UAE marble trade`, () => {
    assert.equal(jobBrowseCategory(title, '', 'UAE', 'Masonry'), 'Mason (tiles/marble)');
  });
}

test('an explicitly unspecified marble salary period stays unspecified', () => {
  const pay = 'AED 1,600–2,000 (pay period not specified)';
  assert.equal(withPayPeriod(pay), pay);
  assert.equal(withPayPeriod('AED 1,600–2,000 per month'), 'AED 1,600–2,000 per month');
  assert.equal(withPayPeriod('AED 1,600–2,000'), 'AED 1,600–2,000 per month');
});