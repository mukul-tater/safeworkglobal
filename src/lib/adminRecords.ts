import { supabase } from '@/integrations/supabase/client';
/** Complete ordered reads: advance by actual rows, never assume the project response cap. */
export async function adminRecords(table: string, field?: string, value?: string, select = '*'): Promise<Record<string, any>[]> {
  const rows: Record<string, any>[] = [];
  for (;;) {
    let query = (supabase as any).from(table).select(select).order('id').range(rows.length, rows.length + 199);
    if (field && value) query = query.eq(field, value);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
  }
}
