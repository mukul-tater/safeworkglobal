import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, FileText, ExternalLink } from "lucide-react";
import JobApplicationAnswersDialog from "@/components/admin/JobApplicationAnswersDialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface ApplicationRow {
  id: string;
  status: string;
  applied_at: string;
  worker_id: string;
  worker_name: string;
  worker_email: string;
  job_id: string;
  job_title: string;
  job_location: string;
  company_name: string;
  resume_url: string | null;
  cover_letter: string | null;
}

/** Most ids per related table that a search expands to, to keep the request URL bounded. */
const SEARCH_ID_LIMIT = 80;
const COUNTED_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

/** Resolve a search over worker / job / company names to an `or()` filter on application ids. */
async function applicationSearchFilter(search: string): Promise<string | null> {
  const q = escapeIlike(search);
  const [workers, jobs, employers] = await Promise.all([
    supabase.from("profiles").select("id").or(`full_name.ilike.%${q}%,email.ilike.%${q}%`).limit(SEARCH_ID_LIMIT),
    supabase.from("jobs").select("id").or(`title.ilike.%${q}%,location.ilike.%${q}%`).limit(SEARCH_ID_LIMIT),
    supabase.from("employer_profiles").select("user_id").ilike("company_name", `%${q}%`).limit(SEARCH_ID_LIMIT),
  ]);
  const failed = workers.error || jobs.error || employers.error;
  if (failed) throw new Error(failed.message);
  const parts: string[] = [];
  if (workers.data?.length) parts.push(`worker_id.in.(${workers.data.map((r) => r.id).join(",")})`);
  if (jobs.data?.length) parts.push(`job_id.in.(${jobs.data.map((r) => r.id).join(",")})`);
  if (employers.data?.length) parts.push(`employer_id.in.(${employers.data.map((r) => r.user_id).join(",")})`);
  return parts.length ? parts.join(",") : null;
}

async function fetchApplicationsPage({ from, to, search }: PagedFetchArgs, statusFilter: string) {
  let query = supabase
    .from("job_applications")
    .select("id, status, applied_at, worker_id, job_id, employer_id, resume_url, cover_letter", { count: "exact" })
    .order("applied_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .range(from, to);
  if (statusFilter !== "all") query = query.ilike("status", statusFilter);
  if (search) {
    const filter = await applicationSearchFilter(search);
    if (!filter) return { rows: [] as ApplicationRow[], total: 0 };
    query = query.or(filter);
  }
  const { data: apps, error, count } = await query;
  if (error) throw new Error(error.message);
  if (!apps?.length) return { rows: [] as ApplicationRow[], total: count ?? 0 };

  // Related data for this page's ids only.
  const workerIds = [...new Set(apps.map((a) => a.worker_id))];
  const jobIds = [...new Set(apps.map((a) => a.job_id))];
  const employerIds = [...new Set(apps.map((a) => a.employer_id).filter((id): id is string => Boolean(id)))];
  const [{ data: profiles }, { data: jobs }, { data: employers }] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name").in("id", workerIds),
    supabase.from("jobs").select("id, title, location").in("id", jobIds),
    employerIds.length
      ? supabase.from("employer_profiles").select("user_id, company_name").in("user_id", employerIds)
      : Promise.resolve({ data: [] as { user_id: string; company_name: string | null }[] }),
  ]);
  const profileById = new Map((profiles || []).map((p) => [p.id, p]));
  const jobById = new Map((jobs || []).map((j) => [j.id, j]));
  const employerById = new Map((employers || []).map((e) => [e.user_id, e]));

  const rows: ApplicationRow[] = apps.map((a) => {
    const worker = profileById.get(a.worker_id);
    const job = jobById.get(a.job_id);
    const employer = a.employer_id ? employerById.get(a.employer_id) : undefined;
    return {
      id: a.id,
      status: a.status,
      applied_at: a.applied_at ? new Date(a.applied_at).toLocaleDateString() : "—",
      worker_id: a.worker_id,
      worker_name: worker?.full_name || "Unknown Worker",
      worker_email: worker?.email || "—",
      job_id: a.job_id,
      job_title: job?.title || "Unknown Job",
      job_location: job?.location || "—",
      company_name: employer?.company_name || "Unknown Company",
      resume_url: a.resume_url,
      cover_letter: a.cover_letter,
    };
  });
  return { rows, total: count ?? null };
}

