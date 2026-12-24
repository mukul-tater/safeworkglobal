import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Search, Eye, Scale, Clock, CheckCircle, XCircle, AlertTriangle, FileText, MessageSquare, User } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import type { Json } from "@/integrations/supabase/types";
import { Input } from "@/components/ui/input";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface Dispute {
  id: string;
  title: string;
  description: string;
  dispute_type: string;
  status: string;
  priority: string;
  evidence: Json | null;
  filed_by: string;
  filed_against: string;
  created_at: string;
  updated_at: string;
  admin_notes: string | null;
  resolution: string | null;
  resolved_at: string | null;
}

const DISPUTE_TABS = ['all', 'open', 'under_review', 'escalated', 'resolved'] as const;

async function fetchDisputesPage({ from, to, search }: PagedFetchArgs, status: string) {
  let query = supabase
    .from('disputes')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);
  if (status !== 'all') query = query.eq('status', status);
  if (search) {
    const q = escapeIlike(search);
    query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,dispute_type.ilike.%${q}%`);
  }
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  return { rows: (data || []) as Dispute[], total: count ?? null };
}

async function countDisputes(column?: 'status' | 'priority', value?: string) {
  let query = supabase.from('disputes').select('id', { count: 'exact', head: true });
  if (column && value) query = query.eq(column, value);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export default function DisputeResolution() {
  const [tab, setTab] = useState<string>('all');
  const [selectedDispute, setSelectedDispute] = useState<Dispute | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [resolution, setResolution] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const { toast } = useToast();
  const list = useAdminPagedList<Dispute>({
    key: 'admin-disputes',
    fetchPage: (args) => fetchDisputesPage(args, tab),
    filters: [tab],
  });
  const countsQuery = useQuery({
    queryKey: ['admin-disputes-counts'],
    queryFn: async () => {
      const [all, open, under_review, escalated, resolved, urgent] = await Promise.all([
        countDisputes(),
        countDisputes('status', 'open'),
        countDisputes('status', 'under_review'),
        countDisputes('status', 'escalated'),
        countDisputes('status', 'resolved'),
        countDisputes('priority', 'urgent'),
      ]);
      return { all, open, under_review, escalated, resolved, urgent } as Record<string, number>;
    },
  });
  const counts = countsQuery.data;
  const countLabel = (key: string) => (counts ? counts[key].toLocaleString('en-IN') : '—');
  const fetchDisputes = () => Promise.all([list.reload(), countsQuery.refetch()]);

  const updateDisputeStatus = async (disputeId: string, status: string) => {
    try {
      const updateData: { status: string; resolved_at?: string; resolution?: string; resolved_by?: string; admin_notes?: string } = { status };
      
      if (status === 'resolved' || status === 'closed') {
        updateData.resolved_at = new Date().toISOString();
        updateData.resolution = resolution;
        updateData.resolved_by = (await supabase.auth.getUser()).data.user?.id;
      }

      if (adminNotes) {
        updateData.admin_notes = adminNotes;
      }

      const { error } = await supabase
        .from('disputes')
        .update(updateData)
        .eq('id', disputeId);

      if (error) throw error;

      toast({
        title: "Success",
        description: "Dispute status updated successfully"
      });

      void fetchDisputes();
      setSelectedDispute(null);
      setAdminNotes("");
      setResolution("");
    } catch (error) {
      console.error('Error updating dispute:', error);
      toast({
        title: "Error",
        description: "Failed to update dispute",
        variant: "destructive"
      });
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'resolved':
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case 'closed':
        return <XCircle className="h-5 w-5 text-gray-500" />;
      case 'under_review':
        return <Clock className="h-5 w-5 text-blue-500" />;
      case 'escalated':
        return <AlertTriangle className="h-5 w-5 text-red-500" />;
      default:
        return <Scale className="h-5 w-5 text-yellow-500" />;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      'open': 'default',
      'under_review': 'secondary',
      'escalated': 'destructive',
      'resolved': 'default',
      'closed': 'outline'
    };

    const colors: Record<string, string> = {
      'resolved': 'bg-green-500',
      'escalated': 'bg-red-500'
    };

    return (
      <Badge variant={variants[status]} className={colors[status] || ''}>
        {status.replace('_', ' ').toUpperCase()}
      </Badge>
    );
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'urgent':
        return <Badge variant="destructive">URGENT</Badge>;
      case 'high':
        return <Badge className="bg-orange-500">HIGH</Badge>;
      case 'medium':
        return <Badge variant="secondary">MEDIUM</Badge>;
      default:
        return <Badge variant="outline">LOW</Badge>;
    }
  };

  if (list.loading) {
    return (
      <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
            <p className="mt-4 text-muted-foreground">Loading disputes...</p>
          </div>
        </DashboardLayout>
    );
  }

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Dispute Resolution Center</h1>
          <p className="text-muted-foreground">Manage and resolve employer-worker disputes</p>
        </div>

        <div className="grid grid-cols-4 gap-6 mb-8">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-2">
              <Scale className="h-8 w-8 text-yellow-500" />
              <span className="text-2xl font-bold">{countLabel('open')}</span>
            </div>
            <p className="text-sm text-muted-foreground">Open Disputes</p>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between mb-2">
              <Clock className="h-8 w-8 text-blue-500" />
              <span className="text-2xl font-bold">{countLabel('under_review')}</span>
            </div>
            <p className="text-sm text-muted-foreground">Under Review</p>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between mb-2">
              <AlertTriangle className="h-8 w-8 text-red-500" />
              <span className="text-2xl font-bold">{countLabel('urgent')}</span>
            </div>
            <p className="text-sm text-muted-foreground">Urgent</p>
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between mb-2">
              <CheckCircle className="h-8 w-8 text-green-500" />
              <span className="text-2xl font-bold">{countLabel('resolved')}</span>
            </div>
            <p className="text-sm text-muted-foreground">Resolved</p>
          </Card>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList>
            <TabsTrigger value="all">All ({countLabel('all')})</TabsTrigger>
            <TabsTrigger value="open">Open ({countLabel('open')})</TabsTrigger>
            <TabsTrigger value="under_review">Under Review ({countLabel('under_review')})</TabsTrigger>
            <TabsTrigger value="escalated">Escalated ({countLabel('escalated')})</TabsTrigger>
            <TabsTrigger value="resolved">Resolved ({countLabel('resolved')})</TabsTrigger>
          </TabsList>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input placeholder="Search title, description or type..." className="pl-9" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
          </div>

          {DISPUTE_TABS.filter((status) => status === tab).map((status) => (
            <TabsContent key={status} value={status} className="space-y-4">
              {list.error ? (
                <Card className="p-12 text-center space-y-3">
                  <p className="text-destructive">Could not load disputes: {list.error.message}</p>
                  <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
                </Card>
              ) : list.rows.length === 0 ? (
                <Card className="p-12 text-center">
                  <Scale className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-50" />
                  <p className="text-lg text-muted-foreground">No {status === 'all' ? '' : status.replace('_', ' ')} disputes</p>
                </Card>
              ) : (
                list.rows.map((dispute) => (
                  <Card key={dispute.id} className="p-6 hover:shadow-lg transition-shadow">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-4 flex-1">
                        {getStatusIcon(dispute.status)}
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <h3 className="text-xl font-bold">{dispute.title}</h3>
                            {getStatusBadge(dispute.status)}
                            {getPriorityBadge(dispute.priority)}
                          </div>
                          <p className="text-sm text-muted-foreground mb-2">
                            <span className="font-medium">{dispute.dispute_type.replace('_', ' ').toUpperCase()}</span>
                          </p>
                          <p className="text-sm mb-4 line-clamp-2">{dispute.description}</p>
                          <div className="flex items-center gap-4 text-sm text-muted-foreground">
                            <span>Filed: {new Date(dispute.created_at).toLocaleDateString()}</span>
                            {dispute.resolved_at && (
                              <span>Resolved: {new Date(dispute.resolved_at).toLocaleDateString()}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <Dialog>
                        <DialogTrigger asChild>
                          <Button onClick={() => setSelectedDispute(dispute)}>
                            <Eye className="h-4 w-4 mr-2" />
                            Review
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                          <DialogHeader>
                            <DialogTitle className="text-2xl flex items-center gap-3">
                              {getStatusIcon(dispute.status)}
                              {dispute.title}
                            </DialogTitle>
                            <DialogDescription>
                              Dispute #{dispute.id.slice(0, 8)} • Filed {new Date(dispute.created_at).toLocaleDateString()}
                            </DialogDescription>
                          </DialogHeader>

                          <div className="space-y-6 mt-6">
                            {/* Dispute Details */}
                            <div className="grid grid-cols-2 gap-4">
                              <Card className="p-4">
                                <div className="flex items-center gap-2 mb-2">
                                  <FileText className="h-4 w-4 text-primary" />
                                  <h4 className="font-semibold">Dispute Type</h4>
                                </div>
                                <p className="text-sm capitalize">{dispute.dispute_type.replace('_', ' ')}</p>
                              </Card>

                              <Card className="p-4">
                                <div className="flex items-center gap-2 mb-2">
                                  <AlertTriangle className="h-4 w-4 text-orange-500" />
                                  <h4 className="font-semibold">Priority</h4>
                                </div>
                                {getPriorityBadge(dispute.priority)}
                              </Card>
                            </div>

                            {/* Description */}
                            <div>
                              <h4 className="font-semibold mb-2 flex items-center gap-2">
                                <MessageSquare className="h-4 w-4" />
                                Description
                              </h4>
                              <Card className="p-4">
                                <p className="text-sm">{dispute.description}</p>
                              </Card>
                            </div>

                            {/* Evidence */}
                            {dispute.evidence != null && (
                              <div>
                                <h4 className="font-semibold mb-2 flex items-center gap-2">
                                  <FileText className="h-4 w-4" />
                                  Evidence
                                </h4>
                                <Card className="p-4">
                                  <pre className="text-sm bg-muted p-3 rounded overflow-x-auto">
                                    {JSON.stringify(dispute.evidence, null, 2)}
                                  </pre>
                                </Card>
                              </div>
                            )}

                            {/* Timeline */}
                            <div>
                              <h4 className="font-semibold mb-3 flex items-center gap-2">
                                <Clock className="h-4 w-4" />
                                Timeline
                              </h4>
                              <div className="space-y-3">
                                <div className="flex gap-3">
                                  <div className="flex flex-col items-center">
                                    <div className="w-3 h-3 rounded-full bg-primary"></div>
                                    <div className="w-0.5 h-full bg-border mt-1"></div>
                                  </div>
                                  <div className="flex-1 pb-4">
                                    <p className="font-medium">Dispute Filed</p>
                                    <p className="text-sm text-muted-foreground">
                                      {new Date(dispute.created_at).toLocaleString()}
                                    </p>
                                  </div>
                                </div>

                                {dispute.status === 'under_review' && (
                                  <div className="flex gap-3">
                                    <div className="flex flex-col items-center">
                                      <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                                      <div className="w-0.5 h-full bg-border mt-1"></div>
                                    </div>
                                    <div className="flex-1 pb-4">
                                      <p className="font-medium">Under Review</p>
                                      <p className="text-sm text-muted-foreground">
                                        {new Date(dispute.updated_at).toLocaleString()}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                {dispute.resolved_at && (
                                  <div className="flex gap-3">
                                    <div className="flex flex-col items-center">
                                      <div className="w-3 h-3 rounded-full bg-green-500"></div>
                                    </div>
                                    <div className="flex-1">
                                      <p className="font-medium">Resolved</p>
                                      <p className="text-sm text-muted-foreground">
                                        {new Date(dispute.resolved_at).toLocaleString()}
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Admin Notes */}
                            {dispute.admin_notes && (
                              <div>
                                <h4 className="font-semibold mb-2">Previous Admin Notes</h4>
                                <Card className="p-4 bg-muted">
                                  <p className="text-sm">{dispute.admin_notes}</p>
                                </Card>
                              </div>
                            )}

                            {/* Resolution */}
                            {dispute.resolution && (
                              <div>
                                <h4 className="font-semibold mb-2 flex items-center gap-2">
                                  <CheckCircle className="h-4 w-4 text-green-500" />
                                  Resolution
                                </h4>
                                <Card className="p-4 bg-green-500/10 border-green-500/20">
                                  <p className="text-sm">{dispute.resolution}</p>
                                </Card>
                              </div>
                            )}

                            {/* Action Form */}
                            {dispute.status !== 'resolved' && dispute.status !== 'closed' && (
                              <div className="space-y-4 pt-4 border-t">
                                <h4 className="font-semibold">Take Action</h4>

                                <div className="space-y-3">
                                  <div>
                                    <Label>Status</Label>
                                    <Select value={newStatus} onValueChange={setNewStatus}>
                                      <SelectTrigger>
                                        <SelectValue placeholder="Select new status" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="under_review">Under Review</SelectItem>
                                        <SelectItem value="escalated">Escalated</SelectItem>
                                        <SelectItem value="resolved">Resolved</SelectItem>
                                        <SelectItem value="closed">Closed</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>

                                  <div>
                                    <Label>Admin Notes</Label>
                                    <Textarea
                                      placeholder="Add your notes about this dispute..."
                                      value={adminNotes}
                                      onChange={(e) => setAdminNotes(e.target.value)}
                                      rows={3}
                                    />
                                  </div>

                                  {(newStatus === 'resolved' || newStatus === 'closed') && (
                                    <div>
                                      <Label>Resolution Summary</Label>
                                      <Textarea
                                        placeholder="Describe how this dispute was resolved..."
                                        value={resolution}
                                        onChange={(e) => setResolution(e.target.value)}
                                        rows={4}
                                      />
                                    </div>
                                  )}

                                  <Button
                                    onClick={() => updateDisputeStatus(dispute.id, newStatus)}
                                    disabled={!newStatus}
                                    className="w-full"
                                  >
                                    Update Dispute Status
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </Card>
                ))
              )}
              {!list.error && (
                <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="disputes" />
              )}
            </TabsContent>
          ))}
        </Tabs>
    </DashboardLayout>
  );
}
