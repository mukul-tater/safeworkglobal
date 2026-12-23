import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

/** Load failure for admin analytics: never render zeros in place of a failed query. */
export function AdminAnalyticsError({
  title = 'Metrics could not be loaded',
  error,
  onRetry,
  retrying = false,
}: {
  title?: string;
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
}) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  return (
    <Alert variant="destructive" className="my-4">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying} className="shrink-0">
          <RefreshCw className={`mr-2 h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
          Retry
        </Button>
      </AlertDescription>
    </Alert>
  );
}
