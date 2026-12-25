import { expect,test } from 'bun:test';
import { genuinePartnerName,onboardingWorkerSource,workerOnboardingMessage } from './partnerIdentity';
test('provider fallback cannot overwrite genuine partner name',()=>{expect(genuinePartnerName('eMitra Partner')).toBeNull();expect(genuinePartnerName(' Ravi Kumar ')).toBe('Ravi Kumar');});
test('direct source needs an explicit organic record',()=>{expect(onboardingWorkerSource({source_type:'organic'})).toBe('Direct');expect(onboardingWorkerSource(null)).toBe('Source not confirmed');});
test('partner attribution wins over organic fallback',()=>expect(onboardingWorkerSource({source_type:'organic',source_partner_id:'partner'})).toBe('Partner-created'));
test('emitra email names the requested source',()=>expect(workerOnboardingMessage('Partner-created',true)).toBe('New worker registered by emitra partner'));
test('unknown source is never emailed as direct',()=>expect(workerOnboardingMessage('Source not confirmed',false)).toBe('New worker registered — source not confirmed'));
