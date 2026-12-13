/** Return addresses are navigation hints, never a replacement for route authorization. */
export function safeJourneyReturnPath(value: string | null): string | null {
  if (value === '/worker/journey' || value === '/partner/add-worker') return value;
  return value && /^\/partner\/workers\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/journey$/i.test(value)
    ? value
    : null;
}

export function journeyJobDetailPath(slug: string, journeyPath: string): string {
  const params = new URLSearchParams({
    from: 'journey',
    journeyReturnTo: safeJourneyReturnPath(journeyPath) ?? '/worker/journey',
  });
  return `/jobs/${encodeURIComponent(slug)}?${params}`;
}

export function journeyJobReturnPath(params: URLSearchParams, role?: string | null): string {
  return safeJourneyReturnPath(params.get('journeyReturnTo'))
    ?? (role === 'partner' ? '/partner/my-workers' : '/worker/journey');
}