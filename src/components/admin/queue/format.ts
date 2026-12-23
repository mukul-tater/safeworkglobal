export const fmt = (v?: string | null) =>
  v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export function formatAadhaar(value?: string | null, last4?: string | null) {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length === 12) return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
  if (last4) return `XXXX XXXX ${last4}`;
  return value || '—';
}

export function isPdfUrl(url: string, name?: string) {
  return /\.pdf(\?|$)/i.test(url) || /\.pdf$/i.test(name || '');
}

export function formatDateOnly(iso?: string | null) {
  if (!iso) return '—';
  const d = iso.length <= 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function sourceLabel(sourceType?: string | null): string {
  if (!sourceType) return '—';
  if (sourceType === 'organic') return 'Organic';
  if (sourceType === 'emitra' || sourceType === 'partner') return 'eMitra';
  return sourceType;
}
