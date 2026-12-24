import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import AdminPagination from "@/components/admin/AdminPagination";
import { escapeIlike, useAdminPagedList } from "@/hooks/useAdminPagedList";
import type { Database } from "@/integrations/supabase/types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Search, Eye, Store, MapPin, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type WorkerStatus = Database["public"]["Enums"]["partner_worker_status"];
const isMissingTable = (message: string) => /does not exist|relation/i.test(message);

interface PartnerWorkerRow {
  id: string;
  full_name: string;
  mobile: string;
  skill: string;
  experience_level: string;
  status: string;
  preferred_country: string | null;
  state: string | null;
  district: string | null;
  expected_salary: number | null;
  migration_category: string | null;
  created_at: string;
  partner_name: string;
  partner_code: string | null;
  emitra_id: string | null;
}

export default function AdminPartnerWorkers() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewWorker, setViewWorker] = useState<PartnerWorkerRow | null>(null);

  const list = useAdminPagedList<PartnerWorkerRow>({
    key: "partner-workers",
    filters: [statusFilter],
    fetchPage: async ({ from, to, search }) => {
      let query = supabase
        .from("partner_workers")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (statusFilter !== "all") query = query.eq("status", statusFilter as WorkerStatus);
      if (search) {
        const term = escapeIlike(search);
        const { data: partners, error: partnerError } = await supabase
          .from("partner_profiles")
          .select("id")
          .or(`center_name.ilike.%${term}%,agency_name.ilike.%${term}%,partner_code.ilike.%${term}%`)
          .limit(200);
        if (partnerError) throw new Error(partnerError.message);
        const clauses = [`full_name.ilike.%${term}%`, `mobile.ilike.%${term}%`, `skill.ilike.%${term}%`];
        if (partners?.length) clauses.push(`partner_profile_id.in.(${partners.map((p) => p.id).join(",")})`);
        query = query.or(clauses.join(","));
      }
      const { data: partnerWorkers, error, count } = await query;
      if (error) {
        // Table may not exist in all environments
        if (isMissingTable(error.message)) return { rows: [], total: 0 };
        throw new Error(error.message);
      }

      const partnerIds = [...new Set((partnerWorkers ?? []).map((w) => w.partner_profile_id))];
      const partnerMap = new Map<string, { center_name: string | null; agency_name: string | null; partner_code: string | null; emitra_id: string | null }>();
      if (partnerIds.length > 0) {
        const { data: partners, error: partnerError } = await supabase
          .from("partner_profiles")
          .select("id, center_name, agency_name, partner_code, emitra_id")
          .in("id", partnerIds);
        if (partnerError) throw new Error(partnerError.message);
        for (const p of partners ?? []) partnerMap.set(p.id, p);
      }

      const rows: PartnerWorkerRow[] = (partnerWorkers ?? []).map((w) => {
        const partner = partnerMap.get(w.partner_profile_id);
        return {
          id: w.id,
          full_name: w.full_name,
          mobile: w.mobile,
          skill: w.skill,
          experience_level: w.experience_level,
          status: w.status,
          preferred_country: w.preferred_country ?? null,
          state: w.state ?? null,
          district: w.district ?? null,
          expected_salary: w.expected_salary ?? null,
          migration_category: w.migration_category ?? null,
          created_at: new Date(w.created_at).toLocaleDateString(),
          partner_name: partner?.center_name || partner?.agency_name || "Unknown Partner",
          partner_code: partner?.partner_code ?? null,
          emitra_id: partner?.emitra_id ?? null,
        };
      });
      return { rows, total: count };
    },
  });

  const stats = useQuery({
    queryKey: ["admin-partner-worker-counts"],
    queryFn: async () => {
      const count = async (status?: WorkerStatus) => {
        let q = supabase.from("partner_workers").select("id", { count: "exact", head: true });
        if (status) q = q.eq("status", status);
        const { count: n, error } = await q;
        if (error) {
          if (isMissingTable(error.message)) return 0;
          throw new Error(error.message);
        }
        return n ?? 0;
      };
      const [total, registered, verified, placed] = await Promise.all([
        count(), count("registered" as WorkerStatus), count("verified" as WorkerStatus), count("placed" as WorkerStatus),
      ]);
      return { total, registered, verified, placed };
    },
  });
  const statValue = (n: number | undefined) => (n == null ? "—" : n.toLocaleString("en-IN"));

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <h1 className="text-2xl md:text-3xl font-bold mb-2">E-Mitra Partner Workers</h1>
      <p className="text-muted-foreground text-sm mb-6">
        Workers registered by E-Mitra partners — {statValue(stats.data?.total)} total
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Total", value: statValue(stats.data?.total) },
          { label: "Registered", value: statValue(stats.data?.registered) },
          { label: "Verified", value: statValue(stats.data?.verified) },
          { label: "Placed", value: statValue(stats.data?.placed) },
        ].map((s) => (
          <Card key={s.label} className="p-3 text-center">
            <p className="text-2xl font-bold text-primary">{s.value}</p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search worker, skill, partner..." className="pl-9" aria-label="Search partner workers" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="registered">Registered</SelectItem>
            <SelectItem value="verified">Verified</SelectItem>
            <SelectItem value="shortlisted">Shortlisted</SelectItem>
            <SelectItem value="placed">Placed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {list.error ? (
        <Card className="p-8 text-center space-y-3">
          <p className="text-sm text-destructive">Could not load partner workers: {list.error.message}</p>
          <Button size="sm" variant="outline" onClick={() => list.reload()}>Retry</Button>
        </Card>
      ) : list.loading ? (
        <p className="text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading partner workers...</p>
      ) : list.rows.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">
          No partner workers found. Workers appear here when E-Mitra partners register them.
        </Card>
      ) : (
        <div className="space-y-3">
          {list.rows.map((w) => (
            <Card key={w.id} className="p-4 md:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className="font-semibold">{w.full_name}</h3>
                    <Badge variant="outline">{w.status}</Badge>
                    <Badge variant="secondary">{w.skill}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <Store className="h-3 w-3" /> {w.partner_name}
                    {w.partner_code && <span className="text-xs">({w.partner_code})</span>}
                  </p>
                  <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
                    <span>{w.mobile}</span>
                    {w.preferred_country && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{w.preferred_country}</span>}
                    <span>{w.experience_level}</span>
                    <span>Registered {w.created_at}</span>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => setViewWorker(w)}>
                  <Eye className="h-4 w-4 mr-1" /> View
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {!list.error && (
        <AdminPagination page={list.page} pageSize={list.pageSize} total={list.total} rowCount={list.rows.length}
          hasNext={list.hasNext} fetching={list.fetching} onPageChange={list.setPage} noun="workers" />
      )}

      <Dialog open={!!viewWorker} onOpenChange={() => setViewWorker(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{viewWorker?.full_name}</DialogTitle>
          </DialogHeader>
          {viewWorker && (
            <div className="space-y-2 text-sm">
              <p><span className="font-medium">Mobile:</span> {viewWorker.mobile}</p>
              <p><span className="font-medium">Skill:</span> {viewWorker.skill} ({viewWorker.experience_level})</p>
              <p><span className="font-medium">Partner:</span> {viewWorker.partner_name}</p>
              <p><span className="font-medium">E-Mitra ID:</span> {viewWorker.emitra_id || "—"}</p>
              <p><span className="font-medium">Location:</span> {[viewWorker.district, viewWorker.state].filter(Boolean).join(", ") || "—"}</p>
              <p><span className="font-medium">Preferred Country:</span> {viewWorker.preferred_country || "—"}</p>
              <p><span className="font-medium">Migration Readiness:</span> {viewWorker.migration_category || "—"}</p>
              <p><span className="font-medium">Status:</span> {viewWorker.status}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
