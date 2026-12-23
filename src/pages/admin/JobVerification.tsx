import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useCallback } from "react";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList } from "@/hooks/useAdminPagedList";
import { adminRecords } from "@/lib/adminRecords";
import { adminJobQuizPaper } from "@/lib/adminJobQuiz";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import EditJob from "./EditJob";
import AdminQuizCms from "./AdminQuizCms";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye, CheckCircle, XCircle, Trash2, Pencil, Plus, IndianRupee, Loader2, Share2, Users, Search } from "lucide-react";
import ShareJobDialog, { type ShareJobTarget } from "@/components/jobs/ShareJobDialog";
import { listAdminJobShares, type JobShareRow } from "@/lib/jobShare";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { adminDeleteJob, adminUpdateJob } from "@/services/AdminService";
import { useNavigate } from "react-router-dom";
import PostedByBadge from "@/components/jobs/PostedByBadge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatServiceChargePlusGst,
  resolveServiceChargeInr,
  SERVICE_CHARGE_MAX_INR,
  SERVICE_CHARGE_MIN_INR,
} from "@/lib/jobServiceCharge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Job {
  id: string;
  slug: string | null;
  title: string;
  company_name: string;
  status: string;
  posted_at: string;
  location: string;
  employer_id: string;
  posted_by_role: string;
  service_charge: number;
  country: string | null;
  description: string;
  quiz_skill_code: string | null;
}

const JOB_COLUMNS = 'id,slug,title,status,posted_at,location,employer_id,posted_by_role,service_charge,country,description,quiz_skill_code';
type JobRecord = Omit<Job, 'company_name'> & { company_name?: string };

/** Attach employer company names for the given jobs only, in one query. */
async function withCompanies(records: JobRecord[]): Promise<Job[]> {
  const employerIds = [...new Set(records.map((job) => job.employer_id).filter(Boolean))];
  const companies = new Map<string, string>();
  if (employerIds.length) {
    const { data, error } = await supabase.from('employer_profiles').select('user_id,company_name').in('user_id', employerIds);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) if (row.company_name) companies.set(row.user_id, row.company_name);
  }
  return records.map((job) => ({
    ...job,
    company_name: companies.get(job.employer_id) || 'Not provided',
    posted_by_role: job.posted_by_role || 'employer',
    service_charge: resolveServiceChargeInr(job.service_charge),
  }));
}

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : (error as { message?: string } | null)?.message || fallback;

