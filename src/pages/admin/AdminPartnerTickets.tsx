import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList } from "@/hooks/useAdminPagedList";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Loader2, Search, Send } from "lucide-react";

type TicketStatus = Database["public"]["Enums"]["support_ticket_status"];
type Message = Database["public"]["Tables"]["partner_support_messages"]["Row"];
const STATUSES: TicketStatus[] = ["open", "in_progress", "waiting", "resolved", "closed"];

export default function AdminPartnerTickets() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "all">("all");
  const list = useAdminPagedList({
    key: "partner-tickets",
    filters: [statusFilter],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase
        .from("partner_support_tickets")
        .select("*, partners(partner_code)", { count: "exact" })
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (statusFilter !== "all") query = query.eq("status", statusFilter);
      if (search) {
        const term = escapeIlike(search);
        const { data: partners, error: partnerError } = await supabase
          .from("partners").select("id").ilike("partner_code", `%${term}%`).limit(200);
        if (partnerError) throw new Error(partnerError.message);
        const clauses = [`subject.ilike.%${term}%`, `category.ilike.%${term}%`];
        if (partners?.length) clauses.push(`partner_id.in.(${partners.map((p) => p.id).join(",")})`);
        query = query.or(clauses.join(","));
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      return { rows: data ?? [], total: count };
    },
  });
  type Ticket = (typeof list.rows)[number];
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");

  const loadMsgs = async (id: string) => {
    const { data, error } = await supabase
      .from("partner_support_messages").select("*").eq("ticket_id", id).order("created_at");
    if (error) toast.error(error.message);
    setMessages(data ?? []);
  };

  const selectedId = selected?.id;
  useEffect(() => { if (selectedId) loadMsgs(selectedId); }, [selectedId]);

  const send = async () => {
    if (!selected || !user || !reply.trim()) return;
    const { error } = await supabase.from("partner_support_messages").insert({
      ticket_id: selected.id, sender_id: user.id, sender_role: "admin", body: reply,
    });
    if (error) return toast.error(error.message);
    setReply("");
    loadMsgs(selected.id);
    list.reload();
  };

  const updateStatus = async (value: string) => {
    if (!selected) return;
    const status = value as TicketStatus;
    const { error } = await supabase.from("partner_support_tickets").update({ status }).eq("id", selected.id);
    if (error) return toast.error(error.message);
    setSelected({ ...selected, status });
    list.reload();
  };

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold">Partner Support Tickets</h1>
      <div className="grid md:grid-cols-[340px_1fr] gap-4">
        <Card className="p-2 max-h-[75vh] overflow-y-auto space-y-2">
          <div className="space-y-2 p-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                className="pl-9"
                placeholder="Search subject or partner code"
                aria-label="Search tickets"
                value={list.searchInput}
                onChange={(e) => list.setSearchInput(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as TicketStatus | "all")}>
              <SelectTrigger aria-label="Filter by status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {list.error ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-destructive">Could not load tickets: {list.error.message}</p>
              <Button size="sm" variant="outline" onClick={() => list.reload()}>Retry</Button>
            </div>
          ) : list.loading ? (
            <div className="py-8 text-center"><Loader2 className="h-5 w-5 animate-spin mx-auto" /></div>
          ) : list.rows.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">No tickets.</div>
          ) : list.rows.map(t => (
            <button key={t.id} onClick={() => setSelected(t)}
              className={`w-full text-left p-3 rounded-md hover:bg-muted ${selected?.id === t.id ? "bg-muted" : ""}`}>
              <div className="font-medium text-sm truncate">{t.subject}</div>
              <div className="text-xs text-muted-foreground">{t.partners?.partner_code ?? "—"}</div>
              <div className="flex items-center gap-1 mt-1">
                <Badge variant="outline" className="text-[10px]">{t.status}</Badge>
                <Badge variant="outline" className="text-[10px]">{t.priority}</Badge>
              </div>
            </button>
          ))}
          {!list.error && (
            <AdminPagination
              page={list.page}
              pageSize={list.pageSize}
              total={list.total}
              rowCount={list.rows.length}
              hasNext={list.hasNext}
              fetching={list.fetching}
              onPageChange={list.setPage}
              noun="tickets"
            />
          )}
        </Card>

        <Card className="p-4 min-h-[75vh] flex flex-col">
          {selected ? (
            <>
              <div className="border-b pb-3 mb-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold">{selected.subject}</div>
                  <div className="text-xs text-muted-foreground">{selected.category} • {selected.priority}</div>
                </div>
                <Select value={selected.status} onValueChange={updateStatus}>
                  <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 overflow-y-auto space-y-3">
                {messages.map(m => (
                  <div key={m.id} className={`p-3 rounded-lg text-sm max-w-[80%] ${m.sender_role === "admin" ? "bg-primary/10 ml-auto" : "bg-muted"}`}>
                    <div className="text-[10px] text-muted-foreground mb-1">{m.sender_role} • {new Date(m.created_at).toLocaleString()}</div>
                    <div className="whitespace-pre-wrap">{m.body}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <Input placeholder="Type a reply…" value={reply} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
                <Button onClick={send}><Send className="h-4 w-4" /></Button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Select a ticket.</div>
          )}
        </Card>
      </div>
    </div>
  );
}
