export type WorkerSourceProfile = {
  source_type?: string | null;
  source_partner_id?: string | null;
  added_by_org_id?: string | null;
};
export function workerRegistrationSource(profile?: WorkerSourceProfile | null): 'Organic' | 'Partner-created' | 'Source not confirmed' {
  if (!profile) return 'Source not confirmed';
  if (profile.source_partner_id || profile.added_by_org_id || ['emitra', 'partner'].includes(profile.source_type || '')) return 'Partner-created';
  return profile.source_type === 'organic' ? 'Organic' : 'Source not confirmed';
}
