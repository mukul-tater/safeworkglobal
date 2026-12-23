import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { 
  Shield, 
  Search, 
  CheckCircle, 
  AlertCircle, 
  Clock, 
  Eye,
  Loader2,
  User,
  Plane,
  FileCheck
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { displayableEmail } from "@/lib/workerAuthEmail";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface WorkerECRData {
  user_id: string;
  full_name: string | null;
  email: string;
  nationality: string | null;
  ecr_status: string | null;
  ecr_category: string | null;
  has_passport: boolean;
  passport_verified: boolean;
  education_proof_verified: boolean;
}

const ECR_CATEGORIES = [
  { value: 'ECNR', label: 'ECNR (No Clearance Required)', description: 'Passport holders with matriculation or above' },
  { value: 'ECR', label: 'ECR (Clearance Required)', description: 'Requires emigration clearance from POE' },
  { value: 'EXEMPTED', label: 'Exempted', description: 'Not applicable (non-Indian nationals)' },
];

const SEARCH_ID_LIMIT = 100;
const NOT_CHECKED_FILTER = 'ecr_status.is.null,ecr_status.eq.not_checked';
const ECNR_STATUSES = ['not_required', 'exempted'];

type EcrStatusFilter = 'all' | 'not_checked' | 'required' | 'not_required';

/**
 * worker_profiles scoped to the ECR list: Indian nationals, or anyone not yet checked.
 * Each status filter is a subset of that scope, so it replaces the scope filter.
 */
function ecrScope(statusFilter: EcrStatusFilter, head = false) {
  const query = supabase
    .from('worker_profiles')
    .select('id, user_id, nationality, ecr_status, ecr_category, has_passport', { count: 'exact', head });
  switch (statusFilter) {
    case 'not_checked':
      return query.or(NOT_CHECKED_FILTER);
    case 'required':
      return query.eq('ecr_status', 'required').ilike('nationality', '%india%');
    case 'not_required':
      return query.in('ecr_status', ECNR_STATUSES).ilike('nationality', '%india%');
    default:
      return query.or(`nationality.ilike.%india%,${NOT_CHECKED_FILTER}`);
  }
}

async function fetchEcrPage({ from, to, search }: PagedFetchArgs, statusFilter: EcrStatusFilter) {
  let query = ecrScope(statusFilter)
    .order('created_at', { ascending: false, nullsFirst: false })
    .order('id')
    .range(from, to);
  if (search) {
    const q = escapeIlike(search);
    const { data: matches, error: matchError } = await supabase
      .from('profiles')
      .select('id')
      .or(`full_name.ilike.%${q}%,email.ilike.%${q}%`)
      .limit(SEARCH_ID_LIMIT);
    if (matchError) throw new Error(matchError.message);
    if (!matches?.length) return { rows: [] as WorkerECRData[], total: 0 };
    query = query.in('user_id', matches.map((m) => m.id));
  }
  const { data: workerProfiles, error, count } = await query;
  if (error) throw new Error(error.message);
  const ids = (workerProfiles || []).map((wp) => wp.user_id);
  if (!ids.length) return { rows: [] as WorkerECRData[], total: count ?? 0 };

  // Profiles and documents for this page's workers only.
  const [profilesRes, docsRes] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email').in('id', ids),
    supabase
      .from('worker_documents')
      .select('worker_id, verification_status, document_type')
      .in('worker_id', ids)
      .in('document_type', ['Passport', 'Educational Certificate']),
  ]);
  if (profilesRes.error) throw new Error(profilesRes.error.message);
  if (docsRes.error) throw new Error(docsRes.error.message);
  const profileById = new Map((profilesRes.data || []).map((p) => [p.id, p]));
  const verified = new Set(
    (docsRes.data || [])
      .filter((d) => d.verification_status === 'verified')
      .map((d) => `${d.worker_id}:${d.document_type}`),
  );

  const rows: WorkerECRData[] = (workerProfiles || []).map((wp) => {
    const profile = profileById.get(wp.user_id);
    return {
      user_id: wp.user_id,
      full_name: profile?.full_name || null,
      email: displayableEmail(profile?.email) || '',
      nationality: wp.nationality,
      ecr_status: wp.ecr_status,
      ecr_category: wp.ecr_category,
      has_passport: wp.has_passport || false,
      passport_verified: verified.has(`${wp.user_id}:Passport`),
      education_proof_verified: verified.has(`${wp.user_id}:Educational Certificate`),
    };
  });
  return { rows, total: count ?? null };
}

