import { AdminWorkerProfileDialog } from "@/components/admin/AdminWorkerProfile";
import { workerRegistrationSource } from "@/lib/adminWorkerSource";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Search, Eye, MapPin, Briefcase, Share2, Store, Download, UserPlus } from "lucide-react";
import WorkerShareDialog from "@/components/admin/WorkerShareDialog";
import WorkerExportDialog from "@/components/admin/WorkerExportDialog";
import AddAdLeadDialog from "@/components/admin/AddAdLeadDialog";
import type { WorkerExportSource } from "@/lib/exportWorkersPdf";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { displayableEmail } from "@/lib/workerAuthEmail";
import AdminDeleteUserButton from "@/components/admin/AdminDeleteUserButton";
import AdminPagination from "@/components/admin/AdminPagination";
import { useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface WorkerRow {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  joined: string;
  skills: string[];
  experience_years: number | null;
  country: string | null;
  onboarding_completed: boolean;
  application_count: number;
  profile: Record<string, unknown> | null;
  createdBy: WorkerCreator | null;
  applied_job_title?: string | null;
  applied_country?: string | null;
  service_charge?: number | null;
}

interface WorkerCreator {
  label: string;
  name: string | null;
  code: string | null;
  emitraId: string | null;
}

interface WorkerApplicationDetail {
  id: string;
  status: string;
  applied_at: string | null;
  title: string;
  country: string | null;
  serviceCharge: number | null;
}

interface WorkerChangeDetail {
  id: string;
  actor_kind: string;
  area: string;
  action: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor_name: string | null;
}

function applicationStatusLabel(status: string): string {
  if (status === "SUPERSEDED") return "Changed job";
  if (status === "PENDING") return "Pending";
  const words = status.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { dateStyle: "medium" });
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

interface JobEmbed {
  title?: string | null;
  country?: string | null;
  service_charge?: number | null;
  applied_service_charge?: number | null;
}

function jobInfoFromEmbed(jobs: JobEmbed | JobEmbed[] | null, appliedServiceCharge?: number | null): { title: string; country: string | null; serviceCharge: number | null } {
  if (!jobs) return { title: "Untitled job", country: null, serviceCharge: null };
  const row = Array.isArray(jobs) ? jobs[0] : jobs;
  return {
    title: row?.title || "Untitled job",
    country: row?.country || null,
    serviceCharge: appliedServiceCharge ?? row?.applied_service_charge ?? row?.service_charge ?? null,
  };
}

function changeSentence(row: WorkerChangeDetail): string {
  const by = row.actor_name
    ? `by ${row.actor_name}`
    : row.actor_kind === "partner"
      ? "by a partner"
      : "by the worker";
  const when = formatWhen(row.created_at);

  let what: string;
  if (row.action === "created" && row.field === "Profile") {
    what = "Profile created";
  } else if (row.field === "Application" && row.action === "created") {
    what = `Applied to ${row.new_value || "a job"}`;
  } else if (row.field === "Job") {
    what = row.old_value
      ? `Changed job from ${row.old_value} to ${row.new_value || "another job"}`
      : `Chose ${row.new_value || "a job"}`;
  } else if (row.area === "document" && row.action === "created") {
    what = `Uploaded ${row.field}${row.new_value ? ` (${row.new_value})` : ""}`;
  } else if (row.area === "document" && row.action === "removed") {
    what = `Removed ${row.field}${row.old_value ? ` (${row.old_value})` : ""}`;
  } else if (row.area === "document" && row.action === "updated") {
    what = `Replaced ${row.field}${row.new_value ? ` (${row.new_value})` : ""}`;
  } else if (row.field === "Test 1" && row.new_value) {
    what = `Test 1 completed, score ${row.new_value}`;
  } else if (!row.old_value && row.new_value) {
    what = `${row.field} set to ${row.new_value}`;
  } else if (row.old_value && !row.new_value) {
    what = `${row.field} cleared (was ${row.old_value})`;
  } else {
    what = `${row.field} changed from ${row.old_value || "—"} to ${row.new_value || "—"}`;
  }

  return `${what} · ${by} · ${when}`;
}

function firstText(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

function creatorDetails(creator: WorkerCreator): string | null {
  const parts = [creator.name, creator.code, creator.emitraId ? `ID ${creator.emitraId}` : null].filter(
    (part): part is string => !!part,
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

function creatorSummary(creator: WorkerCreator): string {
  const details = creatorDetails(creator);
  return details ? `${creator.label} · ${details}` : creator.label;
}

function toExportSource(worker: WorkerRow): WorkerExportSource {
  return {
    id: worker.id,
    email: worker.email,
    fullName: worker.full_name,
    phone: worker.phone,
    joined: worker.joined,
    applicationCount: worker.application_count,
    createdBy: worker.createdBy ? creatorSummary(worker.createdBy) : "",
    profile: worker.profile,
  };
}

interface PartnerCentreRow {
  id: string;
  center_name: string | null;
  agency_name: string | null;
  owner_name: string | null;
  partner_code: string | null;
  emitra_id: string | null;
}

interface PartnerOrgRow {
  id: string;
  code: string | null;
  typeCode: string | null;
  typeName: string | null;
  companyName: string | null;
}

function creatorForWorker(
  wp: { source_type?: string | null; source_partner_id?: string | null; added_by_org_id?: string | null } | undefined,
  centres: Map<string, PartnerCentreRow>,
  orgs: Map<string, PartnerOrgRow>,
): WorkerCreator | null {
  if (!wp) return null;
  const sourceType = wp.source_type;
  const centre = wp.source_partner_id ? centres.get(wp.source_partner_id) : undefined;
  const org = wp.added_by_org_id ? orgs.get(wp.added_by_org_id) : undefined;
  const partnerSourced = sourceType === "emitra" || sourceType === "partner" || !!wp.source_partner_id || !!wp.added_by_org_id;
  if (!partnerSourced) return null;

  const emitraId = firstText(centre?.emitra_id);
  const isEmitra = sourceType === "emitra" || org?.typeCode === "SEN" || !!emitraId;
  return {
    label: isEmitra ? "E-Mitra" : firstText(org?.typeName) || "Partner",
    name: firstText(centre?.center_name, org?.companyName, centre?.agency_name, centre?.owner_name),
    code: firstText(org?.code, centre?.partner_code),
    emitraId,
  };
}

async function loadPartnerCentres(profileIds: string[]): Promise<Map<string, PartnerCentreRow>> {
  const map = new Map<string, PartnerCentreRow>();
  if (profileIds.length === 0) return map;
  const { data } = await supabase
    .from("partner_profiles")
    .select("id, center_name, agency_name, owner_name, partner_code, emitra_id")
    .in("id", profileIds);
  for (const row of data || []) map.set(row.id, row);
  return map;
}

async function loadPartnerOrgs(orgIds: string[]): Promise<Map<string, PartnerOrgRow>> {
  const map = new Map<string, PartnerOrgRow>();
  if (orgIds.length === 0) return map;
  const { data: orgs } = await supabase
    .from("partners")
    .select("id, partner_code, partner_type_id")
    .in("id", orgIds);
  const rows = orgs || [];
  const typeIds = Array.from(new Set(rows.map((row) => row.partner_type_id)));
  const [{ data: types }, { data: extras }] = await Promise.all([
    typeIds.length
      ? supabase.from("partner_types").select("id, code, name").in("id", typeIds)
      : Promise.resolve({ data: [] as { id: string; code: string; name: string }[] }),
    supabase.from("partner_profiles_ext").select("partner_id, company_name").in("partner_id", orgIds),
  ]);
  const typeById = new Map((types || []).map((type) => [type.id, type]));
  const nameByOrg = new Map((extras || []).map((extra) => [extra.partner_id, extra.company_name]));
  for (const row of rows) {
    const type = typeById.get(row.partner_type_id);
    map.set(row.id, {
      id: row.id,
      code: row.partner_code,
      typeCode: type?.code ?? null,
      typeName: type?.name ?? null,
      companyName: nameByOrg.get(row.id) ?? null,
    });
  }
  return map;
}

type WorkerStatusFilter = "all" | "onboarded" | "pending";

/** Most ids per related table that a search expands to, to keep the request URL bounded. */
/** Rows fetched per request when exporting every matching worker (ids go into `.in()` filters). */
const EXPORT_CHUNK = 200;

type WorkerProfileRow = Database["public"]["Tables"]["worker_profiles"]["Row"];

// Narrow RPC typing until the generated database types include
// supabase/migrations/20261223122000_admin_worker_list.sql.
type WorkerPageRpc = (
  name: "admin_list_workers_page",
  args: { p_search: string | null; p_status: WorkerStatusFilter; p_limit: number; p_offset: number },
) => PromiseLike<{ data: { user_id: string; total: number }[] | null; error: { message: string } | null }>;
type WorkerCountsRpc = (
  name: "admin_worker_counts",
) => PromiseLike<{ data: { total: number; onboarded: number; pending: number } | null; error: { message: string } | null }>;

type ApplicationEmbedRow = { worker_id: string; applied_at: string | null; applied_service_charge: number | null; jobs: JobEmbed | JobEmbed[] | null };

/** Every application for the given workers, newest first, paged past the response cap. */
async function applicationsForWorkers(workerIds: string[]): Promise<ApplicationEmbedRow[]> {
  const rows: ApplicationEmbedRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("job_applications")
      .select("id, worker_id, applied_at, applied_service_charge, jobs(title, country, service_charge)")
      .in("worker_id", workerIds)
      .order("applied_at", { ascending: false, nullsFirst: false })
      .order("id")
      .range(rows.length, rows.length + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...(data as unknown as ApplicationEmbedRow[]));
    if (data.length < 1000) return rows;
  }
}

/**
 * One page of workers: accounts holding the worker role, newest first, paged and
 * searched on the server (admin_list_workers_page). A worker without a
 * worker_profiles row still appears, as pending onboarding. Contact details and
 * applications are joined for this page's ids only.
 */
async function fetchWorkersPage({ from, to, search }: PagedFetchArgs, statusFilter: WorkerStatusFilter) {
  const listRpc = supabase.rpc as unknown as WorkerPageRpc;
  const { data: page, error } = await listRpc.call(supabase, "admin_list_workers_page", {
    p_search: search || null,
    p_status: statusFilter,
    p_limit: to - from + 1,
    p_offset: from,
  });
  if (error) throw new Error(error.message);
  const ids = (page || []).map((r) => r.user_id);
  const total = page?.length ? Number(page[0].total) : from === 0 ? 0 : null;
  if (ids.length === 0) return { rows: [] as WorkerRow[], total };

  const { data: wpData, error: wpError } = await supabase.from("worker_profiles").select("*").in("user_id", ids);
  if (wpError) throw new Error(wpError.message);
  const wpById = new Map<string, WorkerProfileRow>((wpData || []).map((w) => [w.user_id, w]));
  const wps: (WorkerProfileRow | undefined)[] = ids.map((id) => wpById.get(id));
  const workerIds = ids;

  const profileIds = Array.from(new Set(wps.map((w) => w?.source_partner_id).filter((id): id is string => !!id)));
  const orgIds = Array.from(new Set(wps.map((w) => w?.added_by_org_id).filter((id): id is string => !!id)));
  const [profilesRes, applications, centres, orgs] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name, phone, created_at").in("id", workerIds),
    applicationsForWorkers(workerIds),
    loadPartnerCentres(profileIds),
    loadPartnerOrgs(orgIds),
  ]);
  if (profilesRes.error) throw new Error(profilesRes.error.message);
  const profileById = new Map((profilesRes.data || []).map((p) => [p.id, p]));

  const appCounts: Record<string, number> = {};
  const primaryApps: Record<string, { title: string; country: string | null; serviceCharge: number | null }> = {};
  applications.forEach((a) => {
    appCounts[a.worker_id] = (appCounts[a.worker_id] || 0) + 1;
    if (!primaryApps[a.worker_id]) primaryApps[a.worker_id] = jobInfoFromEmbed(a.jobs, a.applied_service_charge);
  });

  const rows: WorkerRow[] = ids.map((userId, index) => {
    const wp = wps[index];
    const p = profileById.get(userId);
    const skills = [
      ...(wp?.primary_work_type ? [wp.primary_work_type] : []),
      ...(wp?.secondary_skills || []),
    ];
    const primaryApp = primaryApps[userId];
    const createdAt = p?.created_at ?? wp?.created_at;
    return {
      id: userId,
      email: displayableEmail(p?.email) || "",
      full_name: p?.full_name ?? null,
      phone: p?.phone ?? null,
      joined: createdAt ? new Date(createdAt).toLocaleDateString() : "—",
      skills,
      experience_years: wp?.years_of_experience ?? null,
      country: wp?.country ?? wp?.current_location ?? null,
      onboarding_completed: wp?.onboarding_completed ?? false,
      application_count: appCounts[userId] || 0,
      profile: (wp ?? {}) as unknown as Record<string, unknown>,
      createdBy: creatorForWorker(wp, centres, orgs),
      applied_job_title: primaryApp?.title || null,
      applied_country: primaryApp?.country || null,
      service_charge: primaryApp?.serviceCharge ?? null,
    };
  });
  return { rows, total };
}

async function headCount(build: () => PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count, error } = await build();
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export default function AdminWorkers() {
  const [searchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<WorkerStatusFilter>("all");
  const list = useAdminPagedList<WorkerRow>({
    key: "admin-workers",
    fetchPage: (args) => fetchWorkersPage(args, statusFilter),
    filters: [statusFilter],
  });
  const workers = list.rows;
  const { setSearchInput } = list;
  const initialQuery = searchParams.get("q");
  // Global admin search links here as /admin/workers?q=<name>: open the list filtered.
  useEffect(() => {
    if (initialQuery) setSearchInput(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply the link's query once per change of `q`
  }, [initialQuery]);
  const statsQuery = useQuery({
    queryKey: ["admin-workers-stats"],
    queryFn: async () => {
      const countsRpc = supabase.rpc as unknown as WorkerCountsRpc;
      const [countsRes, applications] = await Promise.all([
        countsRpc.call(supabase, "admin_worker_counts"),
        headCount(() => supabase.from("job_applications").select("id", { count: "exact", head: true })),
      ]);
      if (countsRes.error) throw new Error(countsRes.error.message);
      const { total, onboarded, pending } = countsRes.data ?? { total: 0, onboarded: 0, pending: 0 };
      return { total, onboarded, applications, pending };
    },
  });
  const stats = statsQuery.data;
  const fetchWorkers = () => {
    void list.reload();
    void statsQuery.refetch();
  };
  const [exportingAll, setExportingAll] = useState(false);
  /** Export every worker matching the current search and filter, not just this page. */
  const exportAllMatching = async () => {
    setExportingAll(true);
    try {
      const all: WorkerRow[] = [];
      for (;;) {
        const { rows } = await fetchWorkersPage({ from: all.length, to: all.length + EXPORT_CHUNK - 1, search: list.search }, statusFilter);
        all.push(...rows);
        if (rows.length < EXPORT_CHUNK) break;
      }
      if (all.length === 0) {
        toast.error("No workers to export");
        return;
      }
      setExportWorkers(all);
    } catch (err) {
      console.error(err);
      toast.error("Could not load workers for export");
    } finally {
      setExportingAll(false);
    }
  };
  const [viewWorker, setViewWorker] = useState<WorkerRow | null>(null);
  const [shareWorker, setShareWorker] = useState<WorkerRow | null>(null);
  const [exportWorkers, setExportWorkers] = useState<WorkerRow[] | null>(null);
  const [addLeadOpen, setAddLeadOpen] = useState(false);

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">Workers</h1>
      <p className="text-muted-foreground text-sm mb-6">
        All registered workers, skills, and application activity{stats ? ` — ${stats.total.toLocaleString("en-IN")} total` : ""}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Total", value: stats?.total },
          { label: "Onboarded", value: stats?.onboarded },
          { label: "Applications", value: stats?.applications },
          { label: "Pending Onboarding", value: stats?.pending },
        ].map((s) => (
          <Card key={s.label} className="p-3 text-center">
            <p className="text-2xl font-bold text-primary">{s.value?.toLocaleString("en-IN") ?? "—"}</p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search name, email, phone, skills, centre..." className="pl-9" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as WorkerStatusFilter)}>
          <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Workers</SelectItem>
            <SelectItem value="onboarded">Onboarded</SelectItem>
            <SelectItem value="pending">Pending Onboarding</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" disabled={exportingAll || list.total === 0} onClick={() => void exportAllMatching()}>
          <Download className="h-4 w-4 mr-2" /> {exportingAll ? "Preparing…" : "Export"}
        </Button>
        <Button onClick={() => setAddLeadOpen(true)} className="gap-1.5 bg-gradient-to-r from-pink-600 via-rose-600 to-indigo-600 text-white hover:opacity-95 shadow-sm">
          <UserPlus className="h-4 w-4" /> Add Ad / DM Lead
        </Button>
      </div>

      {list.loading ? (
        <p className="text-muted-foreground">Loading workers...</p>
      ) : list.error ? (
        <Card className="p-8 text-center">
          <p className="text-destructive mb-3">Could not load workers: {list.error.message}</p>
          <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : workers.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">No workers found</Card>
      ) : (
        <div className="space-y-3">
          {workers.map((w) => (
            <Card key={w.id} className="p-4 md:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className="font-semibold truncate"><button className="text-left hover:underline" onClick={() => setViewWorker(w)}>{w.full_name || "Unnamed Worker"}</button></h3>
                    <Badge variant={w.onboarding_completed ? "default" : "secondary"}>
                      {w.onboarding_completed ? "Onboarded" : "Pending"}
                    </Badge>
                    {w.application_count > 0 && (
                      <Badge variant="outline">{w.application_count} applications</Badge>
                    )}
                    {w.applied_country && (
                      <Badge variant="secondary" className="text-xs font-normal">
                        {w.applied_country}
                      </Badge>
                    )}
                    {w.service_charge != null && (
                      <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
                        ₹{Number(w.service_charge).toLocaleString("en-IN")}
                      </Badge>
                    )}
                    <Badge variant="outline">{workerRegistrationSource(w.profile)}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{w.email || w.phone || "No contact email yet"}</p>
                  <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                    {w.applied_job_title && (
                      <span className="flex items-center gap-1 font-medium text-foreground">
                        <Briefcase className="h-3 w-3 text-primary" />
                        {w.applied_job_title}
                      </span>
                    )}
                    {w.country && (
                      <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{w.country}</span>
                    )}
                    {w.experience_years != null && (
                      <span className="flex items-center gap-1"><Briefcase className="h-3 w-3" />{w.experience_years} yrs exp</span>
                    )}
                    <span>Joined {w.joined}</span>
                    {w.createdBy && creatorDetails(w.createdBy) && (
                      <span className="flex items-center gap-1">
                        <Store className="h-3 w-3" />
                        {creatorDetails(w.createdBy)}
                      </span>
                    )}
                  </div>
                  {w.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {Array.from(new Set(w.skills)).slice(0, 4).map((s, idx) => (
                        <Badge key={`${s}-${idx}`} variant="outline" className="text-xs">{s}</Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="outline" size="sm" onClick={() => setExportWorkers([w])}>
                    <Download className="h-4 w-4 mr-1" /> Export
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShareWorker(w)}>
                    <Share2 className="h-4 w-4 mr-1" /> Share
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setViewWorker(w)}>
                    <Eye className="h-4 w-4 mr-1" /> View
                  </Button>
                  <AdminDeleteUserButton
                    userId={w.id}
                    userRole="worker"
                    userLabel={w.full_name || w.email || w.phone || "this worker"}
                    onDeleted={() => {
                      if (viewWorker?.id === w.id) setViewWorker(null);
                      fetchWorkers();
                    }}
                  />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={workers.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="workers" />
      )}

      <WorkerShareDialog
        open={!!shareWorker}
        onOpenChange={(next) => { if (!next) setShareWorker(null); }}
        workerId={shareWorker?.id || ''}
        workerName={shareWorker?.full_name || shareWorker?.phone || 'this worker'}
      />

      <WorkerExportDialog
        open={!!exportWorkers}
        onOpenChange={(next) => { if (!next) setExportWorkers(null); }}
        workers={(exportWorkers || []).map(toExportSource)}
      />

      <AdminWorkerProfileDialog workerId={viewWorker?.id || null} name={viewWorker?.full_name || undefined} onClose={() => setViewWorker(null)} />
      <AddAdLeadDialog open={addLeadOpen} onOpenChange={setAddLeadOpen} onLeadAdded={() => void fetchWorkers()} />
    </DashboardLayout>
  );
}
