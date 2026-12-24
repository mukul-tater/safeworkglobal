import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminPagination from '@/components/admin/AdminPagination';
import { useAdminPagedList } from '@/hooks/useAdminPagedList';
import { Link } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, CheckCircle2, XCircle, AlertTriangle, ChevronDown, Search } from 'lucide-react';
import { toast } from 'sonner';
import { TRADE_TEST_REPORTING_WINDOW } from '@/data/tradeTestCenters';
import { getJourneyRules } from '@/lib/journeyRules';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  allocateAssessment,
  assessmentWorkerLabel,
  getAssessmentScores,
  getTradeTestAssignmentMode,
  listAssessmentMedia,
  listAssessmentsForQualityReviewPage,
  adminLinkCenterPartner,
  listSsvnPartners,
  listTradeTestCenters,
  listWorkersNeedingAllocation,
  qualityReviewAssessment,
  setTradeTestAssignmentMode,
  signedEvidenceUrl,
  updateTradeTestCenter,
} from '@/modules/trade-test/services/assessmentService';
import type { AssessmentOutcome, AssessmentRow, AssessmentScoresRow, TradeTestCenterRow } from '@/modules/trade-test/types';
import { SOP_SCORE_FIELDS } from '@/modules/trade-test/types';

type Tab = 'allocate' | 'review';
const WORKER_PAGE_SIZE = 25;

type CenterDraft = {
  address: string;
  pincode: string;
  contact_name: string;
  contact_phone: string;
  maps_url: string;
  instructions: string;
  latitude: string;
  longitude: string;
  trades: string[];
  partner_id: string;
};

function draftFromCenter(c: TradeTestCenterRow): CenterDraft {
  return {
    address: c.address || '',
    pincode: c.pincode || '',
    contact_name: c.contact_name || '',
    contact_phone: c.contact_phone || '',
    maps_url: c.maps_url || '',
    instructions: c.instructions || '',
    latitude: c.latitude == null ? '' : String(c.latitude),
    longitude: c.longitude == null ? '' : String(c.longitude),
    trades: c.trades || [],
    partner_id: c.partner_id || '',
  };
}

function centresForSkill(centers: TradeTestCenterRow[], skill: string | null) {
  const wanted = (skill || '').trim();
  if (!wanted) return [];
  return centers.filter((center) => (center.trades || []).includes(wanted));
}