async function countEcr(statusFilter: EcrStatusFilter) {
  const { count, error } = await ecrScope(statusFilter, true);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export default function ECRManagement() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<EcrStatusFilter>("all");
  const list = useAdminPagedList<WorkerECRData>({
    key: 'admin-ecr',
    fetchPage: (args) => fetchEcrPage(args, statusFilter),
    filters: [statusFilter],
  });
  const countsQuery = useQuery({
    queryKey: ['admin-ecr-counts'],
    queryFn: async () => {
      const [total, notChecked, ecrRequired, ecnr] = await Promise.all([
        countEcr('all'), countEcr('not_checked'), countEcr('required'), countEcr('not_required'),
      ]);
      return { total, notChecked, ecrRequired, ecnr };
    },
  });
  const counts = countsQuery.data;
  const loadWorkers = () => {
    void list.reload();
    void countsQuery.refetch();
  };
  const [selectedWorker, setSelectedWorker] = useState<WorkerECRData | null>(null);
  const [updating, setUpdating] = useState(false);
  const [newEcrStatus, setNewEcrStatus] = useState<string>("");
  const [newEcrCategory, setNewEcrCategory] = useState<string>("");
  const [notes, setNotes] = useState("");

  const handleUpdateECR = async () => {
    if (!user || !selectedWorker || !newEcrStatus) return;

    try {
      setUpdating(true);

      const { error } = await supabase
        .from('worker_profiles')
        .update({
          ecr_status: newEcrStatus,
          ecr_category: newEcrCategory || null
        })
        .eq('user_id', selectedWorker.user_id);

      if (error) throw error;

      // Create compliance check record
      await supabase.from('compliance_checks').insert({
        entity_id: selectedWorker.user_id,
        entity_type: 'worker',
        check_type: 'ecr_verification',
        status: 'completed',
        findings: {
          ecr_status: newEcrStatus,
          ecr_category: newEcrCategory,
          notes: notes,
          verified_by: user.id,
          verified_at: new Date().toISOString()
        },
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString()
      });

      toast.success("ECR status updated successfully");
      setSelectedWorker(null);
      setNewEcrStatus("");
      setNewEcrCategory("");
      setNotes("");
      loadWorkers();
    } catch (error) {
      console.error('Error updating ECR:', error);
      toast.error("Failed to update ECR status");
    } finally {
      setUpdating(false);
    }
  };

  const getECRBadge = (status: string | null, category: string | null) => {
    if (!status || status === 'not_checked') {
      return <Badge variant="secondary">Not Checked</Badge>;
    }
    if (status === 'not_required' || status === 'exempted') {
      return <Badge className="bg-success/10 text-success">ECNR</Badge>;
    }
    if (status === 'required') {
      return <Badge variant="outline" className="border-warning text-warning">ECR</Badge>;
    }
    return <Badge variant="secondary">{category || status}</Badge>;
  };

  const stat = (value: number | undefined) => (value == null ? '—' : value.toLocaleString('en-IN'));

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
          <h1 className="text-2xl md:text-3xl font-bold mb-6">ECR Management</h1>

          {/* Info Card */}
          <Card className="p-4 mb-6 bg-primary/5 border-primary/20">
            <div className="flex items-start gap-3">
              <Shield className="h-5 w-5 text-primary mt-0.5" />
              <div>
                <p className="font-medium">About ECR (Emigration Check Required)</p>
                <p className="text-sm text-muted-foreground mt-1">
                  ECR applies to Indian passport holders who have not completed matriculation (10th grade). 
                  They require emigration clearance from the Protector of Emigrants before traveling to 
                  ECR countries (UAE, Qatar, Saudi Arabia, etc.) for employment.
                </p>
              </div>
            </div>
          </Card>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(counts?.total)}</p>
                  <p className="text-sm text-muted-foreground">Total Workers</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-warning/10">
                  <Clock className="h-5 w-5 text-warning" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(counts?.notChecked)}</p>
                  <p className="text-sm text-muted-foreground">Not Checked</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-orange-500/10">
                  <AlertCircle className="h-5 w-5 text-orange-500" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(counts?.ecrRequired)}</p>
                  <p className="text-sm text-muted-foreground">ECR Required</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-success/10">
                  <CheckCircle className="h-5 w-5 text-success" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(counts?.ecnr)}</p>
                  <p className="text-sm text-muted-foreground">ECNR / Exempted</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Filters */}
          <Card className="p-4 mb-6">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name or email..."
                  value={list.searchInput}
                  onChange={(e) => list.setSearchInput(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as EcrStatusFilter)}>
                <SelectTrigger className="w-full md:w-48">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Workers</SelectItem>
                  <SelectItem value="not_checked">Not Checked</SelectItem>
                  <SelectItem value="required">ECR Required</SelectItem>
                  <SelectItem value="not_required">ECNR / Exempted</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </Card>

          {/* Workers List */}
          {list.loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : list.error ? (
            <Card className="p-12 text-center space-y-3">
              <p className="text-destructive">Could not load ECR data: {list.error.message}</p>
              <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
            </Card>
          ) : list.rows.length === 0 ? (
            <Card className="p-12 text-center">
              <Plane className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No workers to review</h3>
              <p className="text-muted-foreground">
                Indian nationals will appear here for ECR verification
              </p>
            </Card>
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Worker</TableHead>
                    <TableHead>Nationality</TableHead>
                    <TableHead>Documents</TableHead>
                    <TableHead>ECR Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.rows.map((worker) => (
                    <TableRow key={worker.user_id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{worker.full_name || 'Unknown'}</p>
                          <p className="text-sm text-muted-foreground">{worker.email || 'No contact email yet'}</p>
                        </div>
                      </TableCell>
                      <TableCell>{worker.nationality || 'Not specified'}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2 text-sm">
                            {worker.passport_verified ? (
                              <CheckCircle className="h-3 w-3 text-success" />
                            ) : (
                              <Clock className="h-3 w-3 text-muted-foreground" />
                            )}
                            <span>Passport</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            {worker.education_proof_verified ? (
                              <CheckCircle className="h-3 w-3 text-success" />
                            ) : (
                              <Clock className="h-3 w-3 text-muted-foreground" />
                            )}
                            <span>Education Proof</span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {getECRBadge(worker.ecr_status, worker.ecr_category)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedWorker(worker);
                            setNewEcrStatus(worker.ecr_status || '');
                            setNewEcrCategory(worker.ecr_category || '');
                          }}
                        >
                          <FileCheck className="h-4 w-4 mr-2" />
                          Update ECR
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
          {!list.error && (
            <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="workers" />
          )}

          {/* Update ECR Dialog */}
          <Dialog open={!!selectedWorker} onOpenChange={() => setSelectedWorker(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Update ECR Status</DialogTitle>
              </DialogHeader>
              
              <div className="space-y-4 py-4">
                <div className="bg-muted/50 rounded-lg p-4">
                  <p className="font-medium">{selectedWorker?.full_name}</p>
                  <p className="text-sm text-muted-foreground">{selectedWorker?.email || 'Not provided yet'}</p>
                  <p className="text-sm text-muted-foreground">Nationality: {selectedWorker?.nationality}</p>
                </div>

                <div className="space-y-2">
                  <Label>ECR Status</Label>
                  <Select value={newEcrStatus} onValueChange={setNewEcrStatus}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select ECR status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_required">ECNR - No Clearance Required</SelectItem>
                      <SelectItem value="required">ECR - Clearance Required</SelectItem>
                      <SelectItem value="exempted">Exempted (Non-Indian)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>ECR Category</Label>
                  <Select value={newEcrCategory} onValueChange={setNewEcrCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {ECR_CATEGORIES.map(cat => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Notes</Label>
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add verification notes..."
                  />
                </div>

                <div className="flex gap-2 justify-end">
                  <Button variant="outline" onClick={() => setSelectedWorker(null)}>
                    Cancel
                  </Button>
                  <Button
                    onClick={handleUpdateECR}
                    disabled={updating || !newEcrStatus}
                  >
                    {updating ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Updating...
                      </>
                    ) : (
                      'Update ECR Status'
                    )}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </DashboardLayout>
  );
}
