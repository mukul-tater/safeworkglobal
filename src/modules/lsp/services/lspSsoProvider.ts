import { supabase } from '@/integrations/supabase/client';

export type LspSsoIdentity = {
  lsp: { id: string; code: string; name: string; state: string };
  operator: { emitra_id: string | null; mobile?: string; name?: string };
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  user_id: string;
};

async function invoke(action: 'start' | 'callback' | 'encrypted_launch', input: Record<string, string> = {}) {
  const result = await supabase.functions.invoke('lsp-sso', { body: { action, ...input } });
  if (!result.error) return result.data;
  const context = (result.error as { context?: unknown }).context;
  if (context instanceof Response) {
    try { return await context.json(); } catch { /* handled by caller */ }
  }
  throw result.error;
}

export async function startLspSso(): Promise<string> {
  const data = await invoke('start');
  if (!data?.authorization_url || typeof data.authorization_url !== 'string') {
    throw new Error(typeof data?.error === 'string' ? data.error : 'sso_failed');
  }
  return data.authorization_url;
}

export async function completeLspSso(code: string, state: string): Promise<LspSsoIdentity> {
  const data = await invoke('callback', { code, state });
  if (!data?.access_token || !data?.refresh_token || !data?.lsp || !data?.operator) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'sso_failed');
  }
  return data as LspSsoIdentity;
}

/** Sends the opaque 1StopAksh encData to SafeWork's server, which verifies it with 1StopAksh. */
export async function completeEncryptedLspLaunch(encData: string): Promise<LspSsoIdentity> {
  const data = await invoke('encrypted_launch', { encData });
  if (!data?.access_token || !data?.refresh_token || !data?.lsp || !data?.operator) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'sso_failed');
  }
  return data as LspSsoIdentity;
}
