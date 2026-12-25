/** Never replace a genuine saved name with a provider's generic fallback. */
export function genuinePartnerName(value?: string | null): string | null {
  const name = value?.trim();
  return name && !/^(emitra partner|partner)$/i.test(name) ? name.slice(0,160) : null;
}
export function onboardingWorkerSource(worker?: { source_type?: string | null; source_partner_id?: string | null; added_by_org_id?: string | null } | null): string {
  if (!worker) return 'Source not confirmed';
  if (worker.source_partner_id || worker.added_by_org_id || ['emitra','partner'].includes(worker.source_type || '')) return 'Partner-created';
  return worker.source_type === 'organic' ? 'Direct' : 'Source not confirmed';
}
export function workerOnboardingMessage(source: string, emitra: boolean): string {
  return source === 'Partner-created' ? emitra ? 'New worker registered by emitra partner' : 'New worker registered by partner' : source === 'Direct' ? 'New worker registered directly' : 'New worker registered — source not confirmed';
}
