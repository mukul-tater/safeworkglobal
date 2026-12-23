import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList } from "@/hooks/useAdminPagedList";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";

type PayoutStatus = Database["public"]["Enums"]["partner_payout_status"];
const STATUSES: PayoutStatus[] = ["requested", "approved", "processing", "paid", "rejected"];
const SELECT = "*, partners(partner_code)";

/** Partner ids whose partner code matches the search, for an OR filter on payouts. */
async function partnerIdsByCode(search: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("partners")
    .select("id")
    .ilike("partner_code", `%${escapeIlike(search)}%`)
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => p.id);
}

export default function AdminPartnerPayouts() {
  const [status, setStatus] = useState<PayoutStatus | "all">("all");

  const list = useAdminPagedList({
    key: "partner-payouts",
    filters: [status],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase
        .from("partner_payout_requests")
        .select(SELECT, { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (status !== "all") query = query.eq("status", status);
      if (search) {
        const ids = await partnerIdsByCode(search);
        const term = escapeIlike(search);
        const clauses = [`reference.ilike.%${term}%`, `admin_notes.ilike.%${term}%`];
        if (ids.length) clauses.push(`partner_id.in.(${ids.join(",")})`);
        query = query.or(clauses.join(","));
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      return { rows: data ?? [], total: count };
    },
  });

  type Row = (typeof list.rows)[number];
  const [selected, setSelected] = useState<Row | null>(null);
  const [form, setForm] = useState<{ status: PayoutStatus; reference: string; notes: string; rejection_reason: string }>(
    { status: "approved", reference: "", notes: "", rejection_reason: "" },
  );

  const process = async () => {
    if (!selected) return;
    const { error } = await supabase.rpc("admin_process_payout", {
      p_payout_id: selected.id,
      p_status: form.status,
      p_reference: form.reference || null,
      p_notes: form.notes || null,
      p_rejection_reason: form.rejection_reason || null,
    });
    if (error) return toast.error(error.message);
    toast.success("Updated");
    setSelected(null);
    list.reload();
  };

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold">Partner Payout Requests</h1>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            className="pl-9"
            placeholder="Search partner code or reference"
            aria-label="Search payout requests"
            value={list.searchInput}
            onChange={(e) => list.setSearchInput(e.target.value)}
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as PayoutStatus | "all")}>
          <SelectTrigger className="w-40" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Card className="p-4">
        {list.error ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm text-destructive">Could not load payout requests: {list.error.message}</p>
            <Button size="sm" variant="outline" onClick={() => list.reload()}>Retry</Button>
          </div>
        ) : list.loading ? (
          <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
        ) : list.rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">No requests.</div>
        ) : (
          <div className="divide-y">
            {list.rows.map(r => (
              <div key={r.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold">₹{Number(r.amount).toLocaleString("en-IN")} <span className="text-xs text-muted-foreground">({r.partners?.partner_code ?? "—"})</span></div>
                  <div className="text-xs text-muted-foreground">{new Date(r.requested_at).toLocaleString()}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{r.status}</Badge>
                  <Button size="sm" variant="outline" onClick={() => { setSelected(r); setForm({ status: "approved", reference: "", notes: "", rejection_reason: "" }); }}>Process</Button>
                </div>
              </div>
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
            noun="requests"
          />
        )}
      </Card>

      <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Process payout</DialogTitle></DialogHeader>
          {selected && (
            <div className="space-y-3">
              <div className="text-sm">Amount: <b>₹{Number(selected.amount).toLocaleString("en-IN")}</b></div>
              <pre className="text-xs bg-muted p-2 rounded max-h-32 overflow-auto">{JSON.stringify(selected.bank_details, null, 2)}</pre>
              <div><Label>Status</Label>
                <Select value={form.status} onValueChange={v => setForm({ ...form, status: v as PayoutStatus })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(["approved", "processing", "paid", "rejected"] as const).map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Reference / UTR</Label><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></div>
              <div><Label>Admin notes</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              {form.status === "rejected" && (
                <div><Label>Rejection reason</Label><Textarea value={form.rejection_reason} onChange={(e) => setForm({ ...form, rejection_reason: e.target.value })} /></div>
              )}
              <Button className="w-full" onClick={process}>Save</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
