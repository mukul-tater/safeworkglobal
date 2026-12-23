import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Props = { message: string; detail?: string; onRetry: () => void; retrying: boolean; tone?: 'warning' | 'destructive' };

export default function ErrorBanner({ message, detail, onRetry, retrying, tone = 'warning' }: Props) {
  const toneClass = tone === 'destructive'
    ? 'border-destructive/40 bg-destructive/10 text-destructive'
    : 'border-warning/40 bg-warning/10 text-warning';
  return (
    <div role="status" className={`mb-4 flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${toneClass}`}>
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-medium">{message}</p>
          {detail && <p className="text-xs opacity-90">{detail}</p>}
        </div>
      </div>
      <Button variant="outline" size="sm" className="h-11 shrink-0 bg-background sm:h-9" onClick={onRetry} disabled={retrying}>
        {retrying ? 'Retrying…' : 'Retry'}
      </Button>
    </div>
  );
}
