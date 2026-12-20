import { expect, mock, test } from 'bun:test';
const rpc = mock(async (_name: string, _args: unknown): Promise<{ error: Error | null }> => ({ error: null }));
mock.module('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
const { setEmitraWorkerArchived } = await import('./emitraWorkerArchive');

test('soft delete invokes only the protected archive action, never account or upload deletion', async () => {
  rpc.mockClear();
  await setEmitraWorkerArchived('worker-id', 'account', true);
  expect(rpc).toHaveBeenCalledWith('emitra_set_worker_archived', { p_worker_id: 'worker-id', p_record_type: 'account', p_archived: true });
  expect(rpc).toHaveBeenCalledTimes(1);
});
test('ownership failures are shown, never treated as a successful removal', async () => {
  rpc.mockImplementationOnce(async () => ({ error: new Error('You can only remove workers created by your centre') }));
  expect(setEmitraWorkerArchived('unrelated-worker', 'account', true)).rejects.toThrow('You can only remove workers created by your centre');
});
test('legacy workers and restoration use the same protected action', async () => {
  await setEmitraWorkerArchived('legacy-id', 'legacy', false);
  expect(rpc).toHaveBeenLastCalledWith('emitra_set_worker_archived', { p_worker_id: 'legacy-id', p_record_type: 'legacy', p_archived: false });
});