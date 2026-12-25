import { useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { bindMobilePath } from '@/lib/mobileVerification';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { partnerContactMobile, requiresPartnerContact } from '@/lib/partnerContact';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function PartnerContactGate({ children, requireMobileVerified = false }: { children: ReactNode; requireMobileVerified?: boolean }) {
  const { user, logout, isMobileVerified, profileLoading } = useAuth();
  const [mobile, setMobile] = useState('');
  const [issue, setIssue] = useState('');
  const query = useQuery({ queryKey: ['partner-contact', user?.id], queryFn: async () => {
    const { data, error } = await supabase.from('partner_profiles').select('source_lsp_id,lsp_verified_at,mobile,status').eq('user_id', user!.id).maybeSingle();
    if (error) throw new Error('Could not load your partner contact. Please retry.');
    return data;
  }, enabled: !!user?.id, staleTime: 0, refetchOnWindowFocus: true });
  const save = useMutation({ mutationFn: async () => {
    const valid = partnerContactMobile(mobile);
    if (!valid) throw new Error('Enter a valid 10-digit Indian mobile number.');
    const { error } = await supabase.rpc('partner_save_contact_mobile', { p_mobile: valid });
    if (error) throw new Error(error.message);
    const refreshed = await query.refetch();
    if (refreshed.error) throw refreshed.error;
    if (requiresPartnerContact(refreshed.data)) throw new Error('Contact was not saved. Please retry.');
  }, onError: (error: Error) => setIssue(error.message) });
  if (query.isLoading) return <div className="p-12 text-center" role="status">Checking partner contact…</div>;
  if (query.isError) return <div className="p-12 space-y-4 text-center"><p role="alert">{query.error.message}</p><Button onClick={() => void query.refetch()}>Retry contact</Button><Button variant="outline" onClick={() => void logout()}>Logout</Button></div>;
  if (query.data?.status === 'suspended' || query.data?.status === 'rejected') return <div className="p-12 space-y-4 text-center"><p role="alert">Your partner account is inactive.</p><Button onClick={() => void logout()}>Logout</Button></div>;
  const verifiedLaunch = !!(query.data?.source_lsp_id && query.data?.lsp_verified_at);
  if (!verifiedLaunch && requireMobileVerified) {
    if (profileLoading) return <p role="status">Checking mobile verification…</p>;
    let sessionVerified = false;
    try { sessionVerified = sessionStorage.getItem(`swg_mobile_verified_${user?.id}`) === '1'; } catch { /* unavailable */ }
    if (!isMobileVerified && !sessionVerified) return <Navigate to={bindMobilePath('partner')} replace />;
  }
  if (!requiresPartnerContact(query.data)) return <>{children}</>;
  return <Dialog open><DialogContent className="[&>button]:hidden" onEscapeKeyDown={e => e.preventDefault()} onPointerDownOutside={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}>
    <DialogTitle>Add your mobile number</DialogTitle>
    <DialogDescription>Your 1StopAksh account did not provide a saved mobile number. Save your contact number to continue. No separate partner registration is required.</DialogDescription>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); setIssue(''); save.mutate(); }}>
      <div className="space-y-2"><Label htmlFor="partner-contact-mobile">Partner mobile number</Label><Input id="partner-contact-mobile" type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={e => setMobile(e.target.value)} maxLength={20} /></div>
      {issue && <p className="text-sm text-destructive" role="alert">{issue}</p>}
      <p className="text-xs text-muted-foreground">This saves your contact number; it does not mark it OTP-verified.</p>
      <Button type="submit" disabled={save.isPending} className="w-full">{save.isPending ? 'Saving…' : 'Save and continue'}</Button>
      <Button type="button" variant="outline" className="w-full" onClick={() => void logout()}>Logout</Button>
    </form>
  </DialogContent></Dialog>;
}
