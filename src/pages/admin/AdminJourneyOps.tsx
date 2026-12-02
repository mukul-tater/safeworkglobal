import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { deploymentItemStatus, getDeploymentChecklist, isBuiltinDeploymentKey } from '@/lib/journeyRules';
import { displayableEmail } from '@/lib/workerAuthEmail';
import SkillMediaGallery from '@/components/worker/SkillMediaGallery';
import {
  loadWorkersSkillsWithMedia,
  type WorkerSkillWithMedia,
} from '@/lib/workerSkillMedia';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  VERIFICATION_STAGE_LABELS,
  workerHasProgressPastInterview,
  type VerificationStage,
} from '@/modules/worker-verification/constants';
import {
  approveMedical,
  approveTradeTest,
  createBondTemplate,
  getServiceChargesForJobs,
  listBondTemplates,
  listInterviewers,
  markPdotCompleted,
  medicalTestDocumentsComplete,
  listMedicalReports,
  recordInterviewScore,
  reviewWorkerKyc,
  loadAdminKycPacks,
  scheduleWorkerAssessment,
  scheduleWorkerInterview,
  setActiveBondTemplate,
  setPdotPlan,
  updateDeploymentChecklist,
  type AdminKycDocument,
} from '@/modules/worker-verification/services/verificationService';
import type { BondTemplate } from '@/modules/worker-verification/types';
import AdminBondSecurityReview from '@/pages/admin/AdminBondSecurityReview';
import AdminBankTransferReview from '@/pages/admin/AdminBankTransferReview';
import AdminJobSwitchPanel from '@/pages/admin/AdminJobSwitchPanel';
import JobOfferLetterUpload from '@/components/offers/JobOfferLetterUpload';

type OpsTab = 'kyc' | 'interview' | 'offer' | 'payment' | 'trade_test' | 'medical' | 'bond' | 'pdot' | 'deployment';

const TABS: { value: OpsTab; label: string }[] = [
  { value: 'kyc', label: 'KYC' },
  { value: 'interview', label: 'Interviews' },
  { value: 'offer', label: 'Offer letters' },
  { value: 'payment', label: 'Payments' },
  { value: 'trade_test', label: 'Trade test' },
  { value: 'medical', label: 'Medical' },
  { value: 'bond', label: 'Bond' },
  { value: 'pdot', label: 'PDOT' },
  { value: 'deployment', label: 'Deployment' },
];

const isOpsTab = (value: string | null): value is OpsTab =>
  TABS.some((t) => t.value === value);

type Row = Record<string, any> & {
  id: string;
  user_id: string;
  stage: string;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  medical_report_urls?: unknown;
  medical_blood_report_url?: string | null;
  medical_xray_report_url?: string | null;
  medical_xray_photo_url?: string | null;
  medical_result_url?: string | null;
  pan_number?: string | null;
  aadhaar_number?: string | null;
  aadhaar_last4?: string | null;
  passport_number?: string | null;
  passport_expiry?: string | null;
  kyc_submitted_at?: string | null;
  kycDocs?: AdminKycDocument[];
  skillProofs?: WorkerSkillWithMedia[];
};

const fmt = (v?: string | null) =>
  v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

function formatAadhaar(value?: string | null, last4?: string | null) {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length === 12) return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
  if (last4) return `XXXX XXXX ${last4}`;
  return value || '—';
}

function isPdfUrl(url: string, name?: string) {
  return /\.pdf(\?|$)/i.test(url) || /\.pdf$/i.test(name || '');
}

