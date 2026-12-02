import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { setLspSession } from '../services/lspSession';
import { completeEncryptedLspLaunch } from '../services/lspSsoProvider';
import type { LspSession } from '../types/lsp.types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

const LAUNCH_ERRORS: Record<string, string> = {
  sso_encrypted_payload_expired: 'This 1StopAksh sign-in link has expired. Open SafeWork again from 1StopAksh.',
  sso_state_expired_or_replayed: 'This 1StopAksh sign-in link was already used. Open SafeWork again from 1StopAksh.',
  sso_email_missing: '1StopAksh did not share an email address for your account. Please contact 1StopAksh support.',
  sso_partner_account_inactive: 'Your SafeWork partner account is inactive. Please contact SafeWork support.',
  sso_existing_account_link_required: 'This email is already used by another SafeWork account. Please contact SafeWork support.',
  sso_partner_link_conflict: 'This account is linked to another partner network. Please contact SafeWork support.',
  sso_not_configured: '1StopAksh sign-in is not available right now. Please try again later.',
  sso_provider_unavailable: 'Could not reach 1StopAksh to verify your sign-in. Please try again.',
};

/** Reads one query parameter from the raw URL so base64 `+` characters are not turned into spaces. */
function readRawParam(...names: string[]): string {
  for (const name of names) {
    const raw = window.location.search.match(new RegExp(`[?&]${name}=([^&#]*)`, 'i'))?.[1];
    if (raw) {
      try { return decodeURIComponent(raw); } catch { return ''; }
    }
  }
  return '';
}

/** encData from `?encData=` or the legacy `/akshLogin/encData=` path, plus the 1StopAksh launch JWT. */
function readLaunchParams() {
  let encData = readRawParam('encData');
  if (!encData) {
    const pathValue = window.location.pathname.match(/\/encData=([^/]+)$/i)?.[1] ?? '';
    try { encData = decodeURIComponent(pathValue); } catch { encData = ''; }
  }
  // The parameter name for the JWT is not confirmed yet; accept the likely spellings.
  const jwtToken = readRawParam('jwt_token', 'jwtToken', 'token', 'jwt');
  return { encData, jwtToken };
}

export default function AkshLoginPage() {
  const navigate = useNavigate();
  const started = useRef(false);
  const [message, setMessage] = useState('Verifying your 1StopAksh sign-in…');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const { encData, jwtToken } = readLaunchParams();
    // Remove the launch payload from browser history before sending it to SafeWork.
    window.history.replaceState({}, document.title, window.location.pathname.replace(/\/encData=.*$/i, ''));
    if (!encData || !jwtToken) {
      setMessage('The 1StopAksh sign-in response is missing. Return to the portal and try again.');
      setFailed(true);
      return;
    }

    void (async () => {
      try {
        const data = await completeEncryptedLspLaunch(encData, jwtToken);
        const { error } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
        if (error) throw new Error('session_start_failed');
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
        const { data: profile } = await supabase.from('partner_profiles').select('submitted_at').eq('user_id', data.user_id).maybeSingle();
        navigate(profile?.submitted_at ? '/emitra/dashboard' : '/emitra/register', { replace: true });
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        setMessage(LAUNCH_ERRORS[code] ?? 'Could not verify your 1StopAksh sign-in. Return to the portal and try again.');
        setFailed(true);
      }
    })();
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center"><CardTitle>{failed ? 'Sign-in could not be completed' : 'SafeWork Global'}</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground" role="status">{!failed && <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />}{message}</p>
          {failed && <div className="flex flex-col gap-2"><Button onClick={() => window.history.back()}>Return to 1StopAksh</Button><Button asChild variant="outline"><Link to="/emitra/login">Use SafeWork sign-in</Link></Button></div>}
        </CardContent>
      </Card>
    </div>
  );
}
