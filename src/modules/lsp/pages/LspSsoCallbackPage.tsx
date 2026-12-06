import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { setLspSession } from '../services/lspSession';
import { completeLspSso } from '../services/lspSsoProvider';
import { emitraLaunchDestination } from '../services/emitraLaunchDestination';
import type { LspSession } from '../types/lsp.types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

const safeMessages: Record<string, string> = {
  sso_operator_not_authorized: 'This 1StopAksh account is not active or is not authorized for the SafeWork service.',
  sso_emitra_id_missing: '1StopAksh did not provide the verified eMitra ID for this account.',
  sso_email_not_verified: 'The email returned by 1StopAksh is not verified.',
  sso_existing_account_link_required: 'This email is already connected to a different SafeWork account. Contact SafeWork support to link it securely.',
  sso_identity_already_linked: 'This 1StopAksh identity is already linked to another SafeWork account. Contact support.',
  sso_emitra_id_changed_contact_support: 'The eMitra ID for this linked account has changed. Contact SafeWork support.',
  sso_emitra_id_mismatch: 'The eMitra ID does not match the existing SafeWork partner profile.',
  sso_partner_link_conflict: 'This SafeWork partner account is linked to a different LSP. Contact support.',
  sso_partner_account_inactive: 'This SafeWork partner account is suspended or inactive. Contact support.',
  sso_state_expired_or_replayed: 'This sign-in link has expired or was already used. Return to 1StopAksh and click Avail Service again.',
};

export default function LspSsoCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [message, setMessage] = useState('Completing secure sign-in…');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const providerError = searchParams.get('error');
    const code = searchParams.get('code') || '';
    const state = searchParams.get('state') || '';
    if (providerError || !code || !state) {
      setMessage(providerError ? 'Sign-in was cancelled or denied by 1StopAksh.' : 'The sign-in response is incomplete. Return to 1StopAksh and try again.');
      setFailed(true);
      return () => { cancelled = true; };
    }

    void (async () => {
      let data;
      try {
        data = await completeLspSso(code, state);
      } catch (error: unknown) {
        if (cancelled) return;
        const reason = error instanceof Error ? error.message : 'sso_failed';
        setMessage(safeMessages[reason] || 'Could not complete 1StopAksh sign-in. Return to the portal and try again.');
        setFailed(true);
        return;
      }
      if (cancelled) return;

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (sessionError) {
        setMessage('Sign-in succeeded, but SafeWork could not start your session. Please try again.');
        setFailed(true);
        return;
      }

      const session: LspSession = {
        lspId: data.lsp.id,
        code: data.lsp.code,
        name: data.lsp.name,
        state: data.lsp.state,
        sessionExp: Number(data.expires_at) || Math.floor(Date.now() / 1000) + 3600,
        emitraId: data.operator?.emitra_id || null,
        mobile: data.operator?.mobile || null,
        launchNonce: null,
      };
      setLspSession(session);
      const { data: profile } = await supabase.from('partner_profiles').select('submitted_at,lsp_verified_at').eq('user_id', data.user_id).maybeSingle();
      if (cancelled) return;
      navigate(emitraLaunchDestination(profile?.submitted_at, profile?.lsp_verified_at), { replace: true });
    })();
    return () => { cancelled = true; };
  }, [navigate, searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center"><CardTitle>{failed ? 'Sign-in could not be completed' : 'SafeWork Global'}</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground" role="status">{!failed && <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />}{message}</p>
          {failed && <div className="flex flex-col gap-2"><Button asChild><Link to="/lsp/sso/login">Try 1StopAksh sign-in again</Link></Button><Button asChild variant="outline"><Link to="/emitra/login">Use SafeWork sign-in</Link></Button></div>}
        </CardContent>
      </Card>
    </div>
  );
}
