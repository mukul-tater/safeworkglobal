import { describe, expect, test } from 'bun:test';
import { workerRegistrationSource } from './adminWorkerSource';
describe('admin worker registration source', () => {
  test('explicit organic record is organic', () => expect(workerRegistrationSource({source_type:'organic'})).toBe('Organic'));
  test('centre reference wins even when lookup is missing', () => expect(workerRegistrationSource({source_type:'organic',source_partner_id:'centre'})).toBe('Partner-created'));
  test('organisation reference means partner-created', () => expect(workerRegistrationSource({added_by_org_id:'org'})).toBe('Partner-created'));
  test('partner source without name stays partner-created', () => expect(workerRegistrationSource({source_type:'emitra'})).toBe('Partner-created'));
  test('absent profile is never assumed organic', () => expect(workerRegistrationSource(null)).toBe('Source not confirmed'));
  test('absent source is never assumed organic', () => expect(workerRegistrationSource({source_type:null})).toBe('Source not confirmed'));
});
