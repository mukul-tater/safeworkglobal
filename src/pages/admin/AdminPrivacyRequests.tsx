import { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { adminNavGroups, adminProfileMenu } from "@/config/adminNav";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

type PrivacyRequestRow = {
  id: string;
  requester_id: string | null;
  request_type: string;
  details: string;
  status: string;
  response_summary: string | null;
  created_at: string;
  updated_at: string;
};

const typeLabels: Record<string, string> = {
  access: "Access",
  correction: "Correction",
  erasure: "Erasure",
  withdraw_consent: "Withdraw consent",
  grievance: "Grievance",
  nomination: "Nomination",
};
const statuses = ["received", "in_review", "waiting_for_requester", "completed", "declined"];
const isClosed = (status: string) => status === "completed" || status === "declined";
const daysUntilTarget = (createdAt: string) =>
  Math.ceil((new Date(createdAt).getTime() + 30 * 24 * 60 * 60 * 1000 - Date.now()) / (24 * 60 * 60 * 1000));

export default function AdminPrivacyRequests() {
  const { user } = useAuth();
  const [rows, setRows] = useState<PrivacyRequestRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, { full_name: string | null; email: string | null }>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState("received");
  const [response, setResponse] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const selected = useMemo(() => rows.find((row) => row.id === selectedId) || null, [rows, selectedId]);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("privacy_requests").select("*").order("created_at", { ascending: false });
    if (error) {
      toast.error("Could not load privacy requests");
      setLoading(false);
      return;
    }
    const nextRows = (data || []) as PrivacyRequestRow[];
    setRows(nextRows);
    const ids = [...new Set(nextRows.map((row) => row.requester_id).filter((id): id is string => Boolean(id)))];
    if (ids.length) {
      const { data: profileRows } = await supabase.from("profiles").select("id,full_name,email").in("id", ids);
      setProfiles(Object.fromEntries((profileRows || []).map((profile) => [profile.id, profile])));
    }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!selected) return;
    setStatus(selected.status);
    setResponse(selected.response_summary || "");
  }, [selected?.id]);

  const save = async () => {
    if (!selected || !user) return;
    setSaving(true);
    const { error } = await supabase.from("privacy_requests").update({
      status,
      response_summary: response.trim() || null,
      assigned_to: user.id,
    }).eq("id", selected.id);
    setSaving(false);
    if (error) return toast.error("Could not update privacy request");
    toast.success("Privacy request updated");
    await load();
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Privacy requests</h1>
          <p className="text-sm text-muted-foreground">Review access, correction, erasure, consent withdrawal and grievance requests. The published grievance target is 30 days.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]">
          <Card className="max-h-[75vh] overflow-y-auto">
            <CardHeader><CardTitle>Inbox ({rows.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No requests.</p> : rows.map((row) => (
                <button key={row.id} onClick={() => setSelectedId(row.id)} className="w-full rounded-md border p-3 text-left hover:bg-muted">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{typeLabels[row.request_type] || row.request_type}</span>
                    <Badge variant="outline">{row.status.replaceAll("_", " ")}</Badge>
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{profiles[row.requester_id || ""]?.email || row.requester_id || "Account deleted"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</p>
                  {!isClosed(row.status) && <p className={daysUntilTarget(row.created_at) < 0 ? "mt-1 text-xs font-medium text-destructive" : "mt-1 text-xs text-muted-foreground"}>{daysUntilTarget(row.created_at) < 0 ? "30-day target exceeded" : daysUntilTarget(row.created_at) + " days left in target"}</p>}
                </button>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Request details</CardTitle></CardHeader>
            <CardContent>
              {!selected ? <p className="text-sm text-muted-foreground">Select a request to review.</p> : (
                <div className="space-y-4">
                  <div className="grid gap-2 text-sm sm:grid-cols-2">
                    <p><strong>Type:</strong> {typeLabels[selected.request_type] || selected.request_type}</p>
                    <p><strong>Received:</strong> {new Date(selected.created_at).toLocaleString()}</p>
                    <p><strong>Requester:</strong> {profiles[selected.requester_id || ""]?.full_name || "—"}</p>
                    <p><strong>Contact:</strong> {profiles[selected.requester_id || ""]?.email || "Use account support channel"}</p>
                    <p className="sm:col-span-2 break-all"><strong>Account ID:</strong> {selected.requester_id || "Account deleted"}</p>
                  </div>
                  <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{selected.details || "No additional details supplied."}</div>
                  <div className="space-y-2">
                    <Label htmlFor="privacy-status">Status</Label>
                    <Select value={status} onValueChange={setStatus}>
                      <SelectTrigger id="privacy-status"><SelectValue /></SelectTrigger>
                      <SelectContent>{statuses.map((value) => <SelectItem key={value} value={value}>{value.replaceAll("_", " ")}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="privacy-response">Response summary (visible to the requester)</Label>
                    <Textarea id="privacy-response" rows={4} maxLength={2000} value={response} onChange={(event) => setResponse(event.target.value)} placeholder="Record the action taken or what you need from the requester. Avoid unnecessary personal data." />
                  </div>
                  <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save update"}</Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
