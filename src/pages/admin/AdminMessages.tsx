import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lock, MessageSquare, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList, type PagedFetchArgs } from "@/hooks/useAdminPagedList";
import { useAdminScopes } from "@/hooks/useAdminScopes";

interface MessageRow {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  created_at: string;
  is_read: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchMessagesPage({ from, to, search }: PagedFetchArgs) {
  let query = supabase
    .from("messages")
    .select("id, sender_id, receiver_id, content, created_at, is_read", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  if (search) {
    // User IDs are UUIDs: match them exactly; free text matches message content.
    query = UUID_RE.test(search)
      ? query.or(`sender_id.eq.${search},receiver_id.eq.${search}`)
      : query.ilike("content", `%${escapeIlike(search)}%`);
  }
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  return { rows: (data || []) as MessageRow[], total: count ?? null };
}

export default function AdminMessages() {
  const { can, loading: scopesLoading } = useAdminScopes();
  const canRead = can("support");
  const list = useAdminPagedList<MessageRow>({
    key: "admin-messages",
    fetchPage: fetchMessagesPage,
    enabled: !scopesLoading && canRead,
  });

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">Message Monitoring</h1>
      <p className="text-muted-foreground text-sm mb-6">
        Platform messages for moderation and support{list.total != null ? ` — ${list.total.toLocaleString("en-IN")} messages` : ""}
      </p>

      {scopesLoading ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : !canRead ? (
        <Card className="p-8 text-center text-muted-foreground">
          <Lock className="h-12 w-12 mx-auto mb-3 opacity-40" aria-hidden="true" />
          <p className="font-medium text-foreground">Reading user messages needs the Support role</p>
          <p className="text-sm mt-1">Ask a super admin to grant you the Support scope if you need access.</p>
        </Card>
      ) : (
        <>
          <div className="relative mb-6">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search message content, or paste a user ID..."
              className="pl-9"
              value={list.searchInput}
              onChange={(e) => list.setSearchInput(e.target.value)}
            />
          </div>

          {list.loading ? (
            <p className="text-muted-foreground">Loading messages...</p>
          ) : list.error ? (
            <Card className="p-8 text-center">
              <p className="text-destructive mb-3">Could not load messages: {list.error.message}</p>
              <Button variant="outline" onClick={() => list.reload()}>Retry</Button>
            </Card>
          ) : list.rows.length === 0 ? (
            <Card className="p-8 text-center text-muted-foreground">
              <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-40" />
              No messages found
            </Card>
          ) : (
            <div className="space-y-2">
              {list.rows.map((m) => (
                <Card key={m.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm line-clamp-2">{m.content}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        From {m.sender_id.slice(0, 8)}… → To {m.receiver_id.slice(0, 8)}… · {new Date(m.created_at).toLocaleString()}
                      </p>
                    </div>
                    <Badge variant={m.is_read ? "outline" : "secondary"}>{m.is_read ? "Read" : "Unread"}</Badge>
                  </div>
                </Card>
              ))}
            </div>
          )}
          {!list.error && (
            <AdminPagination
              page={list.page}
              pageSize={list.pageSize}
              total={list.total}
              rowCount={list.rows.length}
              hasNext={list.hasNext}
              fetching={list.fetching}
              onPageChange={list.setPage}
              noun="messages"
            />
          )}
        </>
      )}
    </DashboardLayout>
  );
}
