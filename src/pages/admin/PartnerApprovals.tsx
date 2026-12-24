import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList } from "@/hooks/useAdminPagedList";
import { useAuth } from "@/contexts/AuthContext";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Eye, Search, ShieldOff, ShieldCheck, Store, Loader2, KeyRound } from "lucide-react";
import { toast } from "sonner";
import PartnerApprovalFlow from "@/components/admin/PartnerApprovalFlow";
import { adminSetPartnerPassword, adminSetUserEnabled } from "@/services/AdminService";
import AdminDeleteUserButton from "@/components/admin/AdminDeleteUserButton";
import { PASSWORD_HINT, passwordSignupIssue, sanitizePasswordInput } from "@/lib/validations/password";

type Partner = Database["public"]["Tables"]["partner_profiles"]["Row"];
type PartnerStatus = Database["public"]["Enums"]["partner_status"];
type PartnerPatch = Database["public"]["Tables"]["partner_profiles"]["Update"];

/**
 * Server-side form of isAdminEmitraVisible (src/lib/adminEmitraVisibility.ts):
 * submitted centres, or provider-verified centres launched without registration.
 */
const VISIBLE_FILTER = "submitted_at.not.is.null,and(lsp_verified_at.not.is.null,source_lsp_id.not.is.null)";
const DOC_FIELDS = [
  "aadhaar_front_url", "aadhaar_back_url", "pan_card_url", "shop_photo_url",
  "emitra_certificate_url", "address_proof_url", "owner_photo_url",
] as const;

const STATUS_TABS: readonly { key: "active" | "disabled" | "other"; label: string; statuses: PartnerStatus[] }[] = [
  { key: "active", label: "Active", statuses: ["approved", "active"] },
  { key: "disabled", label: "Disabled", statuses: ["suspended"] },
  { key: "other", label: "Not active", statuses: ["applied", "under_review", "rejected"] },
];

const BUCKET = "partner-documents";

