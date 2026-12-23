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
  XCircle, 
  Clock, 
  Eye,
  Loader2,
  FileText,
  User,
  AlertTriangle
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
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface WorkerWithDocuments {
  user_id: string;
  full_name: string | null;
  email: string;
  nationality: string | null;
  ecr_status: string | null;
  documents: {
    id: string;
    document_type: string;
    document_name: string;
    verification_status: string;
    file_url: string;
    uploaded_at: string;
  }[];
}

const ID_DOCUMENT_TYPES = ['Aadhar', 'PAN Card', 'Passport', 'Identity Card', 'Driving License'];
/** A document with no status yet counts as pending on this page. */
const DOC_PENDING_FILTER = 'verification_status.is.null,verification_status.eq.pending';
const SEARCH_ID_LIMIT = 100;

type DocStatusFilter = 'all' | 'pending' | 'verified' | 'rejected';

/**
 * Workers with at least one ID document, paged by worker. `documents` carries every ID
 * document for display; `match` / `pend` are id-only embeds used to filter workers.
 */
async function fetchIdWorkersPage({ from, to, search }: PagedFetchArgs, statusFilter: DocStatusFilter) {
  const matchEmbed = 'match:worker_documents!inner(id)';
  const pendingEmbed = statusFilter === 'verified' ? ',pend:worker_documents(id)' : '';
  let query = supabase
    .from('worker_profiles')
    .select(
      `id, user_id, nationality, ecr_status, documents:worker_documents(id, document_type, document_name, verification_status, file_url, uploaded_at), ${matchEmbed}${pendingEmbed}`,
      { count: 'exact' },
    )
    .in('documents.document_type', ID_DOCUMENT_TYPES)
    .order('uploaded_at', { referencedTable: 'documents', ascending: false })
    .in('match.document_type', ID_DOCUMENT_TYPES)
    .order('created_at', { ascending: false, nullsFirst: false })
    .order('id')
    .range(from, to);

  if (statusFilter === 'pending') {
    query = query.or(DOC_PENDING_FILTER, { referencedTable: 'match' });
  } else if (statusFilter === 'rejected') {
    query = query.eq('match.verification_status', 'rejected');
  } else if (statusFilter === 'verified') {
    // Has a verified ID document and no pending one.
    query = query
      .eq('match.verification_status', 'verified')
      .in('pend.document_type', ID_DOCUMENT_TYPES)
      .or(DOC_PENDING_FILTER, { referencedTable: 'pend' })
      .is('pend', null);
  }

  if (search) {
    const q = escapeIlike(search);
    const { data: matches, error: matchError } = await supabase
      .from('profiles')
      .select('id')
      .or(`full_name.ilike.%${q}%,email.ilike.%${q}%`)
      .limit(SEARCH_ID_LIMIT);
    if (matchError) throw new Error(matchError.message);
    if (!matches?.length) return { rows: [] as WorkerWithDocuments[], total: 0 };
    query = query.in('user_id', matches.map((m) => m.id));
  }

  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  const workerRows = (data || []) as unknown as {
    user_id: string;
    nationality: string | null;
    ecr_status: string | null;
    documents: { id: string; document_type: string; document_name: string; verification_status: string | null; file_url: string; uploaded_at: string | null }[];
  }[];
  const ids = workerRows.map((w) => w.user_id);
  if (!ids.length) return { rows: [] as WorkerWithDocuments[], total: count ?? 0 };

  // Profiles for this page's workers only.
  const { data: profiles, error: profileError } = await supabase.from('profiles').select('id, full_name, email').in('id', ids);
  if (profileError) throw new Error(profileError.message);
  const profileById = new Map((profiles || []).map((p) => [p.id, p]));

  const rows: WorkerWithDocuments[] = workerRows.map((w) => {
    const profile = profileById.get(w.user_id);
    return {
      user_id: w.user_id,
      full_name: profile?.full_name || null,
      email: displayableEmail(profile?.email) || '',
      nationality: w.nationality || null,
      ecr_status: w.ecr_status || null,
      documents: (w.documents || []).map((doc) => ({
        id: doc.id,
        document_type: doc.document_type,
        document_name: doc.document_name,
        verification_status: doc.verification_status || 'pending',
        file_url: doc.file_url,
        uploaded_at: doc.uploaded_at || '',
      })),
    };
  });
  return { rows, total: count ?? null };
}

