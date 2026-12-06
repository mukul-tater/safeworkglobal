import { expect, test } from 'bun:test';
import { emitraLaunchDestination } from './emitraLaunchDestination';

test('a server-verified 1StopAksh launch opens the dashboard without separate registration', () => {
  expect(emitraLaunchDestination(null, '2026-12-06T06:59:44.535+00:00')).toBe('/emitra/dashboard');
});

test('a completed partner registration opens the dashboard after a 1StopAksh launch', () => {
  expect(emitraLaunchDestination('2026-12-06T06:59:43.024307+00:00')).toBe('/emitra/dashboard');
});

test('an ordinary incomplete partner registration continues onboarding before dashboard access', () => {
  expect(emitraLaunchDestination(null)).toBe('/emitra/register');
  expect(emitraLaunchDestination(undefined, null)).toBe('/emitra/register');
});