export default function PartnerApprovals() {
  const { user } = useAuth();
  const [tab, setTab] = useState<(typeof STATUS_TABS)[number]["key"]>("active");
  const [selected, setSelected] = useState<Partner | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [actionDialog, setActionDialog] = useState<null | { action: "disable" | "enable"; partner: Partner }>(null);
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);
  const [passwordPartner, setPasswordPartner] = useState<Partner | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const tabStatuses = STATUS_TABS.find(t => t.key === tab)?.statuses ?? [];
  const list = useAdminPagedList<Partner>({
    key: "emitra-centres",
    filters: [tab],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase
        .from("partner_profiles")
        .select("*", { count: "exact" })
        .or(VISIBLE_FILTER)
        .in("status", tabStatuses)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (search) {
        const term = escapeIlike(search);
        query = query.or(
          ["center_name", "owner_name", "email", "mobile", "district", "state", "partner_code"]
            .map(c => `${c}.ilike.%${term}%`).join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      return { rows: data ?? [], total: count };
    },
  });

  const tabCounts = useQuery({
    queryKey: ["admin-emitra-centre-counts"],
    queryFn: async () => {
      const entries = await Promise.all(STATUS_TABS.map(async t => {
        const { count, error } = await supabase
          .from("partner_profiles")
          .select("id", { count: "exact", head: true })
          .or(VISIBLE_FILTER)
          .in("status", t.statuses);
        if (error) throw new Error(error.message);
        return [t.key, count ?? 0] as const;
      }));
      return Object.fromEntries(entries) as Record<string, number>;
    },
  });

  // Global admin search links here as /admin/partners?q=<name>: open the list filtered.
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get("q");
  const { setSearchInput } = list;
  useEffect(() => {
    if (initialQuery) setSearchInput(initialQuery);
  }, [initialQuery, setSearchInput]);

  const fetchRows = async () => {
    await Promise.all([list.reload(), tabCounts.refetch()]);
  };

  // Global admin search links here as /admin/partners?partner=<id>: open that centre on its own tab.
  const partnerParam = searchParams.get("partner");
  useEffect(() => {
    if (!partnerParam) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from("partner_profiles")
        .select("*")
        .eq("id", partnerParam)
        .maybeSingle();
      if (cancelled) return;
      if (error || !data) {
        toast.error("That partner could not be opened.");
        return;
      }
      const owningTab = STATUS_TABS.find(t => t.statuses.includes(data.status));
      if (owningTab) setTab(owningTab.key);
      void openDetail(data);
    })();
    return () => {
      cancelled = true;
    };
  }, [partnerParam]);

  const openDetail = async (p: Partner) => {
    setSelected(p);
    setSignedUrls({});
    const next: Record<string, string> = {};
    await Promise.all(DOC_FIELDS.map(async f => {
      const path = p[f];
      if (!path) return;
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
      if (data?.signedUrl) next[f] = data.signedUrl;
    }));
    setSignedUrls(next);
  };

  const submitAction = async () => {
    if (!actionDialog || !user) return;
    const { action, partner } = actionDialog;
    if (action === "disable" && !reason.trim()) {
      toast.error("Please provide a reason");
      return;
    }
    setActing(true);
    try {
      if (partner.user_id) {
        const { error: accessError } = await adminSetUserEnabled(
          partner.user_id,
          action === "enable",
          action === "disable" ? reason.trim() : (reason.trim() || "Enabled by admin"),
        );
        if (accessError) throw new Error(accessError);
      }

      const patch: PartnerPatch = { reviewed_by: user.id, reviewed_at: new Date().toISOString() };
      if (action === "disable") {
        patch.status = "suspended";
        patch.rejection_reason = reason;
      } else {
        patch.status = "active";
        patch.rejection_reason = null;
        patch.approved_by = user.id;
        patch.approved_at = new Date().toISOString();
      }

      const { error } = await supabase.from("partner_profiles").update(patch).eq("id", partner.id);
      if (error) throw error;

      // The partner_profiles audit trigger records this status change and its
      // rejection_reason in admin_actions, so no client-side log row is written.

      // Notify partner
      await supabase.from("notifications").insert({
        user_id: partner.user_id,
        type: "partner_status",
        title: action === "disable" ? "Centre disabled" : "Centre enabled",
        message: action === "disable"
          ? (reason || "Your centre has been turned off. Contact SafeWork support.")
          : "Your centre is active again. Sign in at /emitra/login.",
        is_read: false,
      });

      toast.success("Action recorded");
      setActionDialog(null);
      setReason("");
      setSelected(null);
      await fetchRows();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setActing(false);
    }
  };

  const closePasswordDialog = () => {
    setPasswordPartner(null);
    setNewPassword("");
    setConfirmPassword("");
  };

  const submitPassword = async () => {
    if (!passwordPartner) return;
    const issue = passwordSignupIssue(newPassword);
    if (issue) {
      toast.error(issue);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    setSavingPassword(true);
    try {
      const result = await adminSetPartnerPassword(passwordPartner.id, newPassword);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      await supabase.from("notifications").insert({
        user_id: passwordPartner.user_id,
        type: "partner_status",
        title: "Centre password changed",
        message: "SafeWork set a new password for this centre. Sign in at /emitra/login with the password shared with you.",
        is_read: false,
      });
      toast.success("Password updated. Share it with the centre. They sign in at /emitra/login.");
      closePasswordDialog();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change password");
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">E-Mitra centres</h1>
      <p className="text-muted-foreground text-sm mb-4">Turn a centre off or back on, or set a new login password. Verified 1StopAksh centres are active without separate registration.</p>

      <div className="mb-6">
        <PartnerApprovalFlow compact />
      </div>

      <div className="relative mb-4 max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search by center, owner, email, mobile, district…" aria-label="Search centres" className="pl-9" value={list.searchInput} onChange={e => list.setSearchInput(e.target.value)} />
      </div>

      <Tabs value={tab} onValueChange={v => setTab(v as (typeof STATUS_TABS)[number]["key"])}>
        <TabsList className="mb-4 flex flex-wrap h-auto">
          {STATUS_TABS.map(t => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label}{" "}
              <Badge variant="secondary" className="ml-2 text-[10px]">
                {tabCounts.data ? tabCounts.data[t.key].toLocaleString("en-IN") : "…"}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>

        {STATUS_TABS.map(t => (
          <TabsContent key={t.key} value={t.key} className="space-y-3">
            {list.error ? (
              <Card className="p-12 text-center space-y-3">
                <p className="text-sm text-destructive">Could not load centres: {list.error.message}</p>
                <Button size="sm" variant="outline" onClick={() => list.reload()}>Retry</Button>
              </Card>
            ) : list.loading ? (
              <div className="text-center py-12 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
            ) : list.rows.length === 0 ? (
              <Card className="p-12 text-center text-muted-foreground">
                <Store className="h-10 w-10 mx-auto mb-2 opacity-40" />
                <p>No partners in this view.</p>
              </Card>
            ) : list.rows.map(p => (
              <Card key={p.id} className="p-4 md:p-5">
                <div className="flex flex-col sm:flex-row justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="font-semibold text-base truncate">{p.center_name || "Unnamed Center"}</h3>
                      <Badge variant="outline">{p.status}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{p.owner_name} · {p.mobile}</p>
                    <p className="text-xs text-muted-foreground">{[p.district, p.state, p.pincode].filter(Boolean).join(", ")}</p>
                    {p.submitted_at && <p className="text-xs text-muted-foreground mt-1">Submitted {new Date(p.submitted_at).toLocaleDateString()}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => openDetail(p)}><Eye className="h-4 w-4 mr-1" /> View</Button>
                    <Button variant="outline" size="sm" onClick={() => setPasswordPartner(p)}><KeyRound className="h-4 w-4 mr-1" /> Password</Button>
                  </div>
                </div>
              </Card>
            ))}
            {!list.error && (
              <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length}
                hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="centres" />
            )}
          </TabsContent>
        ))}
      </Tabs>

      {/* Detail dialog */}
      <Dialog open={!!selected} onOpenChange={o => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><Store className="h-5 w-5" /> {selected.center_name}</DialogTitle>
                <DialogDescription>Submitted {selected.submitted_at && new Date(selected.submitted_at).toLocaleString()}</DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                <Section title="Business">
                  <KV k="Partner ID" v={selected.partner_code} />
                  <KV k="E-Mitra ID" v={selected.emitra_id} />
                  <KV k="Owner" v={selected.owner_name} />
                  <KV k="Mobile" v={selected.mobile} />
                  <KV k="Mobile verified" v={selected.mobile_verified ? "Yes" : "No"} />
                  <KV k="Email" v={selected.email} />
                  <KV k="Kiosk" v={selected.center_name} />
                  <KV k="Address" v={[selected.address, selected.village_city, selected.district, selected.state, selected.pincode].filter(Boolean).join(", ")} />
                </Section>

                <Section title="Infrastructure">
                  <KV k="Computer" v={selected.has_computer ? "Yes" : "No"} />
                  <KV k="Scanner" v={selected.has_scanner ? "Yes" : "No"} />
                  <KV k="Printer" v={selected.has_printer ? "Yes" : "No"} />
                  <KV k="Internet" v={selected.has_internet ? "Yes" : "No"} />
                  <KV k="Worker Categories" v={(selected.worker_categories || []).join(", ")} />
                </Section>

                <Section title="Identity">
                  <KV k="Aadhaar" v={selected.aadhaar_number && `XXXX-XXXX-${String(selected.aadhaar_number).slice(-4)}`} />
                  <KV k="PAN" v={selected.pan_number} />
                </Section>

                <Section title="Documents">
                  <div className="grid grid-cols-2 gap-3 col-span-2">
                    {(["emitra_certificate_url","pan_card_url","address_proof_url","shop_photo_url","owner_photo_url","aadhaar_front_url","aadhaar_back_url"] as const).map(f => (
                      <div key={f} className="border rounded-lg p-2">
                        <p className="text-xs text-muted-foreground mb-1 capitalize">{f.replace(/_url$/, "").replace(/_/g, " ")}</p>
                        {signedUrls[f] ? (
                          <a href={signedUrls[f]} target="_blank" rel="noreferrer" className="block">
                            {/\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(signedUrls[f]) ? (
                              <img src={signedUrls[f]} alt={f} className="h-32 w-full object-cover rounded" />
                            ) : (
                              <span className="text-primary text-sm underline">Open file</span>
                            )}
                          </a>
                        ) : (
                          <p className="text-xs text-destructive">Missing</p>
                        )}
                      </div>
                    ))}
                  </div>
                </Section>

                <Section title="Business Details">
                  <KV k="Years in operation" v={selected.years_in_operation} />
                  <KV k="Monthly footfall" v={selected.monthly_footfall} />
                  <KV k="Services" v={(selected.services_offered || []).join(", ")} />
                  <KV k="Passport service" v={selected.offers_passport_service ? "Yes" : "No"} />
                  <KV k="Doc scanning" v={selected.offers_doc_scanning ? "Yes" : "No"} />
                  <KV k="Worker registration support" v={selected.offers_worker_registration ? "Yes" : "No"} />
                </Section>

                <Section title="Bank">
                  <KV k="Account holder" v={selected.account_holder} />
                  <KV k="Account no." v={selected.account_number && `••••${String(selected.account_number).slice(-4)}`} />
                  <KV k="IFSC" v={selected.ifsc} />
                  <KV k="UPI ID" v={selected.upi_id} />
                </Section>

                {selected.rejection_reason && (
                  <Card className="p-3 bg-destructive/5 border-destructive/30 text-sm">
                    <p className="font-medium text-destructive mb-1">Previous reason</p>
                    <p>{selected.rejection_reason}</p>
                  </Card>
                )}
              </div>

              <DialogFooter className="flex flex-wrap gap-2 pt-4 border-t mt-4">
                <Button variant="outline" onClick={() => setPasswordPartner(selected)}>
                  <KeyRound className="h-4 w-4 mr-1" /> Change password
                </Button>
                {(selected.status === "approved" || selected.status === "active") ? (
                  <Button variant="destructive" onClick={() => setActionDialog({ action: "disable", partner: selected })}>
                    <ShieldOff className="h-4 w-4 mr-1" /> Disable
                  </Button>
                ) : (
                  <Button onClick={() => setActionDialog({ action: "enable", partner: selected })}>
                    <ShieldCheck className="h-4 w-4 mr-1" /> Enable
                  </Button>
                )}
                {selected.user_id && (
                  <AdminDeleteUserButton
                    userId={selected.user_id}
                    userRole="partner"
                    userLabel={selected.center_name || selected.owner_name || selected.mobile || "this centre"}
                    variant="destructive"
                    label="Delete"
                    onDeleted={() => {
                      setSelected(null);
                      void fetchRows();
                    }}
                  />
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!passwordPartner} onOpenChange={o => { if (!o) closePasswordDialog(); }}>
        <DialogContent>
          {passwordPartner && (
            <>
              <DialogHeader>
                <DialogTitle>Change password</DialogTitle>
                <DialogDescription>
                  Sets a new login for {passwordPartner.center_name || "this centre"}. They keep the same mobile and email. Current sessions are signed out.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {passwordPartner.owner_name ? `${passwordPartner.owner_name} · ` : ""}
                  {passwordPartner.mobile || "No mobile"}
                  {passwordPartner.email ? ` · ${passwordPartner.email}` : ""}
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="partner-new-password">New password</Label>
                  <Input
                    id="partner-new-password"
                    type="text"
                    value={newPassword}
                    onChange={e => setNewPassword(sanitizePasswordInput(e.target.value))}
                    placeholder={PASSWORD_HINT}
                    autoComplete="new-password"
                  />
                  <p className="text-xs text-muted-foreground">{PASSWORD_HINT}. Share this with the centre. It is not shown again.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="partner-confirm-password">Confirm password</Label>
                  <Input
                    id="partner-confirm-password"
                    type="text"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(sanitizePasswordInput(e.target.value))}
                    placeholder="Type the password again"
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <DialogFooter className="mt-2">
                <Button variant="outline" onClick={closePasswordDialog} disabled={savingPassword}>Cancel</Button>
                <Button onClick={submitPassword} disabled={savingPassword}>
                  {savingPassword && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                  Save password
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Action confirmation */}
      <Dialog open={!!actionDialog} onOpenChange={o => { if (!o) { setActionDialog(null); setReason(""); } }}>
        <DialogContent>
          {actionDialog && (
            <>
              <DialogHeader>
                <DialogTitle>{actionDialog.action === "disable" ? "Disable centre" : "Enable centre"}</DialogTitle>
                <DialogDescription>
                  {actionDialog.action === "disable"
                    ? "The centre cannot log in or add workers. Workers already created stay in SafeWork."
                    : "The centre can log in again and add workers. They keep the same account."}
                </DialogDescription>
              </DialogHeader>
              {actionDialog.action === "disable" && (
                <div className="space-y-1.5 mt-2">
                  <label className="text-sm font-medium">
                    Reason <span className="text-destructive">*</span>
                  </label>
                  <Textarea rows={3} value={reason} onChange={e => setReason(e.target.value)}
                    placeholder="Explain why this centre is being turned off…" />
                </div>
              )}
              <DialogFooter className="mt-4">
                <Button variant="outline" onClick={() => { setActionDialog(null); setReason(""); }}>Cancel</Button>
                <Button onClick={submitAction} disabled={acting} variant={actionDialog.action === "disable" ? "destructive" : "default"}>
                  {acting && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                  Confirm
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-sm font-semibold mb-2">{title}</h4>
      <div className="grid grid-cols-2 gap-2 text-sm">{children}</div>
    </div>
  );
}
function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <span className="text-muted-foreground">{k}:</span> <span>{v || "—"}</span>
    </div>
  );
}