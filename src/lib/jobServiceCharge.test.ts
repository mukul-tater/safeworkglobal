import { test, expect, mock } from 'bun:test';
mock.module('./platformPaymentSettings', () => ({getPlatformPaymentSettings: () => ({gstRatePct:18})}));
const {formatServiceChargePlusGst,formatServiceChargeInr} = await import('./jobServiceCharge');
test('35400 service charge has no tax suffix and preserves amount', () => { expect(formatServiceChargePlusGst(35400)).toBe('₹35,400'); expect(formatServiceChargeInr(35400)).toBe('₹35,400'); });
