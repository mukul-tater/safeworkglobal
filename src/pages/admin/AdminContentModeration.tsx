import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";

interface ContentFlag {
  id: string;
  content_type: string;
  content_id: string;
  reason: string;
  status: string;
  flagged_by: string;
  created_at: string;
}

async function fetchFlagsPage({ from, to, search }: PagedFetchArgs) {
  let query = supabase
    .from("content_flags")
    .select("id, content_type, content_id, flag_reason, description, status, flagged_by, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  if (search) {
    const q = escapeIlike(search);
    query = query.or(`flag_reason.ilike.%${q}%,description.ilike.%${q}%,content_type.ilike.%${q}%,status.ilike.%${q}%`);
  }
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  const rows: ContentFlag[] = (data || []).map((d) => ({
    id: d.id,
    content_type: d.content_type,
    content_id: d.content_id,
    reason: d.flag_reason ?? d.description ?? "",
    status: d.status,
    flagged_by: d.flagged_by ?? "",
    created_at: d.created_at ?? "",
  }));
  return { rows, total: count ?? null };
}

export default function AdminContentModeration() {
  const list = useAdminPagedList<ContentFlag>({ key: "admin-content-flags", fetchPage: fetchFlagsPage });
  const flags = list.rows;

  const handleResolve = async (id: string, status: string) => {
    try {
      const { error } = await supabase.from("content_flags").update({ status }).eq("id", id);
      if (error) throw error;
      toast.success(`Flag marked as ${status}`);
      void list.reload();
    } catch (err) {
      console.error(err);
      toast.error("Failed to update flag");
    }
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">Content Moderation</h1>
      <p className="text-muted-foreground text-sm mb-6">
        Review flagged content across the platform{list.total != null ? ` — ${list.total.toLocaleString("en-IN")} total flags` : ""}
      </p>

      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search reason, content type or status..." className="pl-9" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
      </div>

      {list.loading ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : list.error ? (
        <Card className="p-8 text-center">
          <p className="text-destructive mb-3">Could not load content flags: {list.error.message}</p>
          <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : flags.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">
          <ShieldAlert className="h-12 w-12 mx-auto mb-3 opacity-40" />
          No content flags to review
        </Card>
      ) : (
        <div className="space-y-3">
          {flags.map((f) => (
            <Card key={f.id} className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="outline">{f.content_type}</Badge>
                    <Badge variant={f.status === "open" ? "destructive" : "secondary"}>{f.status}</Badge>
                  </div>
                  <p className="font-medium">{f.reason}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Content ID: {f.content_id} · {new Date(f.created_at).toLocaleString()}
                  </p>
                </div>
                {f.status === "open" && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => handleResolve(f.id, "resolved")}>Resolve</Button>
                    <Button variant="outline" size="sm" onClick={() => handleResolve(f.id, "dismissed")}>Dismiss</Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={flags.length} hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="flags" />
      )}
    </DashboardLayout>
  );
}
