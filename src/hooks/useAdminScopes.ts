import { useQuery } from '@tanstack/react-query';
import { hasAdminScope, loadMyAdminScopes } from '@/lib/adminConsole';
import type { AdminScope } from '@/lib/adminQueues';

/**
 * The signed-in admin's scopes. The server enforces them; the UI uses this only
 * to hide actions the server would refuse.
 */
export function useAdminScopes() {
  const query = useQuery({
    queryKey: ['admin-my-scopes'],
    queryFn: loadMyAdminScopes,
    staleTime: 5 * 60_000,
  });
  const scopes = query.data ?? null;
  return {
    scopes,
    loading: query.isLoading,
    error: query.error as Error | null,
    can: (scope: AdminScope) => hasAdminScope(scopes, scope),
  };
}