function formatDateOnly(iso?: string | null) {
  if (!iso) return '—';
  const d = iso.length <= 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function AdminSkillProofs({
  skills,
  primarySkill,
  submittedAt,
}: {
  skills: WorkerSkillWithMedia[];
  primarySkill?: string | null;
  submittedAt?: string | null;
}) {
  const ordered = [...skills].sort((a, b) => {
    const aPri = a.skill_name === primarySkill ? 0 : 1;
    const bPri = b.skill_name === primarySkill ? 0 : 1;
    if (aPri !== bPri) return aPri - bPri;
    return Number(b.media.length > 0) - Number(a.media.length > 0);
  });
  const withMedia = ordered.filter((s) => s.media.length > 0);
  const photoCount = withMedia.reduce(
    (n, s) => n + s.media.filter((m) => m.media_type === 'photo').length,
    0,
  );
  const videoCount = withMedia.reduce(
    (n, s) => n + s.media.filter((m) => m.media_type === 'video').length,
    0,
  );

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold">Skill proof</p>
        <p className="text-xs text-muted-foreground">
          {photoCount} photo{photoCount === 1 ? '' : 's'} · {videoCount} video
          {videoCount === 1 ? '' : 's'}
          {submittedAt ? ` · ${fmt(submittedAt)}` : ''}
        </p>
      </div>
      {withMedia.length === 0 ? (
        <p className="text-xs text-amber-700">
          No work photos or videos uploaded yet.
        </p>
      ) : (
        withMedia.map((skill) => (
          <div key={skill.id} className="space-y-1.5">
            <p className="text-xs font-medium">
              {skill.skill_name}
              {skill.years_of_experience
                ? ` · ${skill.years_of_experience} yr${skill.years_of_experience === 1 ? '' : 's'}`
                : ''}
            </p>
            <SkillMediaGallery
              items={skill.media}
              label={skill.skill_name}
              thumbnailPhotoClassName="h-24 w-24"
              thumbnailVideoClassName="h-24 w-36"
            />
          </div>
        ))
      )}
    </div>
  );
}

