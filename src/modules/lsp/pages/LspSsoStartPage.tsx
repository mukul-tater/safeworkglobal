import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { startLspSso } from '../services/lspSsoProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Network } from 'lucide-react';

const safeMessages: Record<string, string> = {
  sso_not_configured: '1StopAksh single sign-on has not been configured for this environment yet.',
  sso_provider_unavailable: '1StopAksh sign-in is temporarily unavailable. Please try again shortly.',
  sso_provider_configuration_invalid: 'The sign-in service is not configured correctly. Please contact support.',
  sso_lsp_unavailable: 'The 1StopAksh service is not active. Please contact SafeWork support.',
};

export default function LspSsoStartPage() {
  const [message, setMessage] = useState('Connecting to 1StopAksh…');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void startLspSso().then((authorizationUrl) => {
      if (cancelled) return;
      window.location.assign(authorizationUrl);
    }).catch((error: unknown) => {
      if (cancelled) return;
      const code = error instanceof Error ? error.message : 'sso_failed';
      setMessage(safeMessages[code] || 'Could not start 1StopAksh sign-in. Please try again or contact support.');
    });
    return () => { cancelled = true; };
  }, [retry]);

  const connecting = message === 'Connecting to 1StopAksh…';
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10"><Network className="h-6 w-6 text-primary" /></div>
          <CardTitle>1StopAksh sign-in</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground" role="status">{connecting && <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />}{message}</p>
          {!connecting && <div className="flex flex-col gap-2">
            <Button onClick={() => { setMessage('Connecting to 1StopAksh…'); setRetry((value) => value + 1); }}>Try again</Button>
            <Button asChild variant="outline"><Link to="/emitra/login">Use SafeWork sign-in</Link></Button>
          </div>}
        </CardContent>
      </Card>
    </div>
  );
}
