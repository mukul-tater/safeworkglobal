export function emitraLaunchDestination(
  submittedAt: string | null | undefined,
  lspVerifiedAt?: string | null,
): string {
  return submittedAt || lspVerifiedAt ? '/emitra/dashboard' : '/emitra/register';
}
