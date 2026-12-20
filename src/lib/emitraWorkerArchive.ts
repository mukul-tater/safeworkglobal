import { supabase } from '@/integrations/supabase/client';

export async function setEmitraWorkerArchived(workerId: string, recordType: 'account' | 'legacy', archived: boolean): Promise<void> {
  const { error } = await supabase.rpc('emitra_set_worker_archived', {
    p_worker_id: workerId, p_record_type: recordType, p_archived: archived,
  });
  if (error) throw error;
}