async function countApplications(status?: string) {
  let query = supabase.from("job_applications").select("id", { count: "exact", head: true });
  if (status) query = query.ilike("status", status);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export default function AdminApplications() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState("all");
  const [answersTarget, setAnswersTarget] = useState<ApplicationRow | null>(null);
  const list = useAdminPagedList<ApplicationRow>({
    key: "admin-applications",
    fetchPage: (args) => fetchApplicationsPage(args, statusFilter),
    filters: [statusFilter],
  });
  const countsQuery = useQuery({
    queryKey: ["admin-applications-counts"],
    queryFn: async () => {
      const [total, ...byStatus] = await Promise.all([countApplications(), ...COUNTED_STATUSES.map((s) => countApplications(s))]);
      return { total, byStatus: Object.fromEntries(COUNTED_STATUSES.map((s, i) => [s, byStatus[i]])) as Record<string, number> };
    },
  });
  const statusCounts = countsQuery.data?.byStatus ?? {};
  const totalCount = countsQuery.data?.total;
  const fetchApplications = () => Promise.all([list.reload(), countsQuery.refetch()]);

  const handleStatusChange = async (id: string, newStatus: string) => {
    try {
      const { error } = await supabase
        .from("job_applications")
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
      toast.success(`Application marked as ${newStatus}`);
      void fetchApplications();
    } catch (err) {
      console.error(err);
      toast.error("Failed to update status");
    }
  };

  const getStatusVariant = (status: string) => {
    switch (status.toUpperCase()) {
      case "APPROVED": case "ACCEPTED": case "HIRED": return "default";
      case "PENDING": case "SUBMITTED": return "secondary";
      case "REJECTED": case "WITHDRAWN": return "destructive";
      default: return "outline";
    }
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">Job Applications</h1>
      <p className="text-muted-foreground text-sm mb-6">
        All worker job applications across the platform{totalCount != null ? ` — ${totalCount.toLocaleString("en-IN")} total` : ""}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Card className="p-3 text-center">
          <p className="text-2xl font-bold text-primary">{totalCount ?? "—"}</p>
          <p className="text-xs text-muted-foreground">Total</p>
        </Card>
        {["PENDING", "APPROVED", "REJECTED"].map((s) => (
          <Card key={s} className="p-3 text-center">
            <p className="text-2xl font-bold">{statusCounts[s] ?? "—"}</p>
            <p className="text-xs text-muted-foreground">{s}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search worker, job, company..." className="pl-9" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="PENDING">Pending</SelectItem>
            <SelectItem value="APPROVED">Approved</SelectItem>
            <SelectItem value="REJECTED">Rejected</SelectItem>
            <SelectItem value="WITHDRAWN">Withdrawn</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {list.loading ? (
        <p className="text-muted-foreground">Loading applications...</p>
      ) : list.error ? (
        <Card className="p-8 text-center">
          <p className="text-destructive mb-3">Could not load applications: {list.error.message}</p>
          <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : list.rows.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">No applications found</Card>
      ) : (
        <div className="space-y-3">
          {list.rows.map((a) => (
            <Card key={a.id} className="p-4 md:p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className="font-semibold">{a.worker_name}</h3>
                    <Badge variant={getStatusVariant(a.status)}>{a.status}</Badge>
                  </div>
                  <p className="text-sm">
                    Applied for <span className="font-medium">{a.job_title}</span> at {a.company_name}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {a.job_location} · {a.worker_email} · Applied {a.applied_at}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {a.resume_url && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={a.resume_url} target="_blank" rel="noopener noreferrer">
                        <FileText className="h-4 w-4 mr-1" /> Resume
                      </a>
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setAnswersTarget(a)}>
                    <FileText className="h-4 w-4 mr-1" /> Details
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => navigate(`/jobs/${a.job_id}`)}>
                    <ExternalLink className="h-4 w-4 mr-1" /> Job
                  </Button>
                  {a.status === "PENDING" && (
                    <>
                      <Button size="sm" onClick={() => handleStatusChange(a.id, "APPROVED")}>Approve</Button>
                      <Button variant="destructive" size="sm" onClick={() => handleStatusChange(a.id, "REJECTED")}>Reject</Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="applications" />
      )}
      <JobApplicationAnswersDialog
        open={!!answersTarget}
        onOpenChange={(open) => { if (!open) setAnswersTarget(null); }}
        applicationId={answersTarget?.id ?? null}
        jobId={answersTarget?.job_id ?? null}
        workerName={answersTarget?.worker_name ?? ""}
        jobTitle={answersTarget?.job_title ?? ""}
      />
    </DashboardLayout>
  );
}
