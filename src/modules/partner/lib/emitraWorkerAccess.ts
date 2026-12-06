/** Registration/approval is not an Add Worker prerequisite; admin restrictions still apply. */
export function emitraCanAddWorkers(status: string | null | undefined, enabled = true): boolean {
  return !!status && enabled && status !== 'suspended' && status !== 'rejected';
}