export default function AdminJourneyOps() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: OpsTab = isOpsTab(searchParams.get('tab')) ? searchParams.get('tab') as OpsTab : 'kyc';
  const setTab = (next: OpsTab) => setSearchParams({ tab: next }, { replace: true });
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, Record<string, string>>>({});
  const [interviewers, setInterviewers] = useState<
    { user_id: string; full_name: string | null; email: string | null; isAdmin?: boolean }[]
  >([]);
  const [templates, setTemplates] = useState<BondTemplate[]>([]);
  const [tplForm, setTplForm] = useState({
    version: '',
    title: '',
    address: '',
    instructions: '',
    workerChequeAmount: '',
    guarantorChequeAmount: '',
  });
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [pendingInterview, setPendingInterview] = useState<{
    userId: string;
    name: string;
    whenIso: string;
    meetingUrl: string;
    interviewerUserId: string;
    rewind: boolean;
    stage: string;
  } | null>(null);

  const setField = (id: string, key: string, value: string) =>
    setForm((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [key]: value } }));
  const field = (id: string, key: string) => form[id]?.[key] ?? '';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      let query = (supabase as any)
        .from('worker_verification')
        .select('*')
        .order('updated_at', { ascending: false });

      if (tab === 'kyc') query = query.eq('kyc_status', 'submitted');
      else if (tab === 'interview') query = query.in('stage', ['kyc', 'interview', 'awaiting_interview']);
      else if (tab === 'offer') query = query.eq('stage', 'awaiting_offer');
      else if (tab === 'payment') query = query.eq('stage', 'awaiting_payment');
      else if (tab === 'trade_test') query = query.eq('stage', 'trade_test');
      else if (tab === 'medical') query = query.eq('stage', 'medical');
      else if (tab === 'bond') query = query.eq('stage', 'bond');
      else if (tab === 'pdot') query = query.eq('stage', 'pdot');
      else query = query.eq('stage', 'deployment');

      const { data, error } = await query;
      if (error) throw error;
      const list = (data || []) as Row[];

      if (list.length) {
        const ids = list.map((r) => r.user_id);
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, phone, email')
          .in('id', ids);
        const map = new Map((profiles || []).map((p) => [p.id, p]));
        list.forEach((r) => {
          const p = map.get(r.user_id);
          r.full_name = p?.full_name;
          r.phone = p?.phone;
          r.email = displayableEmail(p?.email) || null;
        });
        if (tab === 'payment') {
          const jobIds = list.map((r) => r.journey_job_id).filter((id): id is string => Boolean(id));
          if (jobIds.length) {
            const fees = await getServiceChargesForJobs(jobIds);
            const { data: applications } = await supabase
              .from('job_applications')
              .select('worker_id, job_id, applied_service_charge')
              .in('worker_id', ids)
              .in('job_id', jobIds);
            const appliedFees = new Map(
              (applications || []).map((application) => [
                `${application.worker_id}:${application.job_id}`,
                application.applied_service_charge,
              ]),
            );
            list.forEach((r) => {
              const appliedFee = r.journey_job_id
                ? appliedFees.get(`${r.user_id}:${r.journey_job_id}`)
                : null;
              r.service_charge = appliedFee ?? (r.journey_job_id ? fees.get(r.journey_job_id) ?? 0 : 0);
            });
          }
        }
        if (tab === 'kyc') {
          const packs = await loadAdminKycPacks(ids);
          list.forEach((r) => {
            const pack = packs.get(r.user_id);
            if (!pack) return;
            r.pan_number = pack.pan_number;
            r.aadhaar_number = pack.aadhaar_number;
            r.aadhaar_last4 = pack.aadhaar_last4;
            r.passport_number = pack.passport_number;
            r.passport_expiry = pack.passport_expiry;
            r.kyc_submitted_at = r.kyc_submitted_at || pack.kyc_submitted_at;
            r.kycDocs = pack.docs;
          });
        }
        if (tab === 'interview') {
          try {
            const proofs = await loadWorkersSkillsWithMedia(ids);
            list.forEach((r) => {
              r.skillProofs = proofs.get(r.user_id) ?? [];
            });
          } catch {
            list.forEach((r) => {
              r.skillProofs = [];
            });
          }
        }
      }
      setRows(list);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load workers');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (tab === 'interview') {
      listInterviewers()
        .then((list) => {
          if (user && !list.some((i) => i.user_id === user.id)) {
            list = [
              ...list,
              {
                user_id: user.id,
                full_name: (user.user_metadata?.full_name as string) || null,
                email: user.email ?? null,
                isAdmin: true,
              },
            ];
          }
          setInterviewers(list);
        })
        .catch(() => {
          if (user) {
            setInterviewers([
              {
                user_id: user.id,
                full_name: (user.user_metadata?.full_name as string) || null,
                email: user.email ?? null,
                isAdmin: true,
              },
            ]);
          } else {
            setInterviewers([]);
          }
        });
    }
    if (tab === 'bond') {
      listBondTemplates().then(setTemplates).catch(() => setTemplates([]));
    }
  }, [tab, user]);

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setActingId(id);
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setActingId(null);
    }
  };

  const confirmPendingInterview = () => {
    const pending = pendingInterview;
    if (!pending) return;
    setPendingInterview(null);
    void run(
      pending.userId,
      () =>
        scheduleWorkerInterview({
          userId: pending.userId,
          scheduledAt: pending.whenIso,
          meetingUrl: pending.meetingUrl,
          interviewerUserId: pending.interviewerUserId,
          confirmRewind: pending.rewind,
        }).then(async (interviewId) => {
          const { error } = await supabase.functions.invoke('email-journey-step-cleared', {
            body: { kind: 'interview_scheduled', user_id: pending.userId },
          });
          if (error) console.error('interview email failed', error);
          return interviewId;
        }),
      pending.rewind
        ? 'Interview scheduled — worker sent back to the interview step'
        : 'Interview scheduled',
    );
  };

  const renderActions = (r: Row) => {
    const busy = actingId === r.user_id;

    if (tab === 'kyc') {
      const docs = r.kycDocs || [];
      return (
        <div className="space-y-3">
          <div className="text-xs text-muted-foreground">
            Aadhaar / PAN submitted {fmt(r.kyc_submitted_at)}
          </div>
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">PAN</dt>
              <dd className="font-mono text-[13px]">{r.pan_number || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Aadhaar</dt>
              <dd className="font-mono text-[13px]">{formatAadhaar(r.aadhaar_number, r.aadhaar_last4)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Passport</dt>
              <dd className="font-mono text-[13px]">{r.passport_number || 'Not provided'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Passport expiry</dt>
              <dd className="text-[13px]">{formatDateOnly(r.passport_expiry)}</dd>
            </div>
          </dl>
          {docs.length === 0 ? (
            <p className="text-sm text-amber-700">
              No KYC photos found for this worker. Ask them to re-upload Aadhaar / PAN before approving.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {docs.map((doc) => (
                <a
                  key={doc.id}
                  href={doc.view_url}
                  target="_blank"
                  rel="noreferrer"
                  className="group overflow-hidden rounded-lg border border-border bg-muted/20 hover:border-primary/50"
                >
                  <div className="flex h-36 items-center justify-center overflow-hidden bg-muted/40">
                    {isPdfUrl(doc.view_url, doc.document_name) ? (
                      <span className="px-2 text-center text-xs text-muted-foreground">PDF — open to view</span>
                    ) : (
                      <img
                        src={doc.view_url}
                        alt={doc.document_name}
                        className="h-full w-full object-contain"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                    <span className="min-w-0 truncate text-xs font-medium">{doc.document_name}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground group-hover:text-primary" />
                  </div>
                </a>
              ))}
            </div>
          )}
          <Textarea
            rows={2}
            placeholder="Reason (required if rejecting)"
            value={field(r.user_id, 'reason')}
            onChange={(e) => setField(r.user_id, 'reason', e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void run(r.user_id, () => reviewWorkerKyc(r.user_id, true), 'KYC verified')}
            >
              Approve KYC
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                const reason = field(r.user_id, 'reason').trim();
                if (!reason) {
                  toast.error('Enter a reason so the worker knows what to re-upload');
                  return;
                }
                void run(
                  r.user_id,
                  () => reviewWorkerKyc(r.user_id, false, reason),
                  'Worker asked to re-upload KYC',
                );
              }}
            >
              Reject & ask to re-upload
            </Button>
          </div>
        </div>
      );
    }

    if (tab === 'interview') {
      const kycOk = r.kyc_status === 'verified';
      return (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">
            KYC: <strong>{r.kyc_status || 'pending'}</strong> · Scheduled: {fmt(r.interview_scheduled_at)}
          </div>
          <AdminSkillProofs
            skills={r.skillProofs || []}
            primarySkill={r.primary_skill}
            submittedAt={r.media_submitted_at}
          />
          {!kycOk ? (
            <p className="text-xs text-amber-600">Verify KYC before scheduling the video interview.</p>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Date &amp; time</Label>
                  <Input
                    type="datetime-local"
                    value={field(r.user_id, 'when')}
                    onChange={(e) => setField(r.user_id, 'when', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Meeting link</Label>
                  <Input
                    placeholder="https://meet.google.com/…"
                    value={field(r.user_id, 'link')}
                    onChange={(e) => setField(r.user_id, 'link', e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Interviewer</Label>
                <Select
                  value={field(r.user_id, 'interviewer') || user?.id || ''}
                  onValueChange={(v) => setField(r.user_id, 'interviewer', v)}
                >
                  <SelectTrigger><SelectValue placeholder="Assign interviewer" /></SelectTrigger>
                  <SelectContent>
                    {interviewers.map((i) => (
                      <SelectItem key={i.user_id} value={i.user_id}>
                        {i.full_name || i.email || i.user_id.slice(0, 8)}
                        {i.isAdmin ? ' (admin)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Defaults to you. Admins can conduct interviews while the interviewer portal is Coming Soon.
                </p>
              </div>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => {
                  const when = field(r.user_id, 'when');
                  const link = field(r.user_id, 'link');
                  const who = field(r.user_id, 'interviewer') || user?.id;
                  if (!when || !link || !who) {
                    toast.error('Date, meeting link and interviewer are all required');
                    return;
                  }
                  setPendingInterview({
                    userId: r.user_id,
                    name: r.full_name || 'this worker',
                    whenIso: new Date(when).toISOString(),
                    meetingUrl: link,
                    interviewerUserId: who,
                    rewind: workerHasProgressPastInterview(r),
                    stage: r.stage,
                  });
                }}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                {r.interview_scheduled_at ? 'Reschedule / reassign' : 'Schedule interview'}
              </Button>
            </>
          )}
          {r.stage === 'awaiting_interview' && (
            <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end pt-2 border-t border-border">
              <div className="space-y-1">
                <Label className="text-xs">Score (0–100)</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={field(r.user_id, 'score') || '75'}
                  onChange={(e) => setField(r.user_id, 'score', e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Notes</Label>
                <Input
                  value={field(r.user_id, 'scoreNotes')}
                  onChange={(e) => setField(r.user_id, 'scoreNotes', e.target.value)}
                />
              </div>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(
                    r.user_id,
                    () =>
                      recordInterviewScore(
                        r.user_id,
                        Number(field(r.user_id, 'score') || 75),
                        field(r.user_id, 'scoreNotes'),
                      ),
                    'Interview scored — offer letter is next',
                  )
                }
              >
                Save score
              </Button>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'offer') {
      return (
        <JobOfferLetterUpload
          userId={r.user_id}
          jobId={r.journey_job_id}
          onChanged={() => void load()}
        />
      );
    }

    if (tab === 'payment') {
      const fee = Number(r.service_charge);
      return (
        <AdminBankTransferReview
          userId={r.user_id}
          expectedFee={Number.isFinite(fee) && fee > 0 ? fee : 0}
          busy={busy}
          onDone={async () => {
            await load();
          }}
        />
      );
    }

    if (tab === 'trade_test') {
      return (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Status: <strong>{r.trade_test_status || 'pending'}</strong>
            {r.trade_test_center_name ? ` · Centre: ${r.trade_test_center_name}` : ' · Centre not assigned'}
            {r.trade_test_reporting_window ? ` · Report ${r.trade_test_reporting_window}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link to="/admin/trade-test-allocations">Assign centre &amp; partner</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to={`/admin/trade-tests?worker=${r.user_id}`}>Conduct this trade test</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/partners-v2?type=SSVN">Approve trade test partners</Link>
            </Button>
            {r.trade_test_result_url && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void run(r.user_id, () => approveTradeTest(r.user_id), 'Trade test passed')}
              >
                Legacy approve upload
              </Button>
            )}
          </div>
        </div>
      );
    }

    if (tab === 'medical') {
      return (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">
            Status: <strong>{r.medical_status || 'pending'}</strong>
            {' · '}Scheduled: {fmt(r.medical_scheduled_at)}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {(() => {
              const reports = listMedicalReports(r);
              if (!reports.length) {
                return <span className="text-muted-foreground">No reports uploaded yet</span>;
              }
              return reports.map((report, i) => (
                <a
                  key={report.id}
                  className="text-primary underline"
                  href={report.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {report.name || `Report ${i + 1}`}
                </a>
              ));
            })()}
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">Date &amp; time</Label>
              <Input
                type="datetime-local"
                value={field(r.user_id, 'when')}
                onChange={(e) => setField(r.user_id, 'when', e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Place / centre</Label>
              <Input
                value={field(r.user_id, 'place')}
                onChange={(e) => setField(r.user_id, 'place', e.target.value)}
              />
            </div>
          </div>
          <Textarea
            rows={2}
            placeholder="Instructions for the worker (documents, reporting time…)"
            value={field(r.user_id, 'instr')}
            onChange={(e) => setField(r.user_id, 'instr', e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                const when = field(r.user_id, 'when');
                if (!when) {
                  toast.error('Pick a date and time');
                  return;
                }
                void run(
                  r.user_id,
                  () =>
                    scheduleWorkerAssessment({
                      userId: r.user_id,
                      kind: 'medical',
                      scheduledAt: new Date(when).toISOString(),
                      place: field(r.user_id, 'place'),
                      instructions: field(r.user_id, 'instr'),
                    }),
                  'Schedule sent to worker',
                );
              }}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Save schedule
            </Button>
            <Button
              size="sm"
              disabled={busy || !medicalTestDocumentsComplete(r)}
              onClick={() => void run(r.user_id, () => approveMedical(r.user_id), 'Medical passed')}
            >
              Approve medical
            </Button>
          </div>
        </div>
      );
    }

    if (tab === 'bond') {
      return (
        <AdminBondSecurityReview
          userId={r.user_id}
          workerName={r.full_name}
          workerId={r.user_id}
          state={r.state}
          bondStatus={r.bond_status}
          busy={busy}
          onDone={async () => {
            await load();
          }}
        />
      );
    }

    if (tab === 'pdot') {
      return (
        <div className="space-y-2">
          <div className="text-xs text-muted-foreground">
            PDOT: <strong>{r.pdot_status || 'pending'}</strong> · Batch {r.pdot_batch || '—'} ·{' '}
            {fmt(r.pdot_scheduled_at)}
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <Input
              placeholder="Training provider"
              value={field(r.user_id, 'provider')}
              onChange={(e) => setField(r.user_id, 'provider', e.target.value)}
            />
            <Input
              placeholder="Batch"
              value={field(r.user_id, 'batch')}
              onChange={(e) => setField(r.user_id, 'batch', e.target.value)}
            />
            <Input
              placeholder="Training link"
              value={field(r.user_id, 'url')}
              onChange={(e) => setField(r.user_id, 'url', e.target.value)}
            />
            <Input
              type="datetime-local"
              value={field(r.user_id, 'when')}
              onChange={(e) => setField(r.user_id, 'when', e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(
                  r.user_id,
                  () =>
                    setPdotPlan({
                      userId: r.user_id,
                      provider: field(r.user_id, 'provider'),
                      batch: field(r.user_id, 'batch'),
                      trainingUrl: field(r.user_id, 'url'),
                      scheduledAt: field(r.user_id, 'when')
                        ? new Date(field(r.user_id, 'when')).toISOString()
                        : null,
                    }),
                  'PDOT plan saved',
                )
              }
            >
              Save PDOT plan
            </Button>
            <Button
              size="sm"
              disabled={busy || r.bond_status !== 'approved' || !r.bond_received_at}
              onClick={() =>
                void run(
                  r.user_id,
                  () => markPdotCompleted(r.user_id, field(r.user_id, 'proof') || undefined),
                  'PDOT completed — worker is GCC ready',
                )
              }
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Mark completed → GCC ready
            </Button>
          </div>
          <Input
            placeholder="Certificate proof URL"
            value={field(r.user_id, 'proof')}
            onChange={(e) => setField(r.user_id, 'proof', e.target.value)}
          />
          {r.bond_status !== 'approved' || !r.bond_received_at ? (
            <p className="text-xs text-amber-600">Bond documents must be approved and the original received before PDOT completion.</p>
          ) : null}
        </div>
      );
    }

    // deployment
    const stepKeys = getDeploymentChecklist().map((item) => ({
      key: item.key,
      label: item.label,
      current: deploymentItemStatus(r, item.key),
    }));
    return (
      <div className="space-y-2">
        <div className="grid sm:grid-cols-2 gap-2">
          {stepKeys.map((s) => (
            <div key={s.key} className="space-y-1">
              <Label className="text-xs">{s.label}</Label>
              <Select
                value={field(r.user_id, s.key) || s.current || 'pending'}
                onValueChange={(v) => setField(r.user_id, s.key, v)}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <Textarea
          rows={2}
          placeholder="Notes"
          value={field(r.user_id, 'notes') || r.deployment_notes || ''}
          onChange={(e) => setField(r.user_id, 'notes', e.target.value)}
        />
        <div className="flex items-center gap-2">
          <Switch
            checked={field(r.user_id, 'deployed') === 'yes' || (!form[r.user_id]?.deployed && !!r.deployed_at)}
            onCheckedChange={(v) => setField(r.user_id, 'deployed', v ? 'yes' : 'no')}
          />
          <span className="text-sm">Worker deployed</span>
        </div>
        <Button
          size="sm"
          disabled={busy}
          onClick={() =>
            void run(
              r.user_id,
              () =>
                updateDeploymentChecklist({
                  userId: r.user_id,
                  offer: field(r.user_id, 'offer'),
                  contract: field(r.user_id, 'contract'),
                  emigration: field(r.user_id, 'emigration'),
                  visa: field(r.user_id, 'visa'),
                  insurance: field(r.user_id, 'insurance'),
                  ticket: field(r.user_id, 'ticket'),
                  extra: Object.fromEntries(
                    getDeploymentChecklist()
                      .filter((item) => !isBuiltinDeploymentKey(item.key))
                      .map((item) => [item.key, field(r.user_id, item.key) || deploymentItemStatus(r, item.key)]),
                  ),
                  deployed:
                    form[r.user_id]?.deployed === undefined
                      ? undefined
                      : form[r.user_id]?.deployed === 'yes',
                  notes: field(r.user_id, 'notes'),
                }),
              'Deployment checklist updated',
            )
          }
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
          Save checklist
        </Button>
      </div>
    );
  };

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin Panel"
      portalName="Admin Panel"
      profileMenuItems={adminProfileMenu}
    >
      <h1 className="text-2xl md:text-3xl font-bold mb-2">Worker queue</h1>
      <p className="text-sm text-muted-foreground mb-4">
        GCC journey in stage order: KYC → interview → payment → trade test → medical → bond → PDOT → deployment.
      </p>
      <AdminJobSwitchPanel />

      {tab === 'interview' && (
        <p className="text-sm text-muted-foreground mb-4">
          Admins can be assigned as interviewer.{' '}
          <Link to="/admin/interviews" className="text-primary underline">
            Open the interview queue
          </Link>{' '}
          to join the meeting and record the decision.
        </p>
      )}
      {tab === 'trade_test' && (
        <p className="text-sm text-muted-foreground mb-4">
          Admins can run the trade test while SSVN partners are Coming Soon.{' '}
          <Link to="/admin/trade-tests" className="text-primary underline">
            Conduct trade tests
          </Link>
          {' '}after allocating a centre.
        </p>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as OpsTab)} className="mb-4">
        <TabsList className="flex-wrap h-auto">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {tab === 'bond' && (
        <Card className="p-4 mb-4 space-y-3">
          <h2 className="font-semibold">Bond template</h2>
          <div className="grid sm:grid-cols-2 gap-2">
            <Input
              placeholder="Version (e.g. v1.2)"
              value={tplForm.version}
              onChange={(e) => setTplForm((f) => ({ ...f, version: e.target.value }))}
            />
            <Input
              placeholder="Title"
              value={tplForm.title}
              onChange={(e) => setTplForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <Input
            placeholder="Courier address for the signed original"
            value={tplForm.address}
            onChange={(e) => setTplForm((f) => ({ ...f, address: e.target.value }))}
          />
          <Textarea
            rows={2}
            placeholder="Instructions shown to the worker"
            value={tplForm.instructions}
            onChange={(e) => setTplForm((f) => ({ ...f, instructions: e.target.value }))}
          />
          <div className="grid sm:grid-cols-2 gap-2">
            <Input
              type="number"
              placeholder="Worker cheque amount"
              value={tplForm.workerChequeAmount}
              onChange={(e) => setTplForm((f) => ({ ...f, workerChequeAmount: e.target.value }))}
            />
            <Input
              type="number"
              placeholder="Guarantor cheque amount"
              value={tplForm.guarantorChequeAmount}
              onChange={(e) => setTplForm((f) => ({ ...f, guarantorChequeAmount: e.target.value }))}
            />
          </div>
          <Input
            type="file"
            accept="application/pdf"
            onChange={(e) => setTplFile(e.target.files?.[0] || null)}
          />
          <Button
            size="sm"
            disabled={actingId === 'tpl'}
            onClick={async () => {
              if (!tplFile || !tplForm.version || !tplForm.title || !tplForm.address) {
                toast.error('Version, title, courier address and PDF are required');
                return;
              }
              setActingId('tpl');
              try {
                await createBondTemplate({
                  version: tplForm.version,
                  title: tplForm.title,
                  courierAddress: tplForm.address,
                  instructions: tplForm.instructions,
                  file: tplFile,
                  workerChequeAmount: tplForm.workerChequeAmount ? Number(tplForm.workerChequeAmount) : null,
                  guarantorChequeAmount: tplForm.guarantorChequeAmount ? Number(tplForm.guarantorChequeAmount) : null,
                });
                toast.success('Bond template uploaded and set active');
                setTplForm({
                  version: '',
                  title: '',
                  address: '',
                  instructions: '',
                  workerChequeAmount: '',
                  guarantorChequeAmount: '',
                });
                setTplFile(null);
                setTemplates(await listBondTemplates());
              } catch (e) {
                toast.error(e instanceof Error ? e.message : 'Upload failed');
              } finally {
                setActingId(null);
              }
            }}
          >
            {actingId === 'tpl' && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Upload &amp; set active
          </Button>

          <div className="space-y-2 pt-2 border-t border-border">
            {templates.length === 0 ? (
              <p className="text-xs text-muted-foreground">No templates uploaded yet.</p>
            ) : (
              templates.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2">
                    {t.active && <Badge>Active</Badge>}
                    {t.version} — {t.title}
                    <a
                      href={t.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary inline-flex items-center gap-1"
                    >
                      PDF <ExternalLink className="h-3 w-3" />
                    </a>
                  </span>
                  {!t.active && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await setActiveBondTemplate(t.id);
                          setTemplates(await listBondTemplates());
                          toast.success('Template activated');
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : 'Failed');
                        }
                      }}
                    >
                      Make active
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {loading ? (
        <div className="py-16 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
      ) : rows.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">
          No workers in this step right now.
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card key={r.id} className="p-4 grid gap-4 md:grid-cols-[240px_1fr]">
              <div className="space-y-1">
                <p className="font-semibold">{r.full_name || 'Unnamed worker'}</p>
                <p className="text-xs text-muted-foreground">{r.phone || r.email || '—'}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Badge variant="outline">{r.stage}</Badge>
                  {r.primary_skill && <Badge variant="secondary">{r.primary_skill}</Badge>}
                  {r.state && <Badge variant="outline">{r.state}</Badge>}
                </div>
              </div>
              <div>{renderActions(r)}</div>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog
        open={!!pendingInterview}
        onOpenChange={(open) => {
          if (!open) setPendingInterview(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingInterview?.rewind
                ? 'Send this worker back to interview?'
                : 'Schedule interview?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingInterview?.rewind ? (
                <>
                  {pendingInterview.name} already completed the interview
                  {pendingInterview.stage
                    ? ` and is currently on ${
                        VERIFICATION_STAGE_LABELS[pendingInterview.stage as VerificationStage] ||
                        pendingInterview.stage
                      }`
                    : ''}
                  . Scheduling a new one will send them back to the video interview step. Later
                  payment / trade test records are kept only if you confirm this rewind.
                </>
              ) : (
                <>
                  Schedule a video interview for {pendingInterview?.name}? Cancel if you clicked
                  this by mistake — nothing is saved until you confirm.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={pendingInterview?.rewind ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}
              onClick={confirmPendingInterview}
            >
              {pendingInterview?.rewind ? 'Yes, rewind to interview' : 'Schedule interview'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
