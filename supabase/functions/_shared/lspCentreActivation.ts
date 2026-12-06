/** Verified provider sign-in activates pending centres, never overrides admin restrictions. */
export const LSP_ACTIVATABLE_STATUSES = ['applied', 'under_review'] as const;

export function shouldActivateLspCentre(status: string | null | undefined): boolean {
  return LSP_ACTIVATABLE_STATUSES.some((candidate) => candidate === status);
}