export default function AdminTradeTestAllocations() {
  const [tab, setTab] = useState<Tab>('allocate');
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [workers, setWorkers] = useState<Awaited<ReturnType<typeof listWorkersNeedingAllocation>>>([]);
  const [centers, setCenters] = useState<TradeTestCenterRow[]>([]);
  const [partners, setPartners] = useState<Awaited<ReturnType<typeof listSsvnPartners>>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workerSearch, setWorkerSearch] = useState('');
  const [workerPage, setWorkerPage] = useState(0);
  const [centerByWorker, setCenterByWorker] = useState<Record<string, string>>({});
  const [partnerByWorker, setPartnerByWorker] = useState<Record<string, string>>({});
  const [dateByWorker, setDateByWorker] = useState<Record<string, string>>({});
  const [instrByWorker, setInstrByWorker] = useState<Record<string, string>>({});
  const [centerDrafts, setCenterDrafts] = useState<Record<string, CenterDraft>>({});
  const [editingCenterId, setEditingCenterId] = useState<string | null>(null);
  const [savingCenterId, setSavingCenterId] = useState<string | null>(null);
  const [assignmentMode, setAssignmentMode] = useState<'worker_select' | 'admin_assign'>('worker_select');
  const [savingMode, setSavingMode] = useState(false);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [selectedReview, setSelectedReview] = useState<string | null>(null);
  const [reviewScores, setReviewScores] = useState<AssessmentScoresRow | null>(null);
  const [mediaLinks, setMediaLinks] = useState<Array<{ label: string; url: string }>>([]);

  // Quality review queue: paged on the server.
  const review = useAdminPagedList<AssessmentRow>({
    key: 'trade-test-quality-review',
    fetchPage: ({ from, to }) => listAssessmentsForQualityReviewPage({ from, to }),
  });
  const reviewRows = review.rows;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [w, c, p, mode] = await Promise.all([
        listWorkersNeedingAllocation(),
        listTradeTestCenters(true),
        listSsvnPartners(),
        getTradeTestAssignmentMode(),
      ]);
      setAssignmentMode(mode);
      setWorkers(w);
      setCenters(c);
      setCenterDrafts((prev) => {
        const next = { ...prev };
        for (const row of c) {
          if (!next[row.id]) next[row.id] = draftFromCenter(row);
        }
        return next;
      });
      setPartners(p);

      const nextCenter: Record<string, string> = {};
      const nextDate: Record<string, string> = {};
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dateStr = tomorrow.toISOString().slice(0, 10);
      for (const row of w) {
        nextDate[row.user_id] = dateStr;
        const forSkill = centresForSkill(c, row.primary_skill);
        const match = forSkill.find(
          (x) => x.state.toLowerCase() === (row.state || '').toLowerCase(),
        );
        if (match) nextCenter[row.user_id] = match.id;
        else if (forSkill[0]) nextCenter[row.user_id] = forSkill[0].id;
      }
      setCenterByWorker((prev) => ({ ...nextCenter, ...prev }));
      setDateByWorker((prev) => ({ ...nextDate, ...prev }));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAll = () => {
    void review.reload();
    return load();
  };

  // The allocation queue depends on each worker's latest assessment status, so it is
  // read completely (in pages) and searched / paged here.
  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter((w) =>
      [w.full_name, w.phone, w.primary_skill, w.state].some((v) => (v || '').toLowerCase().includes(q)),
    );
  }, [workers, workerSearch]);
  const workerPageCount = Math.max(1, Math.ceil(filteredWorkers.length / WORKER_PAGE_SIZE));
  const safeWorkerPage = Math.min(workerPage, workerPageCount - 1);
  const pagedWorkers = filteredWorkers.slice(safeWorkerPage * WORKER_PAGE_SIZE, (safeWorkerPage + 1) * WORKER_PAGE_SIZE);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedReview) {
      setReviewScores(null);
      setMediaLinks([]);
      return;
    }
    void (async () => {
      try {
        const [scores, media] = await Promise.all([
          getAssessmentScores(selectedReview),
          listAssessmentMedia(selectedReview),
        ]);
        setReviewScores(scores);
        const links: Array<{ label: string; url: string }> = [];
        for (const m of media) {
          try {
            const url = await signedEvidenceUrl(m.storage_path);
            links.push({ label: m.label || m.media_type, url });
          } catch {
            /* skip */
          }
        }
        setMediaLinks(links);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Failed to load review detail');
      }
    })();
  }, [selectedReview]);

  const onSaveCenter = async (centerId: string) => {
    const draft = centerDrafts[centerId];
    if (!draft) return;
    setSavingCenterId(centerId);
    try {
      const latitude = draft.latitude.trim() ? Number(draft.latitude) : null;
      const longitude = draft.longitude.trim() ? Number(draft.longitude) : null;
      if ((latitude != null && !Number.isFinite(latitude)) || (longitude != null && !Number.isFinite(longitude))) {
        toast.error('Map pin must be a latitude and longitude');
        return;
      }
      await updateTradeTestCenter(centerId, {
        address: draft.address.trim() || null,
        pincode: draft.pincode.trim() || null,
        contact_name: draft.contact_name.trim() || null,
        contact_phone: draft.contact_phone.trim() || null,
        maps_url: draft.maps_url.trim() || null,
        instructions: draft.instructions.trim() || null,
        latitude,
        longitude,
        trades: draft.trades,
      });
      await adminLinkCenterPartner(centerId, draft.partner_id || null);
      toast.success('Centre details saved — workers will see this address');
      await refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save centre');
    } finally {
      setSavingCenterId(null);
    }
  };

  const onAllocate = async (userId: string, verificationId: string) => {
    const centerId = centerByWorker[userId];
    const appointmentDate = dateByWorker[userId];
    if (!centerId || !appointmentDate) {
      toast.error('Pick centre and appointment date');
      return;
    }
    const center = centers.find((c) => c.id === centerId);
    const worker = workers.find((row) => row.user_id === userId);
    if (!center || !centresForSkill([center], worker?.primary_skill || null).length) {
      toast.error(`This centre does not test ${worker?.primary_skill || 'this trade'}`);
      return;
    }
    if (!center?.address?.trim()) {
      toast.warning('This centre has no street address yet — add it in Centre details so the worker can find it.');
    }
    setActing(userId);
    try {
      const rawPartner = partnerByWorker[userId];
      const partnerId =
        rawPartner === '__admin__' || (!rawPartner && partners.length === 0)
          ? null
          : rawPartner || undefined;
      await allocateAssessment({
        workerId: userId,
        verificationId,
        centerId,
        appointmentDate,
        reportingWindow: TRADE_TEST_REPORTING_WINDOW,
        partnerId,
        instructions: instrByWorker[userId]?.trim() || undefined,
      });
      toast.success(
        partnerId === null
          ? 'Allocated — open Conduct trade tests to run it'
          : 'Candidate allocated — waiting for centre accept',
      );
      await refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Allocate failed');
    } finally {
      setActing(null);
    }
  };

  const onReview = async (assessmentId: string, outcome: AssessmentOutcome) => {
    setActing(assessmentId);
    try {
      await qualityReviewAssessment({
        assessmentId,
        outcome,
        notes: notesById[assessmentId] || undefined,
      });
      toast.success(`Marked ${outcome.replace('_', ' ')}`);
      setSelectedReview(null);
      await refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Review failed');
    } finally {
      setActing(null);
    }
  };

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin"
      portalName="Admin"
      profileMenuItems={adminProfileMenu}
    >
      <div className="space-y-6 max-w-5xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold font-heading">Assign trade test</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Assign candidates to a centre. Choose <strong>Admin will conduct</strong> when no SSVN partner is live, then open Conduct trade tests.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/trade-tests">Conduct trade tests</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/partners-v2?type=SSVN">Approve trade test partners</Link>
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">Who picks the centre</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {assignmentMode === 'worker_select'
                  ? 'Workers choose the nearest centre that tests their trade, then pick a date.'
                  : 'Workers wait. SafeWork assigns the centre, date, and partner.'}
              </p>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className={assignmentMode === 'admin_assign' ? 'font-medium' : 'text-muted-foreground'}>
                SafeWork assigns
              </span>
              <Switch
                checked={assignmentMode === 'worker_select'}
                disabled={savingMode}
                onCheckedChange={(checked) => {
                  const next = checked ? 'worker_select' : 'admin_assign';
                  setSavingMode(true);
                  void setTradeTestAssignmentMode(next)
                    .then(() => {
                      setAssignmentMode(next);
                      toast.success(checked ? 'Workers can choose a centre' : 'SafeWork assigns centres');
                    })
                    .catch((e) => toast.error(e instanceof Error ? e.message : 'Could not save'))
                    .finally(() => setSavingMode(false));
                }}
              />
              <span className={assignmentMode === 'worker_select' ? 'font-medium' : 'text-muted-foreground'}>
                Worker chooses
              </span>
            </div>
          </CardContent>
        </Card>

        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            <TabsTrigger value="allocate">Allocate ({workers.length})</TabsTrigger>
            <TabsTrigger value="review">Quality review ({review.total ?? reviewRows.length})</TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === 'allocate' && loadError ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm text-destructive">Could not load the allocation queue: {loadError}</p>
              <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
            </CardContent>
          </Card>
        ) : tab === 'allocate' && loading ? (
          <div className="flex items-center gap-2 text-muted-foreground py-12">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : tab === 'allocate' ? (
          <div className="space-y-3">
            {centers.length > 0 && (
              <Card>
                <CardContent className="p-4 space-y-3">
                  <div>
                    <p className="font-medium">Centre details</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Set the trades, a map pin, and the approved partner who runs the centre. Workers only see centres that test their job and have a partner linked. Partner company names stay hidden from workers.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {centers.map((c) => {
                      const draft = centerDrafts[c.id] || draftFromCenter(c);
                      const open = editingCenterId === c.id;
                      const missingAddress = !(c.address || '').trim();
                      const patchDraft = (key: Exclude<keyof CenterDraft, 'trades'>, value: string) =>
                        setCenterDrafts((prev) => ({
                          ...prev,
                          [c.id]: { ...(prev[c.id] || draftFromCenter(c)), [key]: value },
                        }));
                      return (
                        <div key={c.id} className="rounded-lg border">
                          <button
                            type="button"
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm"
                            onClick={() => setEditingCenterId((id) => (id === c.id ? null : c.id))}
                          >
                            <span>
                              <span className="font-medium">{c.name}</span>
                              <span className="text-muted-foreground">
                                {' '}
                                · {c.city}, {c.state}
                              </span>
                              {missingAddress && (
                                <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">
                                  No street address
                                </span>
                              )}
                            </span>
                            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground ${open ? 'rotate-180' : ''}`} />
                          </button>
                          {open && (
                            <div className="border-t p-3 space-y-3">
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5 sm:col-span-2">
                                  <Label>Street address</Label>
                                  <Input
                                    value={draft.address}
                                    onChange={(e) => patchDraft('address', e.target.value)}
                                    placeholder="Building, road, area"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label>PIN code</Label>
                                  <Input
                                    value={draft.pincode}
                                    onChange={(e) => patchDraft('pincode', e.target.value)}
                                    placeholder="302001"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label>Maps URL</Label>
                                  <Input
                                    value={draft.maps_url}
                                    onChange={(e) => patchDraft('maps_url', e.target.value)}
                                    placeholder="https://maps.google.com/…"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label>Contact name</Label>
                                  <Input
                                    value={draft.contact_name}
                                    onChange={(e) => patchDraft('contact_name', e.target.value)}
                                    placeholder="Centre coordinator"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label>Contact phone</Label>
                                  <Input
                                    value={draft.contact_phone}
                                    onChange={(e) => patchDraft('contact_phone', e.target.value)}
                                    placeholder="10-digit mobile"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label>Latitude</Label>
                                  <Input
                                    value={draft.latitude}
                                    onChange={(e) => patchDraft('latitude', e.target.value)}
                                    placeholder="26.9124"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label>Longitude</Label>
                                  <Input
                                    value={draft.longitude}
                                    onChange={(e) => patchDraft('longitude', e.target.value)}
                                    placeholder="75.7873"
                                  />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                  <Label>Trade test partner login</Label>
                                  <Select
                                    value={draft.partner_id || '__none__'}
                                    onValueChange={(value) => {
                                      setCenterDrafts((prev) => ({
                                        ...prev,
                                        [c.id]: {
                                          ...(prev[c.id] || draft),
                                          partner_id: value === '__none__' ? '' : value,
                                        },
                                      }));
                                    }}
                                  >
                                    <SelectTrigger>
                                      <SelectValue placeholder="Link a partner" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__none__">No partner linked</SelectItem>
                                      {partners.map((p) => (
                                        <SelectItem key={p.id} value={p.id}>
                                          {p.partner_code || p.id.slice(0, 8)}
                                          {p.company_name ? ` — ${p.company_name}` : ''}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                  <Label>Trades this centre can test</Label>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {getJourneyRules().tradeTestSkills.map((skill) => {
                                      const checked = draft.trades.includes(skill);
                                      return (
                                        <label key={skill} className="flex items-center gap-2 text-sm">
                                          <Checkbox
                                            checked={checked}
                                            onCheckedChange={(value) => {
                                              const next = value
                                                ? [...draft.trades, skill]
                                                : draft.trades.filter((item) => item !== skill);
                                              setCenterDrafts((prev) => ({
                                                ...prev,
                                                [c.id]: { ...(prev[c.id] || draft), trades: next },
                                              }));
                                            }}
                                          />
                                          {skill}
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                  <Label>Default instructions</Label>
                                  <Textarea
                                    rows={2}
                                    value={draft.instructions}
                                    onChange={(e) => patchDraft('instructions', e.target.value)}
                                    placeholder="Bring original Aadhaar. Report between 9:00 AM and 10:00 AM."
                                  />
                                </div>
                              </div>
                              <Button
                                size="sm"
                                disabled={savingCenterId === c.id}
                                onClick={() => void onSaveCenter(c.id)}
                              >
                                {savingCenterId === c.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                                ) : null}
                                Save centre details
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                className="pl-9"
                placeholder="Search name, phone, trade or state"
                aria-label="Search workers waiting for allocation"
                value={workerSearch}
                onChange={(e) => { setWorkerSearch(e.target.value); setWorkerPage(0); }}
              />
            </div>
            {filteredWorkers.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground text-sm">
                  {workers.length === 0 ? 'No workers waiting for trade test allocation.' : 'No workers match this search.'}
                </CardContent>
              </Card>
            ) : (
              pagedWorkers.map((w) => (
                <Card key={w.user_id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{w.full_name || w.phone || 'Unnamed worker'}</p>
                        <p className="text-xs text-muted-foreground">
                          {w.primary_skill || 'Skill TBD'}
                          {w.state ? ` · ${w.state}` : ''}
                          {w.phone ? ` · ${w.phone}` : ''}
                        </p>
                      </div>
                      <Badge variant="outline">Needs allocation</Badge>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label>Centre</Label>
                        <Select
                          value={centerByWorker[w.user_id] || ''}
                          onValueChange={(v) =>
                            setCenterByWorker((prev) => ({ ...prev, [w.user_id]: v }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select centre" />
                          </SelectTrigger>
                          <SelectContent>
                            {centresForSkill(centers, w.primary_skill).map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                                {c.latitude == null ? ' (no map pin)' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {centresForSkill(centers, w.primary_skill).length === 0 && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400">
                            No centre is set up to test {w.primary_skill || 'this trade'}.
                          </p>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <Label>SSVN partner</Label>
                        <Select
                          value={
                            partnerByWorker[w.user_id] ||
                            (partners.length === 0 ? '__admin__' : '__auto__')
                          }
                          onValueChange={(v) =>
                            setPartnerByWorker((prev) => ({
                              ...prev,
                              [w.user_id]: v === '__auto__' ? '' : v,
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Linked / select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__admin__">Admin will conduct (no partner)</SelectItem>
                            <SelectItem value="__auto__">Use centre-linked partner</SelectItem>
                            {partners.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.partner_code || p.id.slice(0, 8)}
                                {p.company_name ? ` — ${p.company_name}` : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Appointment date</Label>
                        <Input
                          type="date"
                          value={dateByWorker[w.user_id] || ''}
                          onChange={(e) =>
                            setDateByWorker((prev) => ({ ...prev, [w.user_id]: e.target.value }))
                          }
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Report {TRADE_TEST_REPORTING_WINDOW}
                        </p>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Instructions for this worker</Label>
                      <Textarea
                        rows={2}
                        value={instrByWorker[w.user_id] || ''}
                        onChange={(e) =>
                          setInstrByWorker((prev) => ({ ...prev, [w.user_id]: e.target.value }))
                        }
                        placeholder="Override centre default — gate, documents, reporting notes…"
                      />
                    </div>
                    <Button
                      size="sm"
                      disabled={acting === w.user_id}
                      onClick={() => void onAllocate(w.user_id, w.verification_id)}
                    >
                      {acting === w.user_id ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : null}
                      Allocate to centre
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
            <AdminPagination
              page={safeWorkerPage}
              pageSize={WORKER_PAGE_SIZE}
              total={filteredWorkers.length}
              rowCount={pagedWorkers.length}
              hasNext={safeWorkerPage + 1 < workerPageCount}
              onPageChange={setWorkerPage}
              noun="workers"
            />
            {partners.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No approved SSVN partners yet. Choose <strong>Admin will conduct</strong> when allocating, then run the test from Conduct trade tests.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {review.error ? (
              <Card>
                <CardContent className="p-8 text-center space-y-3">
                  <p className="text-sm text-destructive">Could not load the review queue: {review.error.message}</p>
                  <Button size="sm" variant="outline" onClick={() => void review.reload()}>Retry</Button>
                </CardContent>
              </Card>
            ) : review.loading ? (
              <div className="flex items-center gap-2 text-muted-foreground py-12">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : reviewRows.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground text-sm">
                  No centre submissions waiting for quality review.
                </CardContent>
              </Card>
            ) : (
              reviewRows.map((a) => (
                <Card key={a.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div>
                        <p className="font-medium">{assessmentWorkerLabel(a)}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.center_name || a.trade_test_center_id}
                          {a.primary_skill ? ` · ${a.primary_skill}` : ''}
                          {a.overall_score != null ? ` · Score ${a.overall_score}` : ''}
                        </p>
                      </div>
                      <Badge>{a.status}</Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSelectedReview((id) => (id === a.id ? null : a.id))
                      }
                    >
                      {selectedReview === a.id ? 'Hide detail' : 'Review scorecard & evidence'}
                    </Button>
                    {selectedReview === a.id && (
                      <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
                        {reviewScores ? (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            {SOP_SCORE_FIELDS.map((f) => (
                              <div key={f.key} className="rounded border bg-background px-2 py-1.5">
                                <p className="text-muted-foreground">{f.label}</p>
                                <p className="font-semibold">{String((reviewScores as unknown as Record<string, unknown>)[f.key] ?? '—')}</p>
                              </div>
                            ))}
                            <div className="rounded border bg-background px-2 py-1.5 col-span-2">
                              <p className="text-muted-foreground">Assessor</p>
                              <p className="font-semibold">{reviewScores.assessor_name}</p>
                              {reviewScores.remarks && (
                                <p className="text-muted-foreground mt-1">{reviewScores.remarks}</p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">No scores found.</p>
                        )}
                        {mediaLinks.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {mediaLinks.map((m) => (
                              <a
                                key={m.url}
                                href={m.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-primary underline"
                              >
                                {m.label}
                              </a>
                            ))}
                          </div>
                        )}
                        <div className="space-y-1.5">
                          <Label>Quality notes</Label>
                          <Textarea
                            value={notesById[a.id] || ''}
                            onChange={(e) =>
                              setNotesById((prev) => ({ ...prev, [a.id]: e.target.value }))
                            }
                            rows={2}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={acting === a.id}
                            onClick={() => void onReview(a.id, 'pass')}
                          >
                            <CheckCircle2 className="h-4 w-4 mr-1" /> Pass
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={acting === a.id}
                            onClick={() => void onReview(a.id, 'conditional_pass')}
                          >
                            <AlertTriangle className="h-4 w-4 mr-1" /> Conditional pass
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={acting === a.id}
                            onClick={() => void onReview(a.id, 'fail')}
                          >
                            <XCircle className="h-4 w-4 mr-1" /> Fail
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
            {!review.error && (
              <AdminPagination
                page={review.page}
                pageSize={review.pageSize}
                total={review.total}
                rowCount={reviewRows.length}
                hasNext={review.hasNext}
                fetching={review.fetching}
                onPageChange={review.setPage}
                noun="submissions"
              />
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
