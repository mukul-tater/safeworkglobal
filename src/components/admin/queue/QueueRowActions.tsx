import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { deploymentItemStatus, getDeploymentChecklist, isBuiltinDeploymentKey } from '@/lib/journeyRules';
import { workerHasProgressPastInterview } from '@/modules/worker-verification/constants';
import {
  approveMedical,
  approveTradeTest,
  listMedicalReports,
  markPdotCompleted,
  medicalTestDocumentsComplete,
  recordInterviewScore,
  reviewWorkerKyc,
  scheduleWorkerAssessment,
  setPdotPlan,
  updateDeploymentChecklist,
} from '@/modules/worker-verification/services/verificationService';
import AdminBondSecurityReview from '@/pages/admin/AdminBondSecurityReview';
import AdminBankTransferReview from '@/pages/admin/AdminBankTransferReview';
import JobOfferLetterUpload from '@/components/offers/JobOfferLetterUpload';
import AdminSkillProofs from './AdminSkillProofs';
import { fmt, formatAadhaar, formatDateOnly, isPdfUrl } from './format';
import type { Interviewer, OpsTab, PendingInterview, QueueRow } from './types';

type Props = {
  tab: OpsTab;
  r: QueueRow;
  busy: boolean;
  /** Per-row draft values, keyed by field name. */
  rowForm: Record<string, string> | undefined;
  setField: (id: string, key: string, value: string) => void;
  run: (id: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;
  onChanged: () => Promise<unknown>;
  interviewers: Interviewer[];
  userId: string | undefined;
  onScheduleInterview: (pending: PendingInterview) => void;
};

/** The per-tab review actions of one work-queue row. Behaviour is unchanged from the original page. */
export default function QueueRowActions({
  tab,
  r,
  busy,
  rowForm,
  setField,
  run,
  onChanged,
  interviewers,
  userId,
  onScheduleInterview,
}: Props) {
  const field = (key: string) => rowForm?.[key] ?? '';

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
          placeholder="Reason (required to reject)"
          aria-label="Rejection reason"
          value={field('reason')}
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
            disabled={busy || !field('reason').trim()}
            title={field('reason').trim() ? undefined : 'Enter a reason first'}
            onClick={() => {
              const reason = field('reason').trim();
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
                  value={field('when')}
                  onChange={(e) => setField(r.user_id, 'when', e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Meeting link</Label>
                <Input
                  placeholder="https://meet.google.com/…"
                  value={field('link')}
                  onChange={(e) => setField(r.user_id, 'link', e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Interviewer</Label>
              <Select
                value={field('interviewer') || userId || ''}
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
                const when = field('when');
                const link = field('link');
                const who = field('interviewer') || userId;
                if (!when || !link || !who) {
                  toast.error('Date, meeting link and interviewer are all required');
                  return;
                }
                onScheduleInterview({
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
                value={field('score') || '75'}
                onChange={(e) => setField(r.user_id, 'score', e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Notes</Label>
              <Input
                value={field('scoreNotes')}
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
                      Number(field('score') || 75),
                      field('scoreNotes'),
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
        onChanged={() => void onChanged()}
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
          await onChanged();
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
              value={field('when')}
              onChange={(e) => setField(r.user_id, 'when', e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Place / centre</Label>
            <Input
              value={field('place')}
              onChange={(e) => setField(r.user_id, 'place', e.target.value)}
            />
          </div>
        </div>
        <Textarea
          rows={2}
          placeholder="Instructions for the worker (documents, reporting time…)"
          value={field('instr')}
          onChange={(e) => setField(r.user_id, 'instr', e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              const when = field('when');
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
                    place: field('place'),
                    instructions: field('instr'),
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
          await onChanged();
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
            value={field('provider')}
            onChange={(e) => setField(r.user_id, 'provider', e.target.value)}
          />
          <Input
            placeholder="Batch"
            value={field('batch')}
            onChange={(e) => setField(r.user_id, 'batch', e.target.value)}
          />
          <Input
            placeholder="Training link"
            value={field('url')}
            onChange={(e) => setField(r.user_id, 'url', e.target.value)}
          />
          <Input
            type="datetime-local"
            value={field('when')}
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
                    provider: field('provider'),
                    batch: field('batch'),
                    trainingUrl: field('url'),
                    scheduledAt: field('when')
                      ? new Date(field('when')).toISOString()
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
                () => markPdotCompleted(r.user_id, field('proof') || undefined),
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
          value={field('proof')}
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
              value={field(s.key) || s.current || 'pending'}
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
        value={field('notes') || r.deployment_notes || ''}
        onChange={(e) => setField(r.user_id, 'notes', e.target.value)}
      />
      <div className="flex items-center gap-2">
        <Switch
          checked={field('deployed') === 'yes' || (!rowForm?.deployed && !!r.deployed_at)}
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
                offer: field('offer'),
                contract: field('contract'),
                emigration: field('emigration'),
                visa: field('visa'),
                insurance: field('insurance'),
                ticket: field('ticket'),
                extra: Object.fromEntries(
                  getDeploymentChecklist()
                    .filter((item) => !isBuiltinDeploymentKey(item.key))
                    .map((item) => [item.key, field(item.key) || deploymentItemStatus(r, item.key)]),
                ),
                deployed:
                  rowForm?.deployed === undefined
                    ? undefined
                    : rowForm?.deployed === 'yes',
                notes: field('notes'),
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
}
