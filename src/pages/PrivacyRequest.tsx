import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import MobileBottomNav from "@/components/MobileBottomNav";
import SEOHead from "@/components/SEOHead";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { SAFEWORK_CONTACT } from "@/config/workerSupport";
import { toast } from "sonner";

const kinds = [
  ["access", "Access my data"],
  ["correction", "Correct or complete my data"],
  ["erasure", "Erase my data where retention is not legally required"],
  ["withdraw_consent", "Withdraw consent"],
  ["grievance", "Raise a privacy grievance"],
  ["nomination", "Nominate someone to exercise my rights"],
] as const;

const labels: Record<string, string> = {
  received: "Received",
  in_review: "In review",
  waiting_for_requester: "Waiting for your response",
  completed: "Completed",
  declined: "Unable to fulfil",
};

export default function PrivacyRequest() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const requestedType = params.get("type") || "access";
  const [kind, setKind] = useState<string>(kinds.some(([value]) => value === requestedType) ? requestedType : "access");
  const [details, setDetails] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!user) return;
    const { data, error } = await supabase.from("privacy_requests")
      .select("id,request_type,details,status,response_summary,created_at")
      .order("created_at", { ascending: false });
    if (error) toast.error("Could not load privacy requests");
    else setRows(data || []);
  };
  useEffect(() => { void load(); }, [user?.id]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setBusy(true);
    const { error } = await supabase.from("privacy_requests").insert({
      requester_id: user.id,
      request_type: kind as (typeof kinds)[number][0],
      details: details.trim(),
    });
    setBusy(false);
    if (error) return toast.error("Could not submit. Please try again or email our privacy contact.");
    setDetails("");
    toast.success("Privacy request submitted");
    await load();
  };

  return (
    <div className="min-h-screen bg-background has-mobile-nav">
      <SEOHead title="Privacy Request | SafeWork Global" description="Submit or track a privacy request with SafeWork Global." />
      <Header />
      <main className="container mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-bold font-heading mb-2">Privacy request</h1>
        <p className="text-sm text-muted-foreground mb-6">Submit a data rights request or grievance. We aim to resolve grievances within 30 days. Do not include passwords, Aadhaar/PAN numbers, or document images.</p>
        {!user ? (
          <Card><CardContent className="space-y-4 p-6">
            <p>Sign in to submit and track a request for your account. If you cannot access your account, email <a className="underline" href={"mailto:" + SAFEWORK_CONTACT.email + "?subject=Privacy%20request"}>{SAFEWORK_CONTACT.email}</a>; we will verify your identity before handling it.</p>
            <Button asChild><Link to="/auth">Sign in</Link></Button>
          </CardContent></Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader><CardTitle>Submit a request</CardTitle></CardHeader>
              <CardContent><form onSubmit={submit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="privacy-kind">Request type</Label>
                  <select id="privacy-kind" value={kind} onChange={(e) => setKind(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    {kinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="privacy-details">Details (optional)</Label>
                  <Textarea id="privacy-details" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 2000))} rows={4} placeholder="Describe the records or issue. Do not include sensitive identity numbers or documents." />
                  <p className="text-xs text-muted-foreground">{details.length}/2000 characters. Your signed-in account identifies this request.</p>
                </div>
                <Button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit request"}</Button>
              </form></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Your requests</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {rows.length === 0 ? <p className="text-sm text-muted-foreground">No requests submitted.</p> : rows.map((row) => (
                  <div key={row.id} className="rounded-md border p-4">
                    <div className="flex justify-between gap-2 text-sm font-medium">
                      <span>{kinds.find(([value]) => value === row.request_type)?.[1] || row.request_type}</span>
                      <span className="text-muted-foreground">{labels[row.status] || row.status}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Submitted {new Date(row.created_at).toLocaleDateString()}</p>
                    {row.details && <p className="mt-3 whitespace-pre-wrap text-sm">{row.details}</p>}
                    {row.response_summary && <p className="mt-3 rounded bg-muted p-3 text-sm"><strong>SafeWork response:</strong> {row.response_summary}</p>}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
        <p className="mt-6 text-sm"><Link to="/privacy" className="underline">Read the Privacy Notice</Link></p>
      </main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
}
