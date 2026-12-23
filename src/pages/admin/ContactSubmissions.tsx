import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { format } from "date-fns";
import { Mail, Eye, Loader2, Inbox, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface ContactSubmission {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
  responded_at: string | null;
}

const statusOptions = [
  { value: "new", label: "New", variant: "default" as const },
  { value: "in_progress", label: "In Progress", variant: "secondary" as const },
  { value: "responded", label: "Responded", variant: "outline" as const },
  { value: "closed", label: "Closed", variant: "outline" as const },
];

async function fetchSubmissionsPage({ from, to, search }: PagedFetchArgs, status: string) {
  let query = supabase
    .from('contact_submissions')
    .select('id, name, email, subject, message, status, created_at, responded_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);
  if (status !== 'all') query = query.eq('status', status);
  if (search) {
    const q = escapeIlike(search);
    query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,subject.ilike.%${q}%,message.ilike.%${q}%`);
  }
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  return { rows: (data || []) as ContactSubmission[], total: count ?? null };
}

export default function ContactSubmissions() {
  const [statusFilter, setStatusFilter] = useState("all");
  const list = useAdminPagedList<ContactSubmission>({
    key: 'admin-contact-submissions',
    fetchPage: (args) => fetchSubmissionsPage(args, statusFilter),
    filters: [statusFilter],
  });
  const submissions = list.rows;
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [selectedSubmission, setSelectedSubmission] = useState<ContactSubmission | null>(null);

  const updateStatus = async (id: string, newStatus: string) => {
    setUpdatingId(id);
    try {
      const updateData: { status: string; responded_at?: string } = { status: newStatus };
      if (newStatus === 'responded') {
        updateData.responded_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from('contact_submissions')
        .update(updateData)
        .eq('id', id);

      if (error) throw error;

      await list.reload();
      toast.success("Status updated");
    } catch (error) {
      console.error('Error updating status:', error);
      toast.error("Failed to update status");
    } finally {
      setUpdatingId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const option = statusOptions.find(o => o.value === status) || statusOptions[0];
    return <Badge variant={option.variant}>{option.label}</Badge>;
  };

  if (list.loading) {
    return (
      <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
          <div className="max-w-7xl mx-auto space-y-6">
            <div className="flex items-center gap-3">
              <Mail className="h-6 w-6 text-primary" />
              <h1 className="text-2xl font-bold">Contact Submissions</h1>
              {list.total != null && <Badge variant="secondary" className="ml-2">{list.total.toLocaleString('en-IN')}</Badge>}
            </div>

            <Card>
              <CardHeader className="space-y-3">
                <CardTitle className="text-lg">All Submissions</CardTitle>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <Input placeholder="Search name, email, subject or message..." className="pl-9" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
                  </div>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-full sm:w-[160px]" aria-label="Filter by status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      {statusOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                {list.error ? (
                  <div className="text-center py-12 space-y-3">
                    <p className="text-destructive">Could not load submissions: {list.error.message}</p>
                    <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
                  </div>
                ) : submissions.length === 0 ? (
                  <div className="text-center py-12">
                    <Inbox className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">{list.search || statusFilter !== "all" ? "No submissions match your filters" : "No contact submissions yet"}</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Subject</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {submissions.map((submission) => (
                          <TableRow key={submission.id}>
                            <TableCell className="whitespace-nowrap">
                              {format(new Date(submission.created_at), 'MMM d, yyyy')}
                            </TableCell>
                            <TableCell className="font-medium">{submission.name}</TableCell>
                            <TableCell>{submission.email}</TableCell>
                            <TableCell className="max-w-[200px] truncate">{submission.subject}</TableCell>
                            <TableCell>
                              <Select
                                value={submission.status}
                                onValueChange={(value) => updateStatus(submission.id, value)}
                                disabled={updatingId === submission.id}
                              >
                                <SelectTrigger className="w-[130px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {statusOptions.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="text-right">
                              <Dialog>
                                <DialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setSelectedSubmission(submission)}
                                  >
                                    <Eye className="h-4 w-4" />
                                  </Button>
                                </DialogTrigger>
                                <DialogContent className="max-w-lg">
                                  <DialogHeader>
                                    <DialogTitle>Message Details</DialogTitle>
                                  </DialogHeader>
                                  {selectedSubmission && (
                                    <div className="space-y-4">
                                      <div className="grid grid-cols-2 gap-4 text-sm">
                                        <div>
                                          <p className="text-muted-foreground">From</p>
                                          <p className="font-medium">{selectedSubmission.name}</p>
                                        </div>
                                        <div>
                                          <p className="text-muted-foreground">Email</p>
                                          <p className="font-medium">{selectedSubmission.email}</p>
                                        </div>
                                        <div>
                                          <p className="text-muted-foreground">Date</p>
                                          <p className="font-medium">
                                            {format(new Date(selectedSubmission.created_at), 'PPp')}
                                          </p>
                                        </div>
                                        <div>
                                          <p className="text-muted-foreground">Status</p>
                                          {getStatusBadge(selectedSubmission.status)}
                                        </div>
                                      </div>
                                      <div>
                                        <p className="text-muted-foreground text-sm">Subject</p>
                                        <p className="font-medium">{selectedSubmission.subject}</p>
                                      </div>
                                      <div>
                                        <p className="text-muted-foreground text-sm mb-1">Message</p>
                                        <div className="bg-muted p-4 rounded-lg">
                                          <p className="whitespace-pre-wrap">{selectedSubmission.message}</p>
                                        </div>
                                      </div>
                                      <Button
                                        className="w-full"
                                        onClick={() => window.open(`mailto:${selectedSubmission.email}?subject=Re: ${selectedSubmission.subject}`)}
                                      >
                                        <Mail className="h-4 w-4 mr-2" />
                                        Reply via Email
                                      </Button>
                                    </div>
                                  )}
                                </DialogContent>
                              </Dialog>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {!list.error && (
                  <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={submissions.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="submissions" />
                )}
              </CardContent>
            </Card>
          </div>
        </DashboardLayout>
  );
}
