import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Network } from 'lucide-react';

const sb = supabase as any;

export default function LspPortalLoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    if (!isAuthenticated) {
      const result = await login(email.trim(), password);
      if (!result.success) {
        setLoading(false);
        setError(result.error || 'Sign-in failed.');
        return;
      }
    }
    const { data, error: accessError } = await sb.rpc('lsp_my_portal_access');
    setLoading(false);
    if (accessError || !data?.length) {
      setError('This account has not been granted LSP portal access. Contact SafeWork support.');
      return;
    }
    toast.success('Signed in to the LSP portal');
    navigate('/lsp/portal', { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10"><Network className="h-6 w-6 text-primary" /></div>
          <CardTitle>SafeWork LSP portal</CardTitle>
          <p className="text-sm text-muted-foreground">Sign in with the SafeWork account authorized by your LSP administrator.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            {!isAuthenticated && <>
              <div className="space-y-2"><Label htmlFor="lsp-email">Email</Label><Input id="lsp-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="lsp-password">Password</Label><Input id="lsp-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></div>
            </>}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <Button className="w-full" disabled={loading}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{isAuthenticated ? 'Continue' : 'Sign in'}</Button>
          </form>
          <p className="mt-4 text-center text-xs text-muted-foreground"><Link className="underline" to="/reset-password">Forgot password?</Link></p>
        </CardContent>
      </Card>
    </div>
  );
}
