import { test, expect, mock } from 'bun:test';

let devExists = false;
let nextStep = 'LOGIN';
const rpc = mock(async (name: string) => name === 'auth_continue'
  ? { data: { ok: true, exists: nextStep === 'LOGIN', next_step: nextStep }, error: null }
  : { data: 'emitra9999900001@partners.safeworkglobal.app', error: null });

mock.module('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
mock.module('@/lib/devSharedMobile', () => ({
  isDevSharedMobileEnabled: () => true,
  devPortalAccountExists: async () => devExists,
  devPortalAuthEmail: () => 'dev.emitra.9999900001@partners.safeworkglobal.app',
}));
mock.module('@/modules/emitra/services/emitraService', () => ({
  getPartnerProfile: async () => null,
  isPartnerOperational: () => false,
}));

const { continueAuth } = await import('./authContinue');
const { resolveEmitraAuthEmail } = await import('../modules/emitra/lib/emitraAuth');
const { resolveWorkerAuthEmail } = await import('./resolveWorkerAuthEmail');

test('existing real partner mobile reaches login in preview and resolves the same account', async () => {
  devExists = false;
  nextStep = 'LOGIN';
  const result = await continueAuth({ role: 'partner', mobile: '9999900001', devPortal: 'emitra' });
  expect(result.nextStep).toBe('LOGIN');
  expect(await resolveEmitraAuthEmail('9999900001')).toBe('emitra9999900001@partners.safeworkglobal.app');
});

test('unknown mobile still reaches registration', async () => {
  devExists = false;
  nextStep = 'SIGNUP';
  expect((await continueAuth({ role: 'partner', mobile: '9999900001', devPortal: 'emitra' })).nextStep).toBe('SIGNUP');
});

test('worker and employer mobile resolution falls back to the existing real account', async () => {
  devExists = false;
  expect(await resolveWorkerAuthEmail('9999900001')).toBe('emitra9999900001@partners.safeworkglobal.app');
  expect(rpc).toHaveBeenCalledWith('resolve_worker_auth_email', { p_identifier: '9999900001' });
});

test('normal lookup still enforces wrong portal and conflicting accounts in preview', async () => {
  devExists = false;
  for (const step of ['WRONG_PORTAL', 'ACCOUNT_CONFLICT']) {
    nextStep = step;
    expect((await continueAuth({ role: 'partner', mobile: '9999900001', devPortal: 'emitra' })).nextStep).toBe(step);
  }
});

test('existing preview portal account retains its own login identity', async () => {
  devExists = true;
  rpc.mockClear();
  expect((await continueAuth({ role: 'partner', mobile: '9999900001', devPortal: 'emitra' })).nextStep).toBe('LOGIN');
  expect(await resolveEmitraAuthEmail('9999900001')).toBe('dev.emitra.9999900001@partners.safeworkglobal.app');
  expect(rpc).not.toHaveBeenCalled();
});