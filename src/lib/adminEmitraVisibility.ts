type CentreRegistration = {
  submitted_at?: string | null;
  lsp_verified_at?: string | null;
  source_lsp_id?: string | null;
};

/** Provider-verified centres do not need a separate registration submission. */
export function isAdminEmitraVisible(centre: CentreRegistration): boolean {
  return Boolean(centre.submitted_at || (centre.lsp_verified_at && centre.source_lsp_id));
}