async function countIdDocuments(status?: 'pending' | 'verified') {
  let query = supabase
    .from('worker_documents')
    .select('id', { count: 'exact', head: true })
    .in('document_type', ID_DOCUMENT_TYPES);
  if (status === 'pending') query = query.or(DOC_PENDING_FILTER);
  if (status === 'verified') query = query.eq('verification_status', 'verified');
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function countWorkersWithIdDocuments() {
  const { count, error } = await supabase
    .from('worker_profiles')
    .select('id, match:worker_documents!inner(id)', { count: 'exact', head: true })
    .in('match.document_type', ID_DOCUMENT_TYPES);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export default function IDVerification() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<DocStatusFilter>("all");
  const list = useAdminPagedList<WorkerWithDocuments>({
    key: 'admin-id-verification',
    fetchPage: (args) => fetchIdWorkersPage(args, statusFilter),
    filters: [statusFilter],
  });
  const statsQuery = useQuery({
    queryKey: ['admin-id-verification-stats'],
    queryFn: async () => {
      const [totalDocs, pendingDocs, verifiedDocs, workers] = await Promise.all([
        countIdDocuments(), countIdDocuments('pending'), countIdDocuments('verified'), countWorkersWithIdDocuments(),
      ]);
      return { totalDocs, pendingDocs, verifiedDocs, workers };
    },
  });
  const stats = statsQuery.data;
  const stat = (value: number | undefined) => (value == null ? '—' : value.toLocaleString('en-US'));
  const loadWorkers = () => {
    void list.reload();
    void statsQuery.refetch();
  };
  const [selectedWorker, setSelectedWorker] = useState<WorkerWithDocuments | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<WorkerWithDocuments['documents'][0] | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verificationNotes, setVerificationNotes] = useState("");

  const handleVerification = async (docId: string, status: 'verified' | 'rejected') => {
    if (!user) return;

    try {
      setVerifying(true);

      const { error } = await supabase
        .from('worker_documents')
        .update({
          verification_status: status,
          verified_by: user.id,
          verified_at: new Date().toISOString()
        })
        .eq('id', docId);

      if (error) throw error;

      toast.success(`Document ${status === 'verified' ? 'verified' : 'rejected'} successfully`);
      setSelectedDoc(null);
      setVerificationNotes("");
      setSelectedWorker((current) => current && {
        ...current,
        documents: current.documents.map((d) => (d.id === docId ? { ...d, verification_status: status } : d)),
      });
      loadWorkers();
    } catch (error) {
      console.error('Error updating verification:', error);
      toast.error("Failed to update verification status");
    } finally {
      setVerifying(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'verified':
        return <Badge className="bg-success/10 text-success border-success/20">Verified</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      default:
        return <Badge variant="secondary">Pending</Badge>;
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };


  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
          <h1 className="text-2xl md:text-3xl font-bold mb-6">ID Verification</h1>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <FileText className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(stats?.totalDocs)}</p>
                  <p className="text-sm text-muted-foreground">Total Documents</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-warning/10">
                  <Clock className="h-5 w-5 text-warning" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(stats?.pendingDocs)}</p>
                  <p className="text-sm text-muted-foreground">Documents pending</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-success/10">
                  <CheckCircle className="h-5 w-5 text-success" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(stats?.verifiedDocs)}</p>
                  <p className="text-sm text-muted-foreground">Verified</p>
                </div>
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stat(stats?.workers)}</p>
                  <p className="text-sm text-muted-foreground">Workers</p>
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
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as DocStatusFilter)}>
                <SelectTrigger className="w-full md:w-48">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Workers</SelectItem>
                  <SelectItem value="pending">Documents pending</SelectItem>
                  <SelectItem value="verified">Fully Verified</SelectItem>
                  <SelectItem value="rejected">Has Rejections</SelectItem>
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
              <p className="text-destructive">Could not load verification data: {list.error.message}</p>
              <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
            </Card>
          ) : list.rows.length === 0 ? (
            <Card className="p-12 text-center">
              <Shield className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No ID documents to verify</h3>
              <p className="text-muted-foreground">
                Workers will appear here when they upload ID documents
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
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.rows.map((worker) => {
                    const pendingCount = worker.documents.filter(d => d.verification_status === 'pending').length;
                    const verifiedCount = worker.documents.filter(d => d.verification_status === 'verified').length;
                    
                    return (
                      <TableRow key={worker.user_id}>
                        <TableCell>
                          <div>
                            <p className="font-medium">{worker.full_name || 'Unknown'}</p>
                            <p className="text-sm text-muted-foreground">{worker.email || 'No contact email yet'}</p>
                          </div>
                        </TableCell>
                        <TableCell>{worker.nationality || 'Not specified'}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span>{worker.documents.length} documents</span>
                            {pendingCount > 0 && (
                              <Badge variant="secondary" className="text-xs">
                                {pendingCount} pending
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {verifiedCount === worker.documents.length ? (
                            <Badge className="bg-success/10 text-success">All Verified</Badge>
                          ) : pendingCount > 0 ? (
                            <Badge variant="secondary">Documents pending</Badge>
                          ) : (
                            <Badge variant="outline">Partial</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedWorker(worker)}
                          >
                            <Eye className="h-4 w-4 mr-2" />
                            Review
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
          {!list.error && (
            <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="workers" />
          )}

          {/* Worker Documents Dialog */}
          <Dialog open={!!selectedWorker} onOpenChange={() => setSelectedWorker(null)}>
            <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>
                  ID Documents - {selectedWorker?.full_name || 'Worker'}
                </DialogTitle>
              </DialogHeader>
              
              <div className="space-y-4 py-4">
                <div className="bg-muted/50 rounded-lg p-4">
                  <p className="text-sm">
                    <span className="font-medium">Email:</span> {selectedWorker?.email || 'Not provided yet'}
                  </p>
                  <p className="text-sm">
                    <span className="font-medium">Nationality:</span> {selectedWorker?.nationality || 'Not specified'}
                  </p>
                  <p className="text-sm">
                    <span className="font-medium">ECR Status:</span> {selectedWorker?.ecr_status || 'Not checked'}
                  </p>
                </div>

                <div className="space-y-3">
                  {selectedWorker?.documents.map((doc) => (
                    <Card key={doc.id} className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-lg bg-primary/10">
                            <FileText className="h-5 w-5 text-primary" />
                          </div>
                          <div>
                            <p className="font-medium">{doc.document_name}</p>
                            <p className="text-sm text-muted-foreground">
                              {doc.document_type} • Uploaded {formatDate(doc.uploaded_at)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {getStatusBadge(doc.verification_status)}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => window.open(doc.file_url, '_blank')}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {doc.verification_status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => handleVerification(doc.id, 'verified')}
                                disabled={verifying}
                              >
                                <CheckCircle className="h-4 w-4 mr-1" />
                                Verify
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => setSelectedDoc(doc)}
                                disabled={verifying}
                              >
                                <XCircle className="h-4 w-4 mr-1" />
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Rejection Dialog */}
          <Dialog open={!!selectedDoc} onOpenChange={() => setSelectedDoc(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                  Reject Document
                </DialogTitle>
              </DialogHeader>
              
              <div className="space-y-4 py-4">
                <p className="text-muted-foreground">
                  Are you sure you want to reject "{selectedDoc?.document_name}"?
                </p>
                <div>
                  <label className="text-sm font-medium">Reason for rejection</label>
                  <Textarea
                    value={verificationNotes}
                    onChange={(e) => setVerificationNotes(e.target.value)}
                    placeholder="Explain why this document is being rejected..."
                    className="mt-2"
                  />
                </div>
                <div className="flex gap-2 justify-end">
                  <Button variant="outline" onClick={() => setSelectedDoc(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => selectedDoc && handleVerification(selectedDoc.id, 'rejected')}
                    disabled={verifying}
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Rejecting...
                      </>
                    ) : (
                      'Confirm Rejection'
                    )}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </DashboardLayout>
  );
}