export default function JobVerification() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [dirty, setDirty] = useState(false);
  const onDirtyChange = useCallback((value: boolean) => setDirty(value), []);
  const postedByFilter = params.get('postedBy') || 'all';
  const statusFilter = params.get('status') || '';
  const countryFilter = params.get('country') || '';
  const jobList = useAdminPagedList<Job>({
    key: 'admin-jobs',
    filters: [postedByFilter, statusFilter, countryFilter],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase
        .from('jobs')
        .select(JOB_COLUMNS, { count: 'exact' })
        .order('posted_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .range(from, to);
      if (postedByFilter === 'employer') query = query.or('posted_by_role.eq.employer,posted_by_role.is.null');
      else if (postedByFilter !== 'all') query = query.eq('posted_by_role', postedByFilter);
      if (statusFilter) query = query.eq('status', statusFilter);
      if (countryFilter) query = query.eq('country', countryFilter);
      if (search) {
        const term = escapeIlike(search);
        const { data: employers, error: employerError } = await supabase
          .from('employer_profiles').select('user_id').ilike('company_name', `%${term}%`).limit(200);
        if (employerError) throw new Error(employerError.message);
        const clauses = ['title', 'location', 'status', 'slug'].map((c) => `${c}.ilike.%${term}%`);
        if (employers?.length) clauses.push(`employer_id.in.(${employers.map((e) => e.user_id).join(',')})`);
        query = query.or(clauses.join(','));
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      return { rows: await withCompanies((data ?? []) as unknown as JobRecord[]), total: count };
    },
  });
  const jobs = jobList.rows;
  const loading = jobList.loading;
  // Filter options cover every job, not just the current page (two light columns, read completely).
  const facets = useQuery({ queryKey: ['admin-job-facets'], queryFn: () => adminRecords('jobs', undefined, undefined, 'id,status,country') });
  const statusOptions = Array.from(new Set((facets.data ?? []).map((job) => String(job.status || '')).filter(Boolean))).sort();
  const countryOptions = Array.from(new Set((facets.data ?? []).map((job) => job.country as string | null).filter((value): value is string => !!value))).sort();
  const manageId = params.get('manage');
  // The managed job may not be on the current page, so load it by id.
  const managedQuery = useQuery({
    queryKey: ['admin-job', manageId],
    enabled: !!manageId,
    queryFn: async () => {
      const { data, error } = await supabase.from('jobs').select(JOB_COLUMNS).eq('id', manageId as string).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const [job] = await withCompanies([data as unknown as JobRecord]);
      return job;
    },
  });
  const summary = useQuery({ queryKey: ['admin-job-question-summary'], queryFn: () => adminRecords('worker_skill_quiz_items', undefined, undefined, 'id,skill_code,active') });
  const shareQuery = useQuery({ queryKey: ['admin-job-shares'], queryFn: listAdminJobShares });
  const managedJob = managedQuery.data ?? null;
  const section = params.get('section') || 'details';
  // Jobs sharing a quiz paper are resolved from titles client-side, so read all job titles only while Q&A is open.
  const paperJobs = useQuery({
    queryKey: ['admin-job-papers'],
    enabled: !!managedJob && section === 'questions',
    queryFn: () => adminRecords('jobs', undefined, undefined, 'id,title,description,quiz_skill_code,country'),
  });
  const setParam = (key: string, value: string) => setParams((previous) => { const next = new URLSearchParams(previous); if (value) next.set(key,value); else next.delete(key); return next; });
  const openManager = (job: Job, nextSection = 'details') => { setDirty(false); setParams((previous) => { const next = new URLSearchParams(previous); next.set('manage', job.id); next.set('section',nextSection); return next; }); };
  const closeManager = () => { if (dirty && !window.confirm('Discard unsaved changes?')) return; setDirty(false); setParams((previous) => { const next = new URLSearchParams(previous); next.delete('manage'); next.delete('section'); return next; }); };
  const changeSection = (nextSection: string) => { if (dirty && !window.confirm('Discard unsaved changes?')) return; setDirty(false); if (nextSection === 'charge' && managedJob) { setFeeJob(managedJob); setFeeValue(String(managedJob.service_charge)); } setParam('section',nextSection); };
  useEffect(() => { if (!dirty) return; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; }; window.addEventListener('beforeunload',warn); return () => window.removeEventListener('beforeunload',warn); }, [dirty]);
  const [deleteJobId, setDeleteJobId] = useState<string | null>(null);
  const setPostedByFilter = (value: string) => setParam('postedBy', value);
  const search = jobList.searchInput;
  const urlSearch = params.get('search') || '';
  const { setSearchInput } = jobList;
  useEffect(() => { setSearchInput(urlSearch); }, [urlSearch, setSearchInput]);
  const setSearch = (value: string) => { setSearchInput(value); setParam('search', value); };
  const [feeJob, setFeeJob] = useState<Job | null>(null);
  const [feeValue, setFeeValue] = useState("");
  const [savingFee, setSavingFee] = useState(false);
  const [shareJob, setShareJob] = useState<ShareJobTarget | null>(null);
  const shares = shareQuery.data || [];
  const [sharesJob, setSharesJob] = useState<Job | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (managedJob && section === 'charge' && !dirty) { setFeeJob(managedJob); setFeeValue(String(managedJob.service_charge)); }
    // Re-sync only when the managed job or its saved charge changes, never while the admin is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managedJob?.id, managedJob?.service_charge, section]);

  const fetchJobs = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin-paged', 'admin-jobs'] }),
    queryClient.invalidateQueries({ queryKey: ['admin-job'] }),
    queryClient.invalidateQueries({ queryKey: ['admin-job-facets'] }),
    queryClient.invalidateQueries({ queryKey: ['admin-job-papers'] }),
  ]);

  const handleApprove = async (jobId: string) => {
    try {
      const { error } = await adminUpdateJob(jobId, {
        status: "ACTIVE",
        posted_at: new Date().toISOString(),
      });
      if (error) throw new Error(error);
      toast.success("Job approved successfully");
      fetchJobs();
    } catch (error) {
      console.error("Error approving job:", error);
      toast.error(errorMessage(error, "Failed to approve job"));
    }
  };

  const handleReject = async (jobId: string) => {
    try {
      const { error } = await adminUpdateJob(jobId, { status: "REJECTED" });
      if (error) throw new Error(error);
      toast.success("Job rejected");
      fetchJobs();
    } catch (error) {
      console.error("Error rejecting job:", error);
      toast.error(errorMessage(error, "Failed to reject job"));
    }
  };

  const openFeeDialog = (job: Job) => {
    setFeeJob(job);
    setFeeValue(String(resolveServiceChargeInr(job.service_charge)));
  };

  const handleSaveServiceCharge = async () => {
    if (!feeJob) return;
    const amount = Number(feeValue);
    if (!Number.isInteger(amount) || amount < SERVICE_CHARGE_MIN_INR || amount > SERVICE_CHARGE_MAX_INR) {
      toast.error(`Enter a whole rupee amount between ₹${SERVICE_CHARGE_MIN_INR} and ₹${SERVICE_CHARGE_MAX_INR.toLocaleString("en-IN")}`);
      return;
    }

    setSavingFee(true);
    try {
      const { error } = await adminUpdateJob(feeJob.id, { service_charge: amount });
      if (error) throw new Error(error);
      toast.success(`Service charge updated to ${formatServiceChargePlusGst(amount)}`);
      setDirty(false);
      if (!managedJob) setFeeJob(null);
      fetchJobs();
    } catch (error) {
      console.error("Error updating service charge:", error);
      toast.error(errorMessage(error, "Failed to update service charge"));
    } finally {
      setSavingFee(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteJobId) return;

    try {
      const { error } = await adminDeleteJob(deleteJobId);
      if (error) throw new Error(error);
      toast.success("Job deleted successfully");
      setDeleteJobId(null);
      fetchJobs();
    } catch (error) {
      console.error("Error deleting job:", error);
      toast.error(errorMessage(error, "Failed to delete job"));
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "ACTIVE":
        return "default";
      case "PENDING":
      case "DRAFT":
        return "secondary";
      case "REJECTED":
      case "CLOSED":
        return "destructive";
      default:
        return "outline";
    }
  };

  const sharesFor = (jobId: string) => shares.filter((row) => row.job_id === jobId);
  const openCount = (jobId: string) => sharesFor(jobId).reduce((sum, row) => sum + row.open_count, 0);
  const roleLabel = (role: string) => role.charAt(0).toUpperCase() + role.slice(1);

  const visibleJobs = jobs;

  if (loading) {
    return (
      <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
        <h1 className="text-2xl md:text-3xl font-bold mb-2">All Jobs</h1>
        <p className="text-muted-foreground">Loading jobs...</p>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-2">
            <h1 className="text-2xl md:text-3xl font-bold">All Jobs</h1>
            <Button onClick={() => navigate("/admin/post-job")} className="w-full sm:w-auto">
              <Plus className="h-4 w-4 mr-2" />
              Post a Job
            </Button>
          </div>
          <p className="text-muted-foreground text-sm mb-4">
            All job statuses, saved service charges, details and test questions — manage everything here
          </p>
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by title, company, or location..."
              aria-label="Search jobs"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2 mb-6 md:mb-8">
            {([
              { id: "all", label: "All" },
              { id: "employer", label: "Employer posted" },
              { id: "admin", label: "Admin posted" },
            ] as const).map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                variant={postedByFilter === tab.id ? "default" : "outline"}
                onClick={() => setPostedByFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 mb-4">
            <Select value={params.get('status') || '__all__'} onValueChange={(value) => setParam('status',value === '__all__' ? '' : value)}><SelectTrigger aria-label="Job status filter" className="w-full sm:w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all__">All statuses</SelectItem>{statusOptions.map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}</SelectContent></Select>
            <Select value={params.get('country') || '__all__'} onValueChange={(value) => setParam('country',value === '__all__' ? '' : value)}><SelectTrigger aria-label="Job country filter" className="w-full sm:w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all__">All countries</SelectItem>{countryOptions.map((country) => <SelectItem key={country} value={country}>{country}</SelectItem>)}</SelectContent></Select>
          </div>
          {jobList.error ? (
            <Card role="alert" className="p-8 text-center space-y-3">
              <p className="text-destructive">Could not load jobs: {jobList.error.message}</p>
              <Button onClick={() => void jobList.reload()}>Retry jobs</Button>
            </Card>
          ) : visibleJobs.length === 0 ? (
            <Card className="p-8 text-center text-muted-foreground">
              {jobList.search
                ? "No jobs match your search."
                : postedByFilter === "all" && !statusFilter && !countryFilter
                  ? "No jobs yet."
                  : "No jobs match this filter."}
            </Card>
          ) : (
          <div className="space-y-4">
            {visibleJobs.map((job) => (
              <Card key={job.id} className="p-4 md:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <h3 className="text-lg md:text-xl font-bold truncate">{job.title}</h3>
                      <Badge variant={getStatusColor(job.status)}>{job.status}</Badge>
                      <PostedByBadge role={job.posted_by_role} />
                    </div>
                    <p className="text-muted-foreground mb-1 text-sm truncate">{job.company_name}</p>
                    <p className="text-xs md:text-sm text-muted-foreground mb-1">{job.location}</p>
                    <p className="text-xs md:text-sm text-muted-foreground">
                      Posted {job.posted_at ? new Date(job.posted_at).toLocaleDateString() : "Draft"}
                    </p>
                    <p className="text-xs md:text-sm text-foreground mt-1">
                      Service charge {formatServiceChargePlusGst(job.service_charge)}
                    </p>
                    <p className="text-sm mt-1">Test paper: {adminJobQuizPaper(job)} — {summary.isLoading ? 'Loading question count…' : summary.isError ? 'Question count unavailable' : `${summary.data?.filter((q) => q.skill_code === adminJobQuizPaper(job)).length || 0} saved questions`}</p>
                    <p className="text-xs md:text-sm text-muted-foreground mt-1">
                      {openCount(job.id)} {openCount(job.id) === 1 ? "open" : "opens"} from shared links
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => navigate(`/jobs/${job.slug || job.id}`)}
                    title="View details"
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  {job.status === "ACTIVE" ? (
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setShareJob({ id: job.id, slug: job.slug, title: job.title })}
                      title="Share job"
                    >
                      <Share2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setSharesJob(job)}
                    title="Who shared this job"
                  >
                    <Users className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => openFeeDialog(job)}
                    title="Change service charge"
                  >
                    <IndianRupee className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => openManager(job)}
                    title="Edit job"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openManager(job, 'questions')}>Questions & Answers</Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setDeleteJobId(job.id)}
                    title="Delete job"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  {["PENDING", "DRAFT", "PAUSED"].includes(job.status) ? (
                    <>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => handleApprove(job.id)}
                        title="Approve job"
                      >
                        <CheckCircle className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => handleReject(job.id)}
                        title="Reject job"
                      >
                        <XCircle className="h-4 w-4" />
                      </Button>
                    </>
                  ) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>
          )}
          {!jobList.error && (
            <AdminPagination page={jobList.page} pageSize={jobList.pageSize} total={jobList.total} rowCount={jobs.length}
              hasNext={jobList.hasNext} fetching={jobList.fetching} onPageChange={jobList.setPage} noun="jobs" />
          )}

      <Dialog open={!!feeJob && !managedJob} onOpenChange={(open) => { if (!open) setFeeJob(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change service charge</DialogTitle>
            <DialogDescription>
              {feeJob ? `Set the SafeWork Global service fee for ${feeJob.title}.` : "Set the SafeWork Global service fee for this job."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="job-service-charge">Amount (₹)</Label>
            <Input
              id="job-service-charge"
              type="number"
              min={SERVICE_CHARGE_MIN_INR}
              max={SERVICE_CHARGE_MAX_INR}
              step={1}
              value={feeValue}
              onChange={(e) => setFeeValue(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Workers pay this saved amount. Gateway charges apply only when applicable at checkout.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFeeJob(null)} disabled={savingFee}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveServiceCharge()} disabled={savingFee}>
              {savingFee ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!manageId && (!!managedJob || managedQuery.isLoading)} onOpenChange={(open) => { if (!open) closeManager(); }}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto" onInteractOutside={(event) => { if (dirty) event.preventDefault(); }}>
          <DialogHeader><DialogTitle>{managedJob?.title || 'Manage job'}</DialogTitle><DialogDescription>Job details, saved service charge and test questions in one place.</DialogDescription></DialogHeader>
          <div className="flex flex-wrap gap-2">{[['details','Job Details'],['charge','Service Charge'],['questions','Questions & Answers']].map(([key,title]) => <Button key={key} variant={section === key ? 'default' : 'outline'} onClick={() => changeSection(key)}>{title}</Button>)}</div>
          {dirty && <p className="text-sm text-muted-foreground">Unsaved changes</p>}
          {managedJob && section === 'details' && <EditJob key={managedJob.id} embeddedJobId={managedJob.id} onDirtyChange={onDirtyChange} onCancel={closeManager} onSaved={() => { setDirty(false); void fetchJobs(); }} />}
          {managedJob && section === 'questions' && <AdminQuizCms key={managedJob.id} embeddedJob={{ ...managedJob, paper: adminJobQuizPaper(managedJob) }} affectedJobs={(paperJobs.data ?? [managedJob]).filter((job) => adminJobQuizPaper(job as { title: string }) === adminJobQuizPaper(managedJob)) as { id: string; title: string }[]} onDirtyChange={onDirtyChange} />}
          {managedJob && section === 'charge' && <div className="space-y-3"><Label htmlFor="managed-service-charge">Service charge (₹)</Label><Input id="managed-service-charge" type="number" min={1} step={1} value={feeValue} onChange={(event) => { setFeeValue(event.target.value); setDirty(true); }} /><p className="text-sm text-muted-foreground">Only the saved charge is updated. Previous application and payment records are preserved.</p><Button disabled={savingFee} onClick={handleSaveServiceCharge}>{savingFee ? 'Saving…' : 'Save service charge'}</Button></div>}
        </DialogContent>
      </Dialog>

      <ShareJobDialog
        open={shareJob != null}
        onOpenChange={(open) => {
          if (!open) setShareJob(null);
        }}
        job={shareJob}
      />

      <Dialog open={!!sharesJob} onOpenChange={(open) => { if (!open) setSharesJob(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Who shared this job</DialogTitle>
            <DialogDescription>
              {sharesJob
                ? `${sharesJob.title} — ${openCount(sharesJob.id)} ${openCount(sharesJob.id) === 1 ? "open" : "opens"}`
                : "Shared links for this job."}
            </DialogDescription>
          </DialogHeader>
          {sharesJob && sharesFor(sharesJob.id).length === 0 ? (
            <p className="text-sm text-muted-foreground">No one has shared this job yet.</p>
          ) : (
            <ul className="space-y-3">
              {sharesJob ? sharesFor(sharesJob.id).map((row) => (
                <li key={row.share_id} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium">{row.sharer_name}</p>
                    <p className="text-muted-foreground">
                      {roleLabel(row.sharer_role)}
                      {row.partner_code ? ` · ${row.partner_code}` : ""}
                    </p>
                  </div>
                  <p className="shrink-0 text-muted-foreground">
                    {row.open_count} {row.open_count === 1 ? "open" : "opens"}
                  </p>
                </li>
              )) : null}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteJobId} onOpenChange={() => setDeleteJobId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Job</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this job? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
