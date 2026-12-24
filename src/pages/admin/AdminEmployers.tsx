import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Search, Eye, Building2, Plus, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import AdminDeleteUserButton from "@/components/admin/AdminDeleteUserButton";
import { adminCreateEmployer } from "@/services/AdminService";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";
import { passwordSignupIssue, PASSWORD_HINT, sanitizePasswordInput } from "@/lib/validations/password";

interface EmployerRow {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  joined: string;
  company_name: string | null;
  industry: string | null;
  country: string | null;
  onboarding_completed: boolean;
  job_count: number;
  active_jobs: number;
  profile: Record<string, unknown> | null;
}

/** Most ids per related table that a search expands to, to keep the request URL bounded. */
const SEARCH_ID_LIMIT = 100;

/** Resolve a search over contact and company fields to employer user ids. */
async function employerSearchIds(search: string): Promise<string[]> {
  const q = escapeIlike(search);
  const [profiles, companies] = await Promise.all([
    supabase.from("profiles").select("id").or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`).limit(SEARCH_ID_LIMIT),
    supabase.from("employer_profiles").select("user_id").or(`company_name.ilike.%${q}%,industry.ilike.%${q}%,country.ilike.%${q}%`).limit(SEARCH_ID_LIMIT),
  ]);
  const failed = profiles.error || companies.error;
  if (failed) throw new Error(failed.message);
  return [...new Set([...(profiles.data || []).map((r) => r.id), ...(companies.data || []).map((r) => r.user_id)])];
}

/** Every job row (employer_id, status) for the given employers, paged past the response cap. */
async function jobsForEmployers(employerIds: string[]) {
  const rows: { employer_id: string; status: string | null }[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("jobs")
      .select("id, employer_id, status")
      .in("employer_id", employerIds)
      .order("id")
      .range(rows.length, rows.length + 999);
    if (error) throw new Error(error.message);
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function fetchEmployersPage({ from, to, search }: PagedFetchArgs) {
  let query = supabase
    .from("user_roles")
    .select("user_id, created_at", { count: "exact" })
    .eq("role", "employer")
    .order("created_at", { ascending: false, nullsFirst: false })
    .order("user_id")
    .range(from, to);
  if (search) {
    const ids = await employerSearchIds(search);
    if (!ids.length) return { rows: [] as EmployerRow[], total: 0 };
    query = query.in("user_id", ids);
  }
  const { data: roles, error, count } = await query;
  if (error) throw new Error(error.message);
  const employerIds = (roles || []).map((r) => r.user_id);
  if (employerIds.length === 0) return { rows: [] as EmployerRow[], total: count ?? 0 };

  // Related data for this page's employers only.
  const [profilesRes, employerProfilesRes, jobs] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name, phone, created_at").in("id", employerIds),
    supabase.from("employer_profiles").select("*").in("user_id", employerIds),
    jobsForEmployers(employerIds),
  ]);
  if (profilesRes.error) throw new Error(profilesRes.error.message);
  if (employerProfilesRes.error) throw new Error(employerProfilesRes.error.message);

  const jobCounts: Record<string, number> = {};
  const activeCounts: Record<string, number> = {};
  jobs.forEach((j) => {
    jobCounts[j.employer_id] = (jobCounts[j.employer_id] || 0) + 1;
    if (j.status === "ACTIVE") activeCounts[j.employer_id] = (activeCounts[j.employer_id] || 0) + 1;
  });
  const profileById = new Map((profilesRes.data || []).map((p) => [p.id, p]));
  const employerProfileById = new Map((employerProfilesRes.data || []).map((e) => [e.user_id, e]));

  const rows: EmployerRow[] = employerIds.flatMap((id) => {
    const p = profileById.get(id);
    if (!p) return [];
    const ep = employerProfileById.get(id);
    return [{
      id: p.id,
      email: p.email,
      full_name: p.full_name,
      phone: p.phone,
      joined: new Date(p.created_at).toLocaleDateString(),
      company_name: ep?.company_name ?? null,
      industry: ep?.industry ?? null,
      country: ep?.country ?? null,
      onboarding_completed: ep?.onboarding_completed ?? false,
      job_count: jobCounts[p.id] || 0,
      active_jobs: activeCounts[p.id] || 0,
      profile: ep ?? null,
    }];
  });
  return { rows, total: count ?? null };
}

async function headCount(build: () => PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count, error } = await build();
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export default function AdminEmployers() {
  const list = useAdminPagedList<EmployerRow>({ key: "admin-employers", fetchPage: fetchEmployersPage });
  const employers = list.rows;
  const statsQuery = useQuery({
    queryKey: ["admin-employers-stats"],
    queryFn: async () => {
      const [total, onboarded, jobs, activeJobs] = await Promise.all([
        headCount(() => supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "employer")),
        headCount(() => supabase.from("employer_profiles").select("id", { count: "exact", head: true }).eq("onboarding_completed", true)),
        headCount(() => supabase.from("jobs").select("id", { count: "exact", head: true }).not("employer_id", "is", null)),
        headCount(() => supabase.from("jobs").select("id", { count: "exact", head: true }).not("employer_id", "is", null).eq("status", "ACTIVE")),
      ]);
      return { total, onboarded, jobs, activeJobs };
    },
  });
  const stats = statsQuery.data;
  const fetchEmployers = () => {
    void list.reload();
    void statsQuery.refetch();
  };
  const [viewEmployer, setViewEmployer] = useState<EmployerRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    companyName: "",
    phone: "",
  });

  const resetCreateForm = () => {
    setForm({ fullName: "", email: "", password: "", companyName: "", phone: "" });
  };

  const handleCreateEmployer = async (e: FormEvent) => {
    e.preventDefault();
    const fullName = form.fullName.trim();
    const email = form.email.trim().toLowerCase();
    const password = form.password;
    if (!fullName) {
      toast.error("Contact name is required");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Enter a valid email address");
      return;
    }
    const passwordIssue = passwordSignupIssue(password);
    if (passwordIssue) {
      toast.error(passwordIssue);
      return;
    }

    setCreating(true);
    const result = await adminCreateEmployer({
      fullName,
      email,
      password,
      companyName: form.companyName.trim() || undefined,
      phone: form.phone.trim() || undefined,
    });
    setCreating(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`Employer created. They can sign in at /employer/login with ${result.data?.email}.`);
    resetCreateForm();
    setCreateOpen(false);
    fetchEmployers();
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold mb-2">Employers</h1>
          <p className="text-muted-foreground text-sm">
            All employer accounts, companies, and job postings{stats ? ` — ${stats.total.toLocaleString("en-IN")} total` : ""}
          </p>
        </div>
        <Button className="shrink-0" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4 mr-1" /> Create employer
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Total", value: stats?.total },
          { label: "Onboarded", value: stats?.onboarded },
          { label: "Jobs Posted", value: stats?.jobs },
          { label: "Active Jobs", value: stats?.activeJobs },
        ].map((s) => (
          <Card key={s.label} className="p-3 text-center">
            <p className="text-2xl font-bold text-primary">{s.value?.toLocaleString("en-IN") ?? "—"}</p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </Card>
        ))}
      </div>

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search company, contact, email..." className="pl-9" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
      </div>

      {list.loading ? (
        <p className="text-muted-foreground">Loading employers...</p>
      ) : list.error ? (
        <Card className="p-8 text-center">
          <p className="text-destructive mb-3">Could not load employers: {list.error.message}</p>
          <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : employers.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">No employers found</Card>
      ) : (
        <div className="space-y-3">
          {employers.map((e) => (
            <Card key={e.id} className="p-4 md:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className="font-semibold truncate">{e.company_name || e.full_name || "Unnamed Employer"}</h3>
                    <Badge variant={e.onboarding_completed ? "default" : "secondary"}>
                      {e.onboarding_completed ? "Onboarded" : "Pending"}
                    </Badge>
                    {e.job_count > 0 && (
                      <Badge variant="outline">{e.active_jobs}/{e.job_count} active jobs</Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">{e.email}</p>
                  <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                    {e.industry && <span className="flex items-center gap-1"><Building2 className="h-3 w-3" />{e.industry}</span>}
                    {e.country && <span>{e.country}</span>}
                    <span>Joined {e.joined}</span>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="outline" size="sm" onClick={() => setViewEmployer(e)}>
                    <Eye className="h-4 w-4 mr-1" /> View
                  </Button>
                  <AdminDeleteUserButton
                    userId={e.id}
                    userRole="employer"
                    userLabel={e.company_name || e.full_name || e.email || "this employer"}
                    onDeleted={() => {
                      if (viewEmployer?.id === e.id) setViewEmployer(null);
                      fetchEmployers();
                    }}
                  />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={employers.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="employers" />
      )}

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) resetCreateForm();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create employer</DialogTitle>
            <DialogDescription>
              Creates a login they can use at /employer/login. They still complete company onboarding after sign-in.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateEmployer} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="employer-name">Contact name *</Label>
              <Input
                id="employer-name"
                value={form.fullName}
                onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                placeholder="Person who will log in"
                autoComplete="name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="employer-email">Email *</Label>
              <Input
                id="employer-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="name@company.com"
                autoComplete="email"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="employer-password">Temporary password *</Label>
              <Input
                id="employer-password"
                type="text"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: sanitizePasswordInput(e.target.value) }))}
                placeholder={PASSWORD_HINT}
                autoComplete="new-password"
              />
              <p className="text-xs text-muted-foreground">{PASSWORD_HINT}. Share this with the employer.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="employer-company">Company name</Label>
              <Input
                id="employer-company"
                value={form.companyName}
                onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="employer-phone">Phone</Label>
              <Input
                id="employer-phone"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="Optional"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
                Create employer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewEmployer} onOpenChange={() => setViewEmployer(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{viewEmployer?.company_name || "Employer Profile"}</DialogTitle>
          </DialogHeader>
          {viewEmployer && (
            <div className="space-y-3 text-sm">
              <p><span className="font-medium">Contact:</span> {viewEmployer.full_name || "—"}</p>
              <p><span className="font-medium">Email:</span> {viewEmployer.email}</p>
              <p><span className="font-medium">Phone:</span> {viewEmployer.phone || "—"}</p>
              <p><span className="font-medium">Industry:</span> {viewEmployer.industry || "—"}</p>
              <p><span className="font-medium">Country:</span> {viewEmployer.country || "—"}</p>
              <p><span className="font-medium">Jobs Posted:</span> {viewEmployer.job_count} ({viewEmployer.active_jobs} active)</p>
              {viewEmployer.profile && (
                <pre className="text-xs bg-muted p-3 rounded-lg overflow-x-auto">
                  {JSON.stringify(viewEmployer.profile, null, 2)}
                </pre>
              )}
              <div className="flex justify-end pt-2">
                <AdminDeleteUserButton
                  userId={viewEmployer.id}
                  userRole="employer"
                  userLabel={viewEmployer.company_name || viewEmployer.full_name || viewEmployer.email || "this employer"}
                  variant="destructive"
                  label="Delete User"
                  onDeleted={() => {
                    setViewEmployer(null);
                    fetchEmployers();
                  }}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
