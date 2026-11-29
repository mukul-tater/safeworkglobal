import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import WorkerPortalLayout from '@/components/layout/WorkerPortalLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
  Loader2, ArrowRight, CheckCircle2, Upload, Video, ImagePlus,
  Calendar, ShieldCheck,
  GraduationCap, Plane, Lock, AlertTriangle, UserRound, ClipboardList,
  Search, Info,
} from 'lucide-react';
import IndiaLocationFields from '@/components/IndiaLocationFields';
import SearchSelect from '@/components/SearchSelect';
import { findIndiaDistrict } from '@/lib/indiaLocations';
import { WORKER_LANGUAGES } from '@/lib/constants';
import { displayableEmail, isValidContactEmail } from '@/lib/workerAuthEmail';
import { deploymentItemStatus, getDeploymentChecklist, useJourneyRules } from '@/lib/journeyRules';
import {
  educationOptionsForTenthPass,
  ecrFromTenthPass,
  gccJourneyNavSteps,
  VERIFICATION_STAGE_LABELS,
  WORKER_GENDER_OPTIONS,
  isJourneyResetEnabled,
  isWorkerGender,
  navStepForStage,
  normalizeVerificationStage,
  panAndPassportRequiredAfterSkillTest,
  skillRequiresTradeTest,
  youtubeEmbedUrl,
  type GccNavStepId,
  type VerificationStage,
  type WorkerGender,
} from '@/modules/worker-verification/constants';
import type { BondTemplate, SkillQuizItem, WorkerVerification } from '@/modules/worker-verification/types';
import { isMcqQuizItem } from '@/modules/worker-verification/types';
import {
  describeQuizResult,
  quizPassScoreForSkill,
} from '@/modules/worker-verification/quiz-data/quizResult';
import { resolveQuizSkillCode } from '@/modules/worker-verification/quiz-data/quizSkill';
import {
  completeMediaStep,
  completeIdentityKyc,
  ensureWorkerSkillRow,
  getOrCreateVerification,
  loadActiveBondTemplate,
  loadQuizItemsForWorker,
  loadQuizSkillSettings,
  saveEssentials,
  saveContactEmail,
  submitQuiz,
  waiveAssessmentInterviewPilot,
  getServiceChargeForJob,
} from '@/modules/worker-verification/services/verificationService';
import BondSecurityStage from '@/modules/worker-verification/components/bond-security/BondSecurityStage';
import PaymentStage from '@/modules/worker-verification/components/payment/PaymentStage';
import OfferLetterStage from '@/modules/worker-verification/components/journey/OfferLetterStage';
import { getWorkerActiveAssessment } from '@/modules/trade-test/services/assessmentService';
import WorkerTradeTestStage from '@/modules/trade-test/components/WorkerTradeTestStage';
import type { AssessmentRow } from '@/modules/trade-test/types';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import JourneyHero from '@/modules/worker-verification/components/journey/JourneyHero';
import StageActionShell from '@/modules/worker-verification/components/journey/StageActionShell';
import StageWaitingShell from '@/modules/worker-verification/components/journey/StageWaitingShell';
import StageResultShell from '@/modules/worker-verification/components/journey/StageResultShell';
import JourneySupportPanel from '@/modules/worker-verification/components/journey/JourneySupportPanel';
import CompletedStepReview, {
  KycRecordSummary,
  type AssessmentPaymentRecord,
  type KycDocument,
} from '@/modules/worker-verification/components/journey/CompletedStepReview';
import MedicalTestStage from '@/modules/worker-verification/components/journey/MedicalTestStage';
import { phaseForStage } from '@/modules/worker-verification/journey/phases';
import WorkerPreJourneyScreeningModal from '@/modules/worker-verification/components/journey/WorkerPreJourneyScreeningModal';
import WorkerEmailGate from '@/modules/worker-verification/components/journey/WorkerEmailGate';
import { CREATED_BY_PARTNER_LABEL, hasParkedPartnerSession } from '@/modules/partner/lib/partnerAssistedWorker';
import EmitraWorkerOnboardingNoticeDialog from '@/modules/emitra/components/EmitraWorkerOnboardingNoticeDialog';
import { hasAckedEmitraOnboardingNotice } from '@/modules/emitra/lib/emitraWorkerOnboarding';
import WorkerDeclarationsSummary from '@/modules/worker-verification/components/journey/WorkerDeclarationsSummary';
import JourneyJobPicker from '@/modules/worker-verification/components/journey/JourneyJobPicker';
import { appliedJobSkillLabel, appliedJobWorkPhrase } from '@/lib/inferWorkerSkillFromJob';
import SkillMediaGallery, { type SkillMediaGalleryItem } from '@/components/worker/SkillMediaGallery';
import {
  loadWorkerSkillMediaItems,
  type WorkerSkillMediaFile,
} from '@/lib/workerSkillMedia';
import { canChangeJourneyJob, getJobSwitchPolicy } from '@/modules/worker-verification/services/jobJourneyService';
import { getWorkerDeclarations } from '@/modules/worker-verification/services/declarationService';
import type { WorkerPreJourneyDeclaration } from '@/modules/worker-verification/types/declarations.types';
import PassportRequirementInfo, { PanUploadLaterInfo } from '@/components/worker/PassportRequirementInfo';
import { todayDateInputValue } from '@/lib/validations/common';
import {
  isValidPassportNumber,
  normalizePassportNumber,
  parseOptionalPassportKyc,
  passportExpiryIssue,
  passportMinValidityHintEn,
  toDateInputValueFromIso,
} from '@/lib/validations/passport';
import { validatePAN } from '@/lib/security';
import { formatHeight, parseJobEligibilityRequirements, type JobEligibilityRequirements } from '@/lib/jobEligibilityRequirements';

const KYC_DOC_TYPES = [
  'pan',
  'aadhaar',
  'aadhaar_front',
  'aadhaar_back',
  'passport',
  'passport_front',
  'passport_last',
  'tenth_marksheet',
  'certificate',
  'id_proof',
  'selfie',
  'resume',
];

const INTERVIEW_MOBILE_CALL_NOTE =
  'You will receive a call from us on your registered mobile number for the interview.';

function hasKycDoc(docs: KycDocument[], types: string[]): boolean {
  return docs.some((d) => types.includes(d.document_type));
}

function kycTypeFallbacks(docType: string): string[] {
  if (docType === 'pan') return ['pan', 'id_proof'];
  if (docType === 'aadhaar_front') return ['aadhaar_front', 'aadhaar', 'id_proof'];
  if (docType === 'aadhaar_back') return ['aadhaar_back', 'aadhaar', 'id_proof'];
  if (docType === 'passport_front') return ['passport_front', 'passport', 'id_proof'];
  if (docType === 'passport_last') return ['passport_last', 'passport', 'id_proof'];
  if (docType === 'tenth_marksheet') return ['tenth_marksheet', 'certificate'];
  if (docType === 'selfie') return ['selfie'];
  if (docType === 'resume') return ['resume', 'certificate', 'other'];
  if (docType === 'aadhaar' || docType === 'passport') return [docType, 'id_proof'];
  return [docType];
}

const SAFE_UPLOAD_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'pdf', 'doc', 'docx']);

/** Camera / WhatsApp / signed-URL picks often put a full URL in File.name. */
function displayFileName(name: string, max = 42): string {
  let base = name.trim();
  try {
    if (/^https?:\/\//i.test(base) || base.includes('?') || base.includes('/')) {
      const segment = base.split(/[?#]/)[0].split('/').filter(Boolean).pop() || base;
      base = decodeURIComponent(segment);
    }
  } catch {
    /* keep original */
  }
  base = base.replace(/[^\w.\- ()[\]]+/g, '_').replace(/_+/g, '_') || 'photo.jpg';
  if (base.length <= max) return base;
  const ext = base.match(/\.[a-z0-9]{1,5}$/i)?.[0] || '';
  return `${base.slice(0, Math.max(12, max - ext.length - 1))}…${ext}`;
}

function safeUploadExt(file: File, fallback = 'jpg'): string {
  const fromName = displayFileName(file.name, 80).split('.').pop()?.toLowerCase() || '';
  if (SAFE_UPLOAD_EXTS.has(fromName)) return fromName === 'jpeg' ? 'jpg' : fromName;
  const mime = file.type.split('/')[1]?.toLowerCase() || '';
  if (mime === 'jpeg') return 'jpg';
  if (SAFE_UPLOAD_EXTS.has(mime)) return mime;
  if (file.type === 'application/pdf') return 'pdf';
  if (file.type === 'application/msword') return 'doc';
  if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  return fallback;
}

function KycPhotoField({
  label,
  required,
  file,
  disabled,
  accept = 'image/*,.pdf',
  onChange,
}: {
  label: string;
  required?: boolean;
  file: File | null;
  disabled?: boolean;
  accept?: string;
  onChange: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = file ? displayFileName(file.name, 28) : null;
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="block leading-snug">
        {label}
        {required ? ' *' : ''}
      </Label>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
      <Button
        type="button"
        variant="outline"
        title={file?.name}
        className="h-10 w-full min-w-0 max-w-full justify-start overflow-hidden px-3 font-normal"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left font-normal">{shown || 'Choose file'}</span>
      </Button>
      {file && (
        <p className="flex min-w-0 items-center gap-1 text-xs text-success">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 truncate">{shown}</span>
        </p>
      )}
    </div>
  );
}

const STORAGE_BUCKET = 'worker-videos';
const DOCS_BUCKET = 'worker-documents';

async function uploadJourneyDoc(userId: string, file: File, folder: string): Promise<string> {
  const ext = safeUploadExt(file, 'pdf');
  const path = `${userId}/${folder}/${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from(DOCS_BUCKET)
    .upload(path, file, { upsert: false });
  if (upErr) throw new Error(upErr.message);
  const { data: signed, error: urlErr } = await supabase.storage
    .from(DOCS_BUCKET)
    .createSignedUrl(path, 31536000);
  if (urlErr || !signed?.signedUrl) {
    throw new Error(urlErr?.message || 'Could not create file URL');
  }
  return signed.signedUrl;
}

const PHOTO_TARGET_MIN = 8;
const PHOTO_TARGET_MAX = 10;
const VIDEO_TARGET_MIN = 4;
const VIDEO_TARGET_MAX = 5;

/** Face + the actual trade must both be clear. Phrase follows the applied job. */
function SkillProofClarityLine({ phrase }: { phrase: string }) {
  const work = phrase === 'your work' ? null : phrase;
  return (
    <>
      <span className="mt-2 block">
        Upload a clear photo and video of yourself doing{' '}
        {work ? <span className="font-medium text-foreground">{work}</span> : 'your work'}, with
        your face clearly visible and the work you are doing clearly visible.
      </span>
      <span className="mt-2 block text-foreground" lang="hi">
        अपना {work ? <span className="font-medium">{work}</span> : 'काम'} करते हुए clear photo और
        video upload करें, जिसमें आपका चेहरा साफ दिखे और आप जो काम कर रहे हैं वो भी साफ दिखे।
      </span>
    </>
  );
}

function SkillProofNoProofNotice({
  jobTitle,
  country,
  workerName,
}: {
  jobTitle: string;
  country: string;
  workerName?: string | null;
}) {
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-left space-y-2.5">
      <div className="flex items-start gap-2.5">
        <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-1.5 text-sm">
          <p className="font-semibold text-foreground">
            Don’t have work proof photos or videos? / काम का प्रूफ नहीं है?
          </p>
          <p className="text-muted-foreground leading-relaxed">
            If you do not have proof of your work, upload <strong>your selfie</strong> in the photos section and <strong>a video saying your name and that you are applying for {jobTitle} in {country}</strong> in the videos section.
          </p>
          <p className="text-foreground text-xs sm:text-sm leading-relaxed" lang="hi">
            अगर आपके पास काम का प्रूफ नहीं है, तो फोटो में अपनी <strong>सेल्फी</strong> और वीडियो में एक वीडियो अपलोड करें जिसमें <strong>अपना नाम बोलें और कहें कि आप {country} में {jobTitle} के लिए अप्लाई कर रहे हैं</strong>।
          </p>
          <div className="mt-2 rounded-lg border border-border/60 bg-background/90 p-2.5 text-xs text-muted-foreground space-y-1">
            <span className="font-medium text-foreground">What to say in your video / वीडियो में क्या बोलें:</span>
            <p className="italic text-foreground">
              “My name is {workerName || '[Your Name]'} and I am applying for {jobTitle} in {country}.”
            </p>
            <p className="italic text-foreground" lang="hi">
              “मेरा नाम {workerName || '[आपका नाम]'} है और मैं {country} में {jobTitle} के लिए अप्लाई कर रहा हूँ।”
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SkillProofGallery({
  items,
  kind,
  onDelete,
  deleteDisabled,
}: {
  items: WorkerSkillMediaFile[];
  kind: 'photo' | 'video';
  onDelete?: (item: SkillMediaGalleryItem) => void;
  deleteDisabled?: boolean;
}) {
  const visible = items.filter((m) => m.media_type === kind && m.url);
  if (!visible.length) return null;
  return (
    <div className="mt-3 text-left">
      <SkillMediaGallery
        items={visible}
        label={kind === 'photo' ? 'Work photos' : 'Work videos'}
        onDelete={onDelete}
        deleteDisabled={deleteDisabled}
        thumbnailPhotoClassName="h-20 w-20"
        thumbnailVideoClassName="h-20 w-28"
      />
    </div>
  );
}

/** Short, phase-oriented line shown under the hero heading. */
const HERO_SUBHEADINGS: Record<string, string> = {
  profile: 'Build a strong profile so employers pick you first.',
  verify: 'Verify your identity and skills to unlock the next steps.',
  assess: 'Complete your assessments to become GCC-ready.',
  deploy: 'Final steps before your overseas deployment.',
};

function notifyVerificationUpdated() {
  window.dispatchEvent(new Event('swg-verification-updated'));
}

function gccReadyDate(iso: string | null): string {
  if (!iso) return 'Today';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? 'Today'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN');
}

function formatAppointmentDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = iso.length <= 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function JourneyShell({
  embedded,
  children,
}: {
  embedded: boolean;
  children: ReactNode;
}) {
  if (embedded) return <>{children}</>;
  return (
    <WorkerPortalLayout>
      {children}
    </WorkerPortalLayout>
  );
}

/**
 * Full worker verification wizard:
 * essentials → quiz → media → interview → payment → tests → bond → GCC ready
 */
export default function WorkerVerificationPage({
  actingForWorkerId,
  embedded = false,
}: {
  /** Partner kiosk: fill this worker's journey while remaining signed in as partner. */
  actingForWorkerId?: string;
  /** Render without WorkerPortalLayout (partner chrome wraps the page). */
  embedded?: boolean;
}) {
  const { user, profile, refreshProfile } = useAuth();
  const subjectId = actingForWorkerId || user?.id || '';
  const partnerKiosk = Boolean(actingForWorkerId);
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [row, setRow] = useState<WorkerVerification | null>(null);
  const [assessmentFee, setAssessmentFee] = useState(0);
  const [journeyJobTitle, setJourneyJobTitle] = useState<string | null>(null);
  const [journeyJobDescription, setJourneyJobDescription] = useState<string | null>(null);
  const [journeyJobCountry, setJourneyJobCountry] = useState<string | null>(null);
  const [journeyQuizSkill, setJourneyQuizSkill] = useState<string | null>(null);
  const [journeyQuizPass, setJourneyQuizPass] = useState<number | null>(null);
  const [cmsQuizPass, setCmsQuizPass] = useState<number | null>(null);
  const [quizDisclaimer, setQuizDisclaimer] = useState<{ en: string | null; hi: string | null } | null>(null);
  const [jobChangeEnabled, setJobChangeEnabled] = useState(false);
  const [journeyWorkPhrase, setJourneyWorkPhrase] = useState<string | null>(null);
  const [journeyRequirements, setJourneyRequirements] = useState<JobEligibilityRequirements>({});
  const [eligibilityHeight, setEligibilityHeight] = useState('');
  const [licenseIssueDate, setLicenseIssueDate] = useState('');
  const [licensePhoto, setLicensePhoto] = useState<File | null>(null);
  const [eligibilitySaving, setEligibilitySaving] = useState(false);
  const [eligibilityComplete, setEligibilityComplete] = useState(false);
  const journeyRules = useJourneyRules();

  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [gender, setGender] = useState<WorkerGender | ''>('');
  const [education, setEducation] = useState('');
  const [tenthPass, setTenthPass] = useState<boolean | null>(null);
  const [ecrCategory, setEcrCategory] = useState<string | null>(null);
  const [essentialsPrivacyAccepted, setEssentialsPrivacyAccepted] = useState(false);

  const [quizItems, setQuizItems] = useState<SkillQuizItem[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, boolean | string | undefined>>({});
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizFailScore, setQuizFailScore] = useState<number | null>(null);
  const [quizNeedsRetake, setQuizNeedsRetake] = useState(false);

  const [photoCount, setPhotoCount] = useState(0);
  const [videoCount, setVideoCount] = useState(0);
  const [skillMedia, setSkillMedia] = useState<WorkerSkillMediaFile[]>([]);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'photo' | 'video' | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);

  const showDevReset = isJourneyResetEnabled();

  const [panNumber, setPanNumber] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [aadhaarOnFile, setAadhaarOnFile] = useState('');
  const [bondTemplate, setBondTemplate] = useState<BondTemplate | null>(null);
  const [passportNumber, setPassportNumber] = useState('');
  const [passportExpiry, setPassportExpiry] = useState('');
  const [panFile, setPanFile] = useState<File | null>(null);
  const [aadhaarFrontFile, setAadhaarFrontFile] = useState<File | null>(null);
  const [aadhaarBackFile, setAadhaarBackFile] = useState<File | null>(null);
  const [passportFrontFile, setPassportFrontFile] = useState<File | null>(null);
  const [passportLastFile, setPassportLastFile] = useState<File | null>(null);
  const [tenthMarksheetFile, setTenthMarksheetFile] = useState<File | null>(null);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [uploadingResumeWait, setUploadingResumeWait] = useState(false);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [languages, setLanguages] = useState<string[]>(['Hindi']);
  const [savedLanguages, setSavedLanguages] = useState<string[]>([]);
  const [kycConsent, setKycConsent] = useState(false);
  const [strictIdentityDocs, setStrictIdentityDocs] = useState(false);
  const [forceIdentity, setForceIdentity] = useState(false);
  const [kycDone, setKycDone] = useState(false);
  const [kycStatusValue, setKycStatusValue] = useState('not_started');
  const [kycDocs, setKycDocs] = useState<KycDocument[]>([]);
  const [paymentRecord, setPaymentRecord] = useState<AssessmentPaymentRecord | null>(null);
  const [kycUploading, setKycUploading] = useState(false);
  const [tradeAssessment, setTradeAssessment] = useState<AssessmentRow | null>(null);
  const [declaration, setDeclaration] = useState<WorkerPreJourneyDeclaration | null>(null);
  const [showDeclarationModal, setShowDeclarationModal] = useState(false);
  const [changingJob, setChangingJob] = useState(false);
  const [createdByPartner, setCreatedByPartner] = useState(false);
  const [createdByEmitra, setCreatedByEmitra] = useState(false);
  const [emitraNoticeOpen, setEmitraNoticeOpen] = useState(false);
  const [subjectProfile, setSubjectProfile] = useState<{
    full_name: string | null;
    phone: string | null;
    email: string | null;
    avatar_url: string | null;
  } | null>(null);
  const loadGen = useRef(0);
  const completedDeclRef = useRef<WorkerPreJourneyDeclaration | null>(null);
  const initialLoadDone = useRef(false);

  const applySkillMedia = useCallback((items: WorkerSkillMediaFile[]) => {
    setSkillMedia((prev) => {
      const prevByPath = new Map(prev.map((m) => [m.file_path, m]));
      const next = items.map((item) => {
        if (item.url) return item;
        const old = prevByPath.get(item.file_path);
        return old?.url ? { ...item, id: item.id || old.id, url: old.url } : item;
      });
      const nextPaths = new Set(next.map((m) => m.file_path));
      const pending = prev.filter(
        (m) => m.url.startsWith('blob:') && !nextPaths.has(m.file_path),
      );
      const merged = [...next, ...pending];
      for (const old of prev) {
        if (old.url.startsWith('blob:') && !merged.some((n) => n.url === old.url)) {
          URL.revokeObjectURL(old.url);
        }
      }
      return merged;
    });
    setPhotoCount(items.filter((m) => m.media_type === 'photo').length);
    setVideoCount(items.filter((m) => m.media_type === 'video').length);
  }, []);

  const hydrateSkillMedia = useCallback(
    async (workerId: string, skillName?: string | null, journeyJobId?: string | null) => {
      if (skillName) {
        try {
          const id = await ensureWorkerSkillRow(workerId, skillName);
          if (id) setSkillId(id);
        } catch {
          /* still load whatever media already exists */
        }
      }
      const items = await loadWorkerSkillMediaItems(workerId, journeyJobId);
      applySkillMedia(items);
    },
    [applySkillMedia],
  );

  const load = useCallback(async () => {
    if (!subjectId) return;
    const gen = ++loadGen.current;
    if (!initialLoadDone.current) setLoading(true);
    setLoadError(null);
    try {
      const vRaw = await getOrCreateVerification(subjectId);
      const v: WorkerVerification = {
        ...vRaw,
        stage: normalizeVerificationStage(vRaw.stage, vRaw.trade_test_required),
      };
      if (gen !== loadGen.current) return;
      setRow(v);
      let passOverride: number | null = null;
      let passSkill = v.primary_skill;
      if (v.journey_job_id) {
        const { data: jobPass, error: passError } = await supabase
          .from('jobs')
          .select('title, description, country, quiz_skill_code, quiz_pass_score, journey_requirements')
          .eq('id', v.journey_job_id)
          .maybeSingle();
        if (!passError && jobPass) {
          setJourneyRequirements(parseJobEligibilityRequirements(jobPass.journey_requirements));
          passOverride = jobPass.quiz_pass_score ?? null;
          passSkill = resolveQuizSkillCode({
            primarySkill: v.primary_skill,
            jobTitle: jobPass.title,
            jobDescription: jobPass.description,
            country: jobPass.country,
            quizSkillCode: jobPass.quiz_skill_code,
          });
        }
      } else {
        setJourneyRequirements({});
      }
      const savedEligibility = (vRaw as any).screening_declarations?.job_eligibility_by_job?.[v.journey_job_id || ''];
      if (savedEligibility) {
        setEligibilityComplete(true);
        setEligibilityHeight(savedEligibility.height_inches == null ? '' : String(savedEligibility.height_inches));
        setLicenseIssueDate(savedEligibility.driving_license_issue_date || '');
      } else {
        setEligibilityComplete(false);
        setEligibilityHeight('');
        setLicenseIssueDate('');
        setLicensePhoto(null);
      }
      const quizSettings = await loadQuizSkillSettings(passSkill, v.state);
      if (gen !== loadGen.current) return;
      setCmsQuizPass(quizSettings.passScore);
      setQuizDisclaimer({ en: quizSettings.disclaimerEn, hi: quizSettings.disclaimerHi });
      if (
        v.quiz_score != null &&
        !v.quiz_completed_at &&
        Number(v.quiz_score) < quizPassScoreForSkill(passSkill, passOverride, quizSettings.passScore)
      ) {
        setQuizFailScore(Number(v.quiz_score));
        setQuizNeedsRetake(true);
      } else if (v.quiz_completed_at) {
        setQuizFailScore(null);
        setQuizNeedsRetake(false);
      }
      const { data: subj } = await supabase
        .from('profiles')
        .select('full_name, phone, email, avatar_url')
        .eq('id', subjectId)
        .maybeSingle();
      if (gen !== loadGen.current) return;
      if (subj) {
        setSubjectProfile({
          full_name: subj.full_name,
          phone: subj.phone,
          email: subj.email,
          avatar_url: subj.avatar_url,
        });
      }
      const decl = await getWorkerDeclarations(subjectId);
      if (gen !== loadGen.current) return;
      const completed =
        decl?.completed_at ? decl : completedDeclRef.current?.completed_at ? completedDeclRef.current : null;
      if (completed?.completed_at) {
        completedDeclRef.current = completed;
        setDeclaration(completed);
        setShowDeclarationModal(false);
      } else {
        setDeclaration(null);
        setShowDeclarationModal(true);
      }
      // Never prefill synthetic mobile-auth emails — worker types a real contact email
      setEmail(displayableEmail(v.email) || displayableEmail(subj?.email) || displayableEmail(profile?.email) || '');
      setCity(v.city || '');
      setState(v.state || '');
      setDistrict(v.district || (await findIndiaDistrict(v.state || '', v.city || '')));
      setGender(isWorkerGender(v.gender) ? v.gender : '');
      setEducation(v.education_level || '');
      try {
        const assessment = await getWorkerActiveAssessment(subjectId);
        setTradeAssessment(assessment);
      } catch {
        setTradeAssessment(null);
      }

      const { data: wp, error: wpErr } = await supabase
        .from('worker_profiles')
        .select('kyc_status, pan_number, aadhaar_number, aadhaar_last4, passport_number, passport_expiry, has_passport, ecr_status, ecr_category, source_type, source_partner_id, languages')
        .eq('user_id', subjectId)
        .maybeSingle();
      if (wpErr) {
        console.warn('Could not load worker KYC profile:', wpErr.message);
      }
      const sourceType = String(wp?.source_type || '');
      const emitraSourced = sourceType === 'emitra' || !!wp?.source_partner_id;
      setCreatedByPartner(
        sourceType === 'partner' || emitraSourced,
      );
      setCreatedByEmitra(emitraSourced);
      if (!partnerKiosk && emitraSourced && hasParkedPartnerSession() && !hasAckedEmitraOnboardingNotice()) {
        setEmitraNoticeOpen(true);
      }
      const savedLanguages = Array.isArray((wp as any)?.languages)
        ? ((wp as any).languages as string[]).filter(Boolean)
        : [];
      setSavedLanguages(savedLanguages);
      setLanguages(savedLanguages.length ? savedLanguages : ['Hindi']);
      const profileKyc = String((wp as any)?.kyc_status || 'not_started');
      const kycRejected = profileKyc === 'rejected' || String(v.kyc_status || '') === 'rejected';
      const kycStatus = kycRejected ? 'rejected' : profileKyc;
      const savedPan = String((wp as any)?.pan_number || '');
      const savedPassport = String((wp as any)?.passport_number || '');
      const savedExpiry = toDateInputValueFromIso((wp as any)?.passport_expiry);
      setPassportNumber(savedPassport);
      setPassportExpiry(savedExpiry);
      const panOk = validatePAN(savedPan);
      const passportOk = isValidPassportNumber(savedPassport) && !passportExpiryIssue(savedExpiry);
      const kycSubmitted = !kycRejected && (kycStatus === 'verified' || kycStatus === 'submitted');
      const kycOk = kycSubmitted;
      const normalizedStage = normalizeVerificationStage(v.stage, v.trade_test_required);
      const strictDocs = panAndPassportRequiredAfterSkillTest(normalizedStage);
      setKycDone(kycOk);
      setKycStatusValue(kycStatus);
      setStrictIdentityDocs(strictDocs);

      const savedCategory = String((wp as any)?.ecr_category || '');
      const savedStatus = String((wp as any)?.ecr_status || '');
      if (savedCategory === 'ECNR' || savedStatus === 'not_required') {
        setTenthPass(true);
        setEcrCategory('ECNR');
      } else if (savedCategory === 'ECR' || savedStatus === 'required') {
        setTenthPass(false);
        setEcrCategory('ECR');
      } else if (v.education_level === 'Below 10th') {
        setTenthPass(false);
        setEcrCategory(null);
      } else if (v.education_level) {
        setTenthPass(true);
        setEcrCategory(null);
      } else {
        setTenthPass(null);
        setEcrCategory(null);
      }

      if (kycOk || kycStatus === 'rejected' || kycStatus === 'submitted') {
        const { data: docs } = await supabase
          .from('worker_documents')
          .select('document_name, document_type, file_url, verification_status, uploaded_at')
          .eq('worker_id', subjectId)
          .in('document_type', KYC_DOC_TYPES)
          .order('uploaded_at', { ascending: false });
        // A rejected re-upload keeps the old row, so show only the newest per document.
        const latest = new Map<string, KycDocument>();
        for (const doc of (docs || []) as KycDocument[]) {
          if (!latest.has(doc.document_name)) latest.set(doc.document_name, doc);
        }
        setKycDocs([...latest.values()]);
      } else {
        setKycDocs([]);
      }
      if ((wp as any)?.pan_number) setPanNumber(String((wp as any).pan_number));
      if ((wp as any)?.aadhaar_number) setAadhaarNumber(String((wp as any).aadhaar_number).replace(/\D/g, '').slice(0, 12));
      if ((wp as any)?.aadhaar_last4) setAadhaarOnFile(String((wp as any).aadhaar_last4));
      if (v.payment_status === 'paid' || v.paid_at) {
        const { data: pay } = await supabase
          .from('worker_assessment_payments')
          .select('id, amount, currency, provider, provider_ref, status, paid_at, transfer_method, payment_note')
          .eq('user_id', subjectId)
          .order('created_at', { ascending: false })
          .limit(1);
        setPaymentRecord(((pay || [])[0] as AssessmentPaymentRecord) || null);
      } else {
        setPaymentRecord(null);
      }

      if (v.stage === 'bond') {
        try {
          setBondTemplate(await loadActiveBondTemplate());
        } catch {
          setBondTemplate(null);
        }
      }

      // After skill proof: show Identity if Aadhaar KYC is not submitted.
      // After skill test (medical onward): also pull back if PAN or passport is still missing.
      const pastMedia =
        v.stage !== 'essentials' &&
        v.stage !== 'find_jobs' &&
        v.stage !== 'apply_job' &&
        v.stage !== 'quiz' &&
        v.stage !== 'media';
      const missingLaterDocs = strictDocs && (!panOk || !passportOk);
      setForceIdentity(
        kycRejected || (!kycOk && pastMedia && v.stage !== 'identity') || missingLaterDocs,
      );

      const shouldLoadQuiz =
        v.stage === 'quiz' ||
        (!v.quiz_completed_at &&
          v.stage !== 'find_jobs' &&
          v.stage !== 'apply_job' &&
          v.stage !== 'essentials');
      if (shouldLoadQuiz && (v.primary_skill || v.journey_job_id)) {
        const items = await loadQuizItemsForWorker(v);
        setQuizItems(items);
      }

      try {
        await hydrateSkillMedia(subjectId, v.primary_skill, v.journey_job_id);
      } catch {
        /* journey still loads; worker can re-upload if previews fail */
      }
    } catch (e) {
      if (gen !== loadGen.current) return;
      const msg = e instanceof Error ? e.message : 'Failed to load verification';
      setLoadError(msg);
      setRow(null);
      toast.error(msg);
    } finally {
      if (gen === loadGen.current) {
        initialLoadDone.current = true;
        setLoading(false);
      }
    }
  }, [subjectId, profile?.email, partnerKiosk, hydrateSkillMedia]);

  const displayProfile = subjectProfile || profile;

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    const jobId = row?.journey_job_id;
    if (!jobId) {
      setJourneyRequirements({});
      setEligibilityComplete(false);
      setAssessmentFee(0);
      setJourneyJobTitle(null);
      setJourneyJobDescription(null);
      setJourneyJobCountry(null);
      setJourneyQuizSkill(null);
      setJourneyQuizPass(null);
      setJourneyWorkPhrase(null);
      return;
    }
    void getServiceChargeForJob(jobId, subjectId)
      .then((fee) => {
        if (!cancelled) setAssessmentFee(fee);
      })
      .catch(() => {
        if (!cancelled) setAssessmentFee(0);
      });
    void supabase
      .from('jobs')
      .select('title, description, country, quiz_skill_code, quiz_pass_score, work_phrase, journey_requirements')
      .eq('id', jobId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const job = data as {
          title?: string;
          description?: string;
          country?: string;
          quiz_skill_code?: string | null;
          quiz_pass_score?: number | null;
          work_phrase?: string | null;
          journey_requirements?: unknown;
        } | null;
        setJourneyRequirements(parseJobEligibilityRequirements(job?.journey_requirements));
        setJourneyJobTitle(job?.title ?? null);
        setJourneyJobDescription(job?.description ?? null);
        setJourneyJobCountry(job?.country ?? null);
        setJourneyQuizSkill(job?.quiz_skill_code ?? null);
        setJourneyQuizPass(job?.quiz_pass_score ?? null);
        setJourneyWorkPhrase(job?.work_phrase ?? null);
      });
    void (supabase as any)
      .from('worker_verification')
      .select('screening_declarations')
      .eq('user_id', subjectId)
      .maybeSingle()
      .then(({ data }: { data: any }) => {
        if (cancelled) return;
        const saved = data?.screening_declarations?.job_eligibility_by_job?.[jobId];
        setEligibilityComplete(Boolean(saved));
        setEligibilityHeight(saved?.height_inches == null ? '' : String(saved.height_inches));
        setLicenseIssueDate(saved?.driving_license_issue_date || '');
        setLicensePhoto(null);
      });
    return () => {
      cancelled = true;
    };
  }, [row?.journey_job_id, subjectId]);

  useEffect(() => {
    if (!row) return;
    let cancelled = false;
    const skill = resolveQuizSkillCode({
      primarySkill: row.primary_skill,
      jobTitle: journeyJobTitle,
      jobDescription: journeyJobDescription,
      country: journeyJobCountry,
      quizSkillCode: journeyQuizSkill,
    });
    void loadQuizSkillSettings(skill, row.state).then((settings) => {
      if (cancelled) return;
      setCmsQuizPass(settings.passScore);
      setQuizDisclaimer({ en: settings.disclaimerEn, hi: settings.disclaimerHi });
    });
    return () => {
      cancelled = true;
    };
  }, [row, journeyJobTitle, journeyJobDescription, journeyJobCountry, journeyQuizSkill]);

  useEffect(() => {
    if (!subjectId) return;
    let cancelled = false;
    void getJobSwitchPolicy(subjectId)
      .then((policy) => {
        if (!cancelled) setJobChangeEnabled(policy.enabled && !policy.blocked);
      })
      .catch(() => {
        if (!cancelled) setJobChangeEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  const rawStage: VerificationStage = row
    ? normalizeVerificationStage(row.stage, row.trade_test_required)
    : 'essentials';
  // Recovery: quiz scored but stage not advanced (guard/lag) → show skill proof.
  const recoveredFromQuiz: VerificationStage =
    rawStage === 'quiz' && row?.quiz_completed_at ? 'media' : rawStage;
  // If KYC is done but stage stuck on identity (constraint lag), treat as interview.
  const effectiveRaw: VerificationStage =
    kycDone && recoveredFromQuiz === 'identity' ? 'awaiting_interview' : recoveredFromQuiz;
  const stage: VerificationStage = forceIdentity ? 'identity' : effectiveRaw;
  const tradeNeeded = row?.trade_test_required ?? skillRequiresTradeTest(row?.primary_skill);
  const needsTenthMarksheet = tenthPass === true;
  const identityNeedsMoreDocs =
    strictIdentityDocs &&
    (!validatePAN(panNumber.trim().toUpperCase()) ||
      !(isValidPassportNumber(passportNumber) && !passportExpiryIssue(passportExpiry)));
  const navSteps = gccJourneyNavSteps({ includeAccountDetails: partnerKiosk });
  const currentNav: GccNavStepId = !declaration && showDeclarationModal
    ? 'pre_declaration'
    : navStepForStage(stage);
  const hasContactEmail = Boolean(displayableEmail(email));
  const showEmailGate = showDeclarationModal && !hasContactEmail;
  const heroSubheading = HERO_SUBHEADINGS[phaseForStage(stage)];

  const journeyParamRaw = searchParams.get('journey');
  const journeyParam = (journeyParamRaw === 'apply_job' ? 'find_jobs' : journeyParamRaw) as GccNavStepId | null;
  const validJourneyIds = navSteps.map((s) => s.id);
  const viewingJourney =
    journeyParam && validJourneyIds.includes(journeyParam) ? journeyParam : null;
  const viewingCompletedStep =
    !!viewingJourney &&
    viewingJourney !== currentNav &&
    navSteps.findIndex((s) => s.id === viewingJourney) < navSteps.findIndex((s) => s.id === currentNav);
  const viewingStepMeta = viewingCompletedStep
    ? navSteps.find((s) => s.id === viewingJourney)
    : null;

  const clearJourneyQuery = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('journey');
    setSearchParams(next, { replace: true });
  };

  const currentQuiz = quizItems[quizIndex];

  const onSubmitIdentity = async () => {
    if (!subjectId) return;
    const pan = panNumber.trim().toUpperCase();
    const passport = normalizePassportNumber(passportNumber);
    const requirePanAndPassport = strictIdentityDocs;
    if (requirePanAndPassport && !validatePAN(pan)) {
      toast.error('Enter a valid PAN (e.g. ABCDE1234F)');
      return;
    }
    if (pan && !validatePAN(pan)) {
      toast.error('Enter a valid PAN (e.g. ABCDE1234F)');
      return;
    }
    const aadhaar = aadhaarNumber.replace(/\D/g, '');
    if (!/^\d{12}$/.test(aadhaar)) {
      toast.error('Enter your full 12-digit Aadhaar number');
      return;
    }
    const hasPanPhoto = Boolean(panFile || hasKycDoc(kycDocs, ['pan', 'id_proof']));
    if (requirePanAndPassport && !hasPanPhoto) {
      toast.error('Upload your PAN card front photo');
      return;
    }
    if (pan && !hasPanPhoto) {
      toast.error('Upload your PAN card front photo');
      return;
    }
    if (!aadhaarFrontFile && !hasKycDoc(kycDocs, ['aadhaar_front', 'aadhaar', 'id_proof'])) {
      toast.error('Upload Aadhaar front and Aadhaar back photos');
      return;
    }
    if (!aadhaarBackFile && !hasKycDoc(kycDocs, ['aadhaar_back', 'aadhaar', 'id_proof'])) {
      toast.error('Upload Aadhaar front and Aadhaar back photos');
      return;
    }
    const hasPassportPhoto =
      Boolean(passportFrontFile || hasKycDoc(kycDocs, ['passport_front', 'passport', 'id_proof'])) &&
      Boolean(passportLastFile || hasKycDoc(kycDocs, ['passport_last', 'passport', 'id_proof']));
    const passportPartial = Boolean(passport || passportExpiry || passportFrontFile || passportLastFile);
    if (requirePanAndPassport || passportPartial) {
      try {
        const parsed = parseOptionalPassportKyc({ number: passport, expiry: passportExpiry });
        if (!parsed.hasPassport) {
          toast.error(
            requirePanAndPassport
              ? 'Enter a valid passport number and expiry'
              : 'Enter passport number and expiry, or leave all passport fields empty',
          );
          return;
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Enter a valid passport number and expiry');
        return;
      }
      if (!hasPassportPhoto) {
        toast.error('Upload passport first page and last page photos');
        return;
      }
    }
    if (!selfieFile && !hasKycDoc(kycDocs, ['selfie'])) {
      toast.error('Upload a clear photo of your face');
      return;
    }
    if (!kycConsent) {
      toast.error('Please accept the KYC consent');
      return;
    }

    setSaving(true);
    setKycUploading(true);
    try {
      // Ensure worker_profiles exists before document inserts (FK on worker_id).
      const { data: wpRow } = await supabase
        .from('worker_profiles')
        .select('user_id')
        .eq('user_id', subjectId)
        .maybeSingle();
      if (!wpRow) {
        if (partnerKiosk) {
          throw new Error('Worker profile not found. Return to My Workers and re-add this worker.');
        }
        const { error: ensureErr } = await supabase
          .from('worker_profiles')
          .insert({ user_id: subjectId } as any);
        if (ensureErr) throw new Error(ensureErr.message);
      }

      const uploadDoc = async (file: File, docType: string, name: string) => {
        const ext = safeUploadExt(file, docType === 'resume' ? 'pdf' : 'jpg');
        const path = `${subjectId}/kyc/${docType}-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('worker-documents')
          .upload(path, file, { cacheControl: '3600', upsert: false });
        if (upErr) throw new Error(upErr.message || 'Document upload failed');
        const { data: signed, error: urlErr } = await supabase.storage
          .from('worker-documents')
          .createSignedUrl(path, 31536000);
        if (urlErr || !signed?.signedUrl) {
          throw new Error(urlErr?.message || 'Could not create document URL');
        }
        // Prefer typed doc; fall back if DB CHECK is not yet updated.
        const tryTypes = kycTypeFallbacks(docType);
        let lastErr: Error | null = null;
        for (const type of tryTypes) {
          const { error: dbErr } = await supabase.from('worker_documents').insert({
            worker_id: subjectId,
            document_name: name,
            document_type: type,
            file_url: signed.signedUrl,
            file_size: file.size,
            verification_status: 'pending',
          } as any);
          if (!dbErr) {
            lastErr = null;
            break;
          }
          lastErr = new Error(dbErr.message);
        }
        if (lastErr) throw lastErr;

        if (docType === 'resume' && signed?.signedUrl) {
          try {
            await supabase
              .from('job_applications')
              .update({ resume_url: signed.signedUrl })
              .eq('worker_id', subjectId);
          } catch {
            // Non-blocking sync to job_applications
          }
        }
      };

      if (panFile) await uploadDoc(panFile, 'pan', 'PAN Card Front');
      if (aadhaarFrontFile) await uploadDoc(aadhaarFrontFile, 'aadhaar_front', 'Aadhaar Card Front');
      if (aadhaarBackFile) await uploadDoc(aadhaarBackFile, 'aadhaar_back', 'Aadhaar Card Back');
      if (passportFrontFile) await uploadDoc(passportFrontFile, 'passport_front', 'Passport First Page');
      if (passportLastFile) await uploadDoc(passportLastFile, 'passport_last', 'Passport Last Page');
      if (selfieFile) await uploadDoc(selfieFile, 'selfie', 'Face selfie');
      if (tenthMarksheetFile) {
        await uploadDoc(tenthMarksheetFile, 'tenth_marksheet', '10th or higher education certificate');
      }
      if (resumeFile) {
        await uploadDoc(resumeFile, 'resume', 'Resume / CV');
      }

      const next = await completeIdentityKyc(subjectId, {
        panNumber: pan || null,
        aadhaarNumber: aadhaar,
        passportNumber: passport || null,
        passportExpiry: passportExpiry || null,
        requirePanAndPassport,
        consentRecordedBy: user?.id || null,
      });
      setRow(next);
      setForceIdentity(false);
      setPanFile(null);
      setAadhaarFrontFile(null);
      setAadhaarBackFile(null);
      setPassportFrontFile(null);
      setPassportLastFile(null);
      setSelfieFile(null);
      setTenthMarksheetFile(null);
      setResumeFile(null);
      notifyVerificationUpdated();
      toast.success('Identity submitted — SafeWork will verify your documents before the video interview');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'KYC submit failed');
    } finally {
      setKycUploading(false);
      setSaving(false);
    }
  };

  const handleDirectResumeUpload = async (file: File) => {
    if (!subjectId) return;
    setUploadingResumeWait(true);
    try {
      const ext = safeUploadExt(file, 'pdf');
      const path = `${subjectId}/kyc/resume-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('worker-documents')
        .upload(path, file, { cacheControl: '3600', upsert: false });
      if (upErr) throw new Error(upErr.message || 'Upload failed');
      const { data: signed, error: urlErr } = await supabase.storage
        .from('worker-documents')
        .createSignedUrl(path, 31536000);
      if (urlErr || !signed?.signedUrl) {
        throw new Error(urlErr?.message || 'Could not create file URL');
      }
      const tryTypes = kycTypeFallbacks('resume');
      let lastErr: Error | null = null;
      for (const type of tryTypes) {
        const { error: dbErr } = await supabase.from('worker_documents').insert({
          worker_id: subjectId,
          document_name: 'Resume / CV',
          document_type: type,
          file_url: signed.signedUrl,
          file_size: file.size,
          verification_status: 'pending',
        } as any);
        if (!dbErr) {
          lastErr = null;
          break;
        }
        lastErr = new Error(dbErr.message);
      }
      if (lastErr) throw lastErr;
      try {
        await supabase
          .from('job_applications')
          .update({ resume_url: signed.signedUrl })
          .eq('worker_id', subjectId);
      } catch {
        // Non-blocking
      }
      toast.success('Resume uploaded successfully / बायोडाटा सफलतापूर्वक अपलोड हो गया');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upload resume');
    } finally {
      setUploadingResumeWait(false);
    }
  };

  const onSaveEssentials = async () => {
    if (!subjectId) return;
    if (!essentialsPrivacyAccepted) {
      toast.error('Please read and acknowledge the worker profile data notice');
      return;
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!isValidContactEmail(trimmedEmail)) {
      toast.error('Enter a real email address before continuing');
      return;
    }
    if (!city.trim() || !district.trim() || !state || !education || !gender) {
      toast.error('Fill all essentials fields');
      return;
    }
    if (tenthPass === null) {
      toast.error('Select whether you have passed Class 10');
      return;
    }
    if (languages.length === 0) {
      toast.error('Select at least one language you can speak');
      return;
    }
    setSaving(true);
    try {
      if (resumeFile) {
        try {
          const ext = safeUploadExt(resumeFile, 'pdf');
          const path = `${subjectId}/kyc/resume-${Date.now()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from('worker-documents')
            .upload(path, resumeFile, { cacheControl: '3600', upsert: false });
          if (!upErr) {
            const { data: signed } = await supabase.storage
              .from('worker-documents')
              .createSignedUrl(path, 31536000);
            if (signed?.signedUrl) {
              const tryTypes = kycTypeFallbacks('resume');
              for (const type of tryTypes) {
                const { error: dbErr } = await supabase.from('worker_documents').insert({
                  worker_id: subjectId,
                  document_name: 'Resume / CV',
                  document_type: type,
                  file_url: signed.signedUrl,
                  file_size: resumeFile.size,
                  verification_status: 'pending',
                } as any);
                if (!dbErr) break;
              }
              try {
                await supabase
                  .from('job_applications')
                  .update({ resume_url: signed.signedUrl })
                  .eq('worker_id', subjectId);
              } catch {
                // Non-blocking
              }
              setResumeFile(null);
            }
          }
        } catch (err) {
          console.warn('Resume upload during essentials skipped or failed:', err);
        }
      }

      const next = await saveEssentials(subjectId, {
        email: trimmedEmail,
        city: city.trim(),
        district: district.trim(),
        state,
        gender,
        education_level: education,
        tenth_pass: tenthPass,
        languages,
        consentRecordedBy: user?.id || null,
      });
      setRow(next);
      setSavedLanguages(languages);
      setEcrCategory(ecrFromTenthPass(tenthPass).ecr_category);
      notifyVerificationUpdated();
      await refreshProfile();
      toast.success('Essentials saved — find a job next');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const onAnswerQuiz = (answer: boolean | string) => {
    if (!currentQuiz) return;
    setQuizAnswers((a) => ({ ...a, [currentQuiz.id]: answer }));
  };

  const onQuizContinue = async () => {
    if (!subjectId || !currentQuiz) return;
    if (quizAnswers[currentQuiz.id] === undefined) {
      toast.error(isMcqQuizItem(currentQuiz) ? 'Select an answer / एक उत्तर चुनें' : 'Select Yes or No / हाँ या नहीं चुनें');
      return;
    }
    if (quizIndex < quizItems.length - 1) {
      setQuizIndex((i) => i + 1);
      return;
    }
    setSaving(true);
    try {
      const answers = quizItems.map((item) => ({
        quiz_item_id: item.id,
        answer: quizAnswers[item.id] as boolean | string,
      }));
      const next = await submitQuiz(subjectId, answers, quizItems);
      const score = Number(next.quiz_score) || 0;
      const result = describeQuizResult(score, quizItems[0]?.skill_code ?? row?.primary_skill);
      if (!result.passed) {
        setRow(next);
        setQuizIndex(0);
        setQuizAnswers({});
        setQuizFailScore(score);
        setQuizNeedsRetake(true);
        try {
          setQuizItems(await loadQuizItemsForWorker(next));
        } catch {
          /* keep current items */
        }
        notifyVerificationUpdated();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const normalized = normalizeVerificationStage(
        // Prefer media if quiz finished even when DB stage lagged.
        next.quiz_completed_at && next.stage === 'quiz' ? 'media' : next.stage,
        next.trade_test_required,
      );
      // Drop ?journey=test1 so we don't show the "completed step" card instead of skill proof.
      clearJourneyQuery();
      setRow({ ...next, stage: normalized });
      setQuizIndex(0);
      setQuizFailScore(null);
      setQuizNeedsRetake(false);
      notifyVerificationUpdated();
      toast.success(
        `${result.screeningEn} — ${score}%. ${result.bandEn}. ${result.screeningHi}`,
      );
      // Soft reload — avoid full-page loading flash that can feel like a stuck quiz.
      try {
        const vRaw = await getOrCreateVerification(subjectId);
        const vStage = normalizeVerificationStage(
          vRaw.quiz_completed_at && vRaw.stage === 'quiz' ? 'media' : vRaw.stage,
          vRaw.trade_test_required,
        );
        setRow({ ...vRaw, stage: vStage });
        await hydrateSkillMedia(subjectId, vRaw.primary_skill, vRaw.journey_job_id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        /* row already set from submit */
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Quiz submit failed');
    } finally {
      setSaving(false);
    }
  };

  const startQuizRetake = async () => {
    if (!row) return;
    setSaving(true);
    try {
      const items = await loadQuizItemsForWorker(row);
      if (!items.length) {
        toast.error('Could not load Test 1 questions. Please try again.');
        return;
      }
      setQuizItems(items);
      setQuizIndex(0);
      setQuizAnswers({});
      setQuizNeedsRetake(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start retest');
    } finally {
      setSaving(false);
    }
  };

  const uploadMediaFiles = async (files: FileList | File[] | null, type: 'photo' | 'video') => {
    const list = files ? Array.from(files) : [];
    if (!list.length) return;
    if (!subjectId || !skillId) {
      toast.error('Skill for this job is not ready — apply to a job first');
      return;
    }

    const maxSize = type === 'video' ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    const valid: File[] = [];
    for (const file of list) {
      if (file.size > maxSize) {
        toast.error(
          `${file.name} is too large (${type === 'video' ? 'max 50MB' : 'max 10MB'}) — skipped`,
        );
        continue;
      }
      valid.push(file);
    }
    if (!valid.length) return;

    setUploadingKind(type);
    setUploadProgress({ current: 0, total: valid.length });
    let ok = 0;
    try {
      for (let i = 0; i < valid.length; i++) {
        const file = valid[i];
        setUploadProgress({ current: i + 1, total: valid.length });
        const ext = file.name.split('.').pop() || (type === 'photo' ? 'jpg' : 'mp4');
        const folder = type === 'photo' ? 'photos' : 'videos';
        const filePath = `${subjectId}/skills/${skillId}/${folder}/${Date.now()}-${i}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(filePath, file, { upsert: false });
        if (uploadError) throw uploadError;
        const { data: inserted, error: insertError } = await supabase
          .from('worker_skill_media')
          .insert({
            skill_id: skillId,
            worker_id: subjectId,
            media_type: type,
            file_path: filePath,
            journey_job_id: row?.journey_job_id ?? null,
          })
          .select('id')
          .single();
        if (insertError) throw insertError;
        ok += 1;
        const previewUrl = URL.createObjectURL(file);
        const saved: WorkerSkillMediaFile = {
          id: inserted?.id || crypto.randomUUID(),
          media_type: type,
          file_path: filePath,
          url: previewUrl,
        };
        setSkillMedia((prev) => [...prev, saved]);
        if (type === 'photo') setPhotoCount((c) => c + 1);
        else setVideoCount((c) => c + 1);
      }
      toast.success(
        type === 'photo'
          ? `${ok} photo${ok === 1 ? '' : 's'} uploaded`
          : `${ok} video${ok === 1 ? '' : 's'} uploaded`,
      );
      try {
        await hydrateSkillMedia(subjectId, row?.primary_skill, row?.journey_job_id);
      } catch {
        /* keep the local previews already shown */
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploadingKind(null);
      setUploadProgress(null);
      if (type === 'photo' && photoRef.current) photoRef.current.value = '';
      if (type === 'video' && videoRef.current) videoRef.current.value = '';
    }
  };

  const handleDeleteSkillMedia = async (item: SkillMediaGalleryItem) => {
    const full = skillMedia.find((m) => m.id === item.id);
    if (!full) return;
    try {
      await supabase.storage.from(STORAGE_BUCKET).remove([full.file_path]);
      const { error } = await supabase.from('worker_skill_media').delete().eq('id', full.id);
      if (error) throw error;
      if (full.url.startsWith('blob:')) URL.revokeObjectURL(full.url);
      setSkillMedia((prev) => prev.filter((m) => m.id !== full.id));
      if (full.media_type === 'photo') setPhotoCount((c) => Math.max(0, c - 1));
      else setVideoCount((c) => Math.max(0, c - 1));
      toast.success(full.media_type === 'photo' ? 'Photo removed' : 'Video removed');
    } catch {
      toast.error('Failed to remove file');
    }
  };

  const onCompleteMedia = async () => {
    if (!subjectId) return;
    if (photoCount < 1 || videoCount < 1) {
      toast.error('Upload at least 1 photo (or selfie) and 1 video (intro or work video)');
      return;
    }
    if (photoCount < PHOTO_TARGET_MIN || videoCount < VIDEO_TARGET_MIN) {
      const proceed = window.confirm(
        `Tip: Work proof with ${PHOTO_TARGET_MIN}–${PHOTO_TARGET_MAX} photos and ${VIDEO_TARGET_MIN}–${VIDEO_TARGET_MAX} videos is recommended. If you don't have work proof, 1 selfie and 1 intro video are accepted. (Currently uploaded: ${photoCount} photo, ${videoCount} video).\n\nContinue anyway? / आगे बढ़ें?`,
      );
      if (!proceed) return;
    }
    setSaving(true);
    try {
      const next = await completeMediaStep(subjectId);
      setRow(next);
      notifyVerificationUpdated();
      toast.success('Skill proof saved — next: Identity (KYC)');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not continue');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <JourneyShell embedded={embedded}>
        <div className="py-16 text-center text-muted-foreground">Loading your journey…</div>
      </JourneyShell>
    );
  }

  if (loadError || !row) {
    return (
      <JourneyShell embedded={embedded}>
        <Card className="max-w-lg mx-auto">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-bold font-heading">Could not load GCC journey</h1>
            <p className="text-sm text-muted-foreground">
              {loadError ||
                'Verification data is missing. If this keeps happening, run the worker_verification migration in Supabase.'}
            </p>
            <Button type="button" className="rounded-xl" onClick={() => void load()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      </JourneyShell>
    );
  }

  const appliedSkillLabel = appliedJobSkillLabel(
    row.primary_skill,
    journeyJobTitle,
    journeyJobDescription,
    journeyJobCountry,
  );
  const quizSkill = resolveQuizSkillCode({
    primarySkill: row.primary_skill,
    jobTitle: journeyJobTitle,
    jobDescription: journeyJobDescription,
    country: journeyJobCountry,
    quizSkillCode: journeyQuizSkill,
  });
  const quizPassScore = quizPassScoreForSkill(quizSkill, journeyQuizPass, cmsQuizPass);
  const allowJobChange = Boolean(row && jobChangeEnabled && canChangeJourneyJob(row));
  const workPhrase = appliedJobWorkPhrase(
    row.primary_skill,
    journeyJobTitle,
    journeyJobDescription,
    journeyJobCountry,
    journeyWorkPhrase,
  );
  const displayJobTitle = journeyJobTitle || (appliedSkillLabel !== '—' ? appliedSkillLabel : 'your trade');
  const displayCountry = journeyJobCountry || 'UAE';
  const needsEligibilityScreen = Boolean(
    declaration?.completed_at && Object.keys(journeyRequirements).length > 0 && !eligibilityComplete,
  );
  const meetsMinimumHeight = journeyRequirements.minimum_height_inches == null ||
    (Number(eligibilityHeight) || 0) >= journeyRequirements.minimum_height_inches;

  const submitJobEligibility = async () => {
    if (!subjectId || !row?.journey_job_id) return;
    const heightInches = eligibilityHeight ? Number(eligibilityHeight) : null;
    if (journeyRequirements.minimum_height_inches != null && (!heightInches || heightInches < 1)) {
      toast.error('Enter your height in inches to check this job requirement.');
      return;
    }
    if (journeyRequirements.driving_license && (!licenseIssueDate || !licensePhoto)) {
      toast.error('Enter your driving licence issue date and add a photo.');
      return;
    }
    setEligibilitySaving(true);
    try {
      const licensePhotoUrl = licensePhoto
        ? await uploadJourneyDoc(subjectId, licensePhoto, 'job-eligibility')
        : null;
      const { data: current, error: readError } = await (supabase as any)
        .from('worker_verification')
        .select('screening_declarations')
        .eq('user_id', subjectId)
        .maybeSingle();
      if (readError) throw new Error(readError.message);
      const screening = current?.screening_declarations && typeof current.screening_declarations === 'object'
        ? current.screening_declarations : {};
      const byJob = screening.job_eligibility_by_job && typeof screening.job_eligibility_by_job === 'object'
        ? screening.job_eligibility_by_job : {};
      const saved = {
        height_inches: heightInches,
        driving_license_issue_date: journeyRequirements.driving_license ? licenseIssueDate : null,
        driving_license_photo_url: licensePhotoUrl,
        submitted_at: new Date().toISOString(),
      };
      const { error } = await (supabase as any)
        .from('worker_verification')
        .update({ screening_declarations: { ...screening, job_eligibility_by_job: { ...byJob, [row.journey_job_id]: saved } } })
        .eq('user_id', subjectId);
      if (error) throw new Error(error.message);
      setEligibilityComplete(true);
      toast.success(meetsMinimumHeight ? 'Eligibility details saved.' : 'Requirement saved. This job requires a greater minimum height.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save eligibility details.');
    } finally {
      setEligibilitySaving(false);
    }
  };

  if (rawStage === 'gcc_ready' && !forceIdentity) {
    return (
      <JourneyShell embedded={embedded}>
        <div className="mx-auto max-w-lg">
          <StageResultShell
            tone="success"
            title={partnerKiosk ? 'This worker is GCC ready' : "You're GCC ready"}
            body={
              partnerKiosk
                ? 'Their profile is verified. They can sign in and apply to jobs. You can return to My Workers.'
                : 'Your profile is verified and ready for employers. Apply to overseas jobs with priority visibility.'
            }
            stats={[
              { label: 'Ready since', value: gccReadyDate(row.gcc_ready_at) },
              { label: 'Skill', value: appliedSkillLabel },
              { label: 'Status', value: 'Verified' },
            ]}
          >
            {partnerKiosk ? (
              <Button asChild variant="outline" className="rounded-xl">
                <Link to="/partner/my-workers">Back to My Workers</Link>
              </Button>
            ) : (
              <>
            <Button asChild className="rounded-xl">
              <Link to="/jobs">Browse & apply to jobs</Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link to="/worker/dashboard">Go to dashboard</Link>
            </Button>
              </>
            )}
          </StageResultShell>
        </div>
      </JourneyShell>
    );
  }

  return (
    <JourneyShell embedded={embedded}>
      {showEmailGate && !emitraNoticeOpen ? (
        <div className="mx-auto w-full min-w-0 max-w-5xl">
          <WorkerEmailGate
            initialEmail={email}
            onSave={async (nextEmail) => {
              if (!subjectId) return;
              const saved = await saveContactEmail(subjectId, nextEmail);
              setEmail(saved);
              setRow((prev) => (prev ? { ...prev, email: saved } : prev));
              setSubjectProfile((prev) => (prev ? { ...prev, email: saved } : prev));
              notifyVerificationUpdated();
              toast.success('Email saved — continue with pre-declaration');
            }}
          />
        </div>
      ) : showDeclarationModal && !emitraNoticeOpen ? (
        <div className="mx-auto w-full min-w-0 max-w-5xl">
          <WorkerPreJourneyScreeningModal
            userId={subjectId || ''}
            isOpen
            variant="inline"
            onCompleted={(decl) => {
              completedDeclRef.current = decl;
              setDeclaration(decl);
              setShowDeclarationModal(false);
              notifyVerificationUpdated();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </div>
      ) : needsEligibilityScreen ? (
        <div className="mx-auto w-full min-w-0 max-w-2xl space-y-4">
          <Card>
            <CardContent className="space-y-5 p-5 sm:p-7">
              <div>
                <p className="text-sm font-medium text-primary">Job eligibility</p>
                <h1 className="mt-1 text-2xl font-bold">Check requirements for {journeyJobTitle || 'this job'}</h1>
                <p className="mt-2 text-sm text-muted-foreground">These job-specific details are separate from your identity KYC.</p>
              </div>
              {journeyRequirements.minimum_height_inches != null && (
                <div className="space-y-2">
                  <Label htmlFor="eligibility-height">Your height (inches)</Label>
                  <Input
                    id="eligibility-height"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="For example, 68"
                    value={eligibilityHeight}
                    onChange={(event) => setEligibilityHeight(event.target.value)}
                  />
                  <p className="text-sm text-muted-foreground">Minimum required: {formatHeight(journeyRequirements.minimum_height_inches)} ({journeyRequirements.minimum_height_inches} inches).</p>
                </div>
              )}
              {journeyRequirements.driving_license && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="license-issue-date">Driving licence issue date</Label>
                    <Input id="license-issue-date" type="date" value={licenseIssueDate} onChange={(event) => setLicenseIssueDate(event.target.value)} />
                  </div>
                  <KycPhotoField label="Driving licence photo" required file={licensePhoto} accept="image/*,.pdf" onChange={setLicensePhoto} />
                </>
              )}
              <Button type="button" className="w-full" disabled={eligibilitySaving} onClick={() => void submitJobEligibility()}>
                {eligibilitySaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Check eligibility
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : eligibilityComplete && !meetsMinimumHeight ? (
        <div className="mx-auto w-full min-w-0 max-w-2xl">
          <StageResultShell
            tone="error"
            title="You don’t meet this job’s height requirement"
            body={`This job requires a minimum height of ${formatHeight(journeyRequirements.minimum_height_inches || 0)}. You can browse other jobs that match your requirements.`}
          >
            <Button asChild className="rounded-xl"><Link to="/jobs">Browse other jobs</Link></Button>
          </StageResultShell>
        </div>
      ) : (
      <>
      {createdByEmitra && (
        <EmitraWorkerOnboardingNoticeDialog
          open={emitraNoticeOpen}
          onOpenChange={setEmitraNoticeOpen}
        />
      )}
      <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5">
        <JourneyHero
          stage={stage}
          subheading={heroSubheading}
          attributionLabel={
            createdByEmitra
              ? 'Created by eMitra'
              : createdByPartner
                ? CREATED_BY_PARTNER_LABEL
                : null
          }
        />

        {declaration && (
          <WorkerDeclarationsSummary declaration={declaration} />
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
          <div className="min-w-0 space-y-5">
        {row.journey_job_id && allowJobChange && subjectId && (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">Current job</p>
              <p className="text-sm text-muted-foreground">
                {journeyJobTitle || appliedJobSkillLabel(row.primary_skill, journeyJobTitle, journeyJobDescription)}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => setChangingJob((open) => !open)}>
              {changingJob ? 'Close job list' : 'Change job'}
            </Button>
          </div>
        )}
        {changingJob && row.journey_job_id && allowJobChange && subjectId && (
          <JourneyJobPicker
            workerUserId={subjectId}
            journeyJobId={row.journey_job_id}
            canChangeJob={allowJobChange}
            onAdvanced={async (next) => {
              setChangingJob(false);
              setRow(next);
              notifyVerificationUpdated();
              clearJourneyQuery();
              if (next.stage === 'quiz') {
                const items = await loadQuizItemsForWorker(next);
                setQuizItems(items);
                setQuizIndex(0);
                setQuizAnswers({});
                setQuizNeedsRetake(false);
                setQuizFailScore(null);
              }
            }}
          />
        )}
        {viewingCompletedStep && viewingStepMeta && (
          <CompletedStepReview
            stepId={viewingJourney}
            stepLabel={viewingStepMeta.label}
            currentStepLabel={VERIFICATION_STAGE_LABELS[stage]}
            row={row}
            appliedJobTitle={journeyJobTitle}
            appliedJobDescription={journeyJobDescription}
            appliedJobCountry={journeyJobCountry}
            quizSkillCode={journeyQuizSkill}
            quizPassScore={quizPassScore}
            photoCount={photoCount}
            videoCount={videoCount}
            kycStatus={kycStatusValue}
            kycDocs={kycDocs}
            paymentRecord={paymentRecord}
            identity={{ pan: panNumber, aadhaarLast4: aadhaarOnFile, passport: passportNumber, passportExpiry }}
            ecrCategory={ecrCategory}
            tenthPass={tenthPass}
            languages={savedLanguages}
            tradeAssessment={tradeAssessment}
            onGoToCurrent={() => {
              if (kycStatusValue === 'rejected' || row.kyc_status === 'rejected') {
                setForceIdentity(true);
                setKycDone(false);
              }
              clearJourneyQuery();
            }}
            onChangeJob={
              row.journey_job_id && allowJobChange
                ? () => setChangingJob(true)
                : undefined
            }
          >
            {viewingJourney === 'essentials' && (
              <div className="rounded-xl border border-dashed border-border bg-background/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    {hasKycDoc(kycDocs, ['resume']) ? 'Resume / CV on file' : 'Resume / CV'}
                  </p>
                  <span className="text-[11px] text-muted-foreground">PDF, Word, or photo</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,image/*"
                    className="hidden"
                    id="essentials-screen-resume-input"
                    disabled={uploadingResumeWait}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleDirectResumeUpload(file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingResumeWait}
                    onClick={() => document.getElementById('essentials-screen-resume-input')?.click()}
                  >
                    {uploadingResumeWait ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {uploadingResumeWait
                      ? 'Uploading…'
                      : hasKycDoc(kycDocs, ['resume'])
                        ? 'Upload new resume'
                        : 'Upload resume / CV'}
                  </Button>
                  {hasKycDoc(kycDocs, ['resume']) && (
                    <span className="text-xs text-success flex items-center gap-1 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resume attached
                    </span>
                  )}
                </div>
              </div>
            )}
            {viewingJourney === 'skill_proof' && (
              <div className="space-y-4">
                {(skillMedia.some((m) => m.media_type === 'photo' && m.url) ||
                  skillMedia.some((m) => m.media_type === 'video' && m.url)) && (
                  <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Your uploaded work
                    </p>
                    <SkillProofGallery
                      items={skillMedia}
                      kind="photo"
                      onDelete={handleDeleteSkillMedia}
                      deleteDisabled={!!uploadingKind}
                    />
                    <SkillProofGallery
                      items={skillMedia}
                      kind="video"
                      onDelete={handleDeleteSkillMedia}
                      deleteDisabled={!!uploadingKind}
                    />
                  </div>
                )}
              <div className="rounded-xl border border-dashed border-border p-4 space-y-3">
                <div>
                  <p className="text-sm font-medium">Add more work proof</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Stronger portfolios get picked faster. You can keep adding photos and videos any
                    time — employers see the latest.
                  </p>
                </div>
                <div className="text-sm text-muted-foreground">
                  <SkillProofClarityLine phrase={workPhrase} />
                </div>
                <SkillProofNoProofNotice
                  jobTitle={displayJobTitle}
                  country={displayCountry}
                  workerName={displayProfile?.full_name}
                />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    ref={photoRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    disabled={!!uploadingKind}
                    onChange={(e) => void uploadMediaFiles(e.target.files, 'photo')}
                  />
                  <input
                    ref={videoRef}
                    type="file"
                    accept="video/*"
                    multiple
                    className="hidden"
                    disabled={!!uploadingKind}
                    onChange={(e) => void uploadMediaFiles(e.target.files, 'video')}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!!uploadingKind}
                    onClick={() => photoRef.current?.click()}
                  >
                    {uploadingKind === 'photo' ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Add photos
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!!uploadingKind}
                    onClick={() => videoRef.current?.click()}
                  >
                    {uploadingKind === 'video' ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Video className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Add videos
                  </Button>
                  {uploadingKind && uploadProgress && (
                    <span className="text-xs text-muted-foreground" role="status" aria-live="polite">
                      Uploading {uploadProgress.current} of {uploadProgress.total}…
                    </span>
                  )}
                </div>
              </div>
              </div>
            )}
          </CompletedStepReview>
        )}

        {!viewingCompletedStep && stage === 'essentials' && (
          <StageActionShell
            icon={UserRound}
            title={partnerKiosk ? 'Worker details' : 'Your major details'}
            description={
              partnerKiosk
                ? 'Name and mobile are already saved. Fill email, gender, Class 10 status, location, and education for this worker.'
                : 'Name and mobile are already saved. Confirm your email, then add gender, Class 10 status, location, and education.'
            }
            timeEstimate="Takes 2–3 minutes"
            footer={
              <Button className="w-full sm:w-auto" onClick={() => void onSaveEssentials()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Continue to find jobs <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            }
          >
              <div className="mb-4 rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
                <strong>Worker profile data notice:</strong> We use your email, location, gender, education/Class 10 status, languages, profile details and any resume you provide to create your worker profile, assess eligibility, match jobs and support applications. Relevant application information may be shared with employers you apply to and recruitment/placement providers for that process. You may request access, correction, erasure where legally permitted, or withdraw consent at{' '}
                <a className="underline" href="mailto:mukultater@safeworkglobal.com?subject=Privacy%20request">mukultater@safeworkglobal.com</a>. See the <Link to="/privacy" className="underline">Privacy Notice</Link>.
              </div>
              <label className="mb-4 flex items-start gap-2 text-xs">
                <input type="checkbox" className="mt-0.5" checked={essentialsPrivacyAccepted} disabled={saving} onChange={(event) => setEssentialsPrivacyAccepted(event.target.checked)} />
                <span>{partnerKiosk ? 'The worker has read the notice and personally agreed to this profile data use. I am recording that acknowledgement as their authorized partner representative.' : 'I have read and understood the worker profile data notice and Privacy Notice.'}</span>
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Name</Label>
                  <Input value={displayProfile?.full_name || ''} disabled className="bg-muted/40" />
                </div>
                <div className="space-y-1.5">
                  <Label>Mobile</Label>
                  <Input value={displayProfile?.phone || ''} disabled className="bg-muted/40" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Email *</Label>
                  <Input
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Signup used mobile login. Enter a real email so we can reach you for interviews and updates.
                  </p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Have you passed Class 10 (matric)? *</Label>
                  <RadioGroup
                    value={tenthPass === null ? '' : tenthPass ? 'yes' : 'no'}
                    onValueChange={(v) => {
                      const passed = v === 'yes';
                      setTenthPass(passed);
                      setEcrCategory(ecrFromTenthPass(passed).ecr_category);
                      if (!passed) setEducation('Below 10th');
                      else if (education === 'Below 10th') setEducation('');
                    }}
                    className="flex flex-wrap gap-3 pt-1"
                  >
                    <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                      <RadioGroupItem value="yes" id="tenth-pass-yes" />
                      Yes — 10th pass
                    </label>
                    <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                      <RadioGroupItem value="no" id="tenth-pass-no" />
                      No — below 10th
                    </label>
                  </RadioGroup>
                  {tenthPass !== null && (
                    <p className="text-xs text-muted-foreground">
                      You will be categorised as{' '}
                      <span className="font-semibold text-foreground">
                        {tenthPass
                          ? 'ECNR — no emigration clearance required'
                          : 'ECR — emigration clearance required'}
                      </span>
                      .
                    </p>
                  )}
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Gender *</Label>
                  <RadioGroup
                    value={gender}
                    onValueChange={(v) => {
                      if (isWorkerGender(v)) setGender(v);
                    }}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                  >
                    {WORKER_GENDER_OPTIONS.map((option) => (
                      <label
                        key={option.value}
                        className={cn(
                          'flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium',
                          gender === option.value
                            ? 'border-primary bg-primary/5'
                            : 'border-input bg-background',
                        )}
                      >
                        <RadioGroupItem value={option.value} id={`gender-${option.value}`} />
                        {option.label}
                      </label>
                    ))}
                  </RadioGroup>
                </div>
                <IndiaLocationFields
                  className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4"
                  showPincode={false}
                  cityLabel="Village / Town / City"
                  value={{ state, district, city, pincode: '' }}
                  onChange={(loc) => {
                    setState(loc.state);
                    setDistrict(loc.district);
                    setCity(loc.city);
                  }}
                />
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Education *</Label>
                  <SearchSelect
                    value={education}
                    onChange={setEducation}
                    options={[...educationOptionsForTenthPass(tenthPass)]}
                    title="Education"
                    placeholder={tenthPass === null ? 'Select Class 10 status first' : 'Select education'}
                    searchPlaceholder="Search education"
                    disabled={tenthPass === null || tenthPass === false}
                    emptyText="Select Class 10 status first"
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Languages you can speak *</Label>
                  <div className="flex flex-wrap gap-2">
                    {WORKER_LANGUAGES.map((lang) => {
                      const selected = languages.includes(lang);
                      return (
                        <button
                          key={lang}
                          type="button"
                          className={`rounded-full border px-3 py-1.5 text-sm ${
                            selected
                              ? 'border-primary bg-primary/10 text-foreground'
                              : 'border-input text-muted-foreground'
                          }`}
                          onClick={() =>
                            setLanguages((current) =>
                              current.includes(lang)
                                ? current.filter((item) => item !== lang)
                                : [...current, lang],
                            )
                          }
                        >
                          {lang}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5 sm:col-span-2 pt-2 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <Label className="inline-flex items-center gap-1.5 font-medium">
                      Resume / CV / बायोडाटा
                    </Label>
                  </div>
                  <KycPhotoField
                    label="Upload resume or CV (PDF, Word, or photo)"
                    file={resumeFile}
                    disabled={saving}
                    accept=".pdf,.doc,.docx,image/*"
                    onChange={setResumeFile}
                  />
                  <p className="text-xs text-muted-foreground">
                    Upload your resume, CV, or biodata here (PDF, Word, or photo). You can also update it later in the Identity step.
                    {hasKycDoc(kycDocs, ['resume']) ? ' (A resume is already on file).' : ''}
                  </p>
                </div>
              </div>
          </StageActionShell>
        )}

        {!viewingCompletedStep && (stage === 'find_jobs' || stage === 'apply_job') && (
          <StageActionShell
            icon={Search}
            title="Find jobs"
            description="Browse UAE openings and apply to one job. Test 1 will match the job you apply to."
            timeEstimate="One job at a time."
          >
            <JourneyJobPicker
              workerUserId={subjectId}
              journeyJobId={row.journey_job_id}
              canChangeJob={allowJobChange}
              onAdvanced={async (next) => {
                setRow(next);
                notifyVerificationUpdated();
                clearJourneyQuery();
                if (next.stage === 'quiz') {
                  const items = await loadQuizItemsForWorker(next);
                  setQuizItems(items);
                  setQuizIndex(0);
                  setQuizAnswers({});
                  setQuizNeedsRetake(false);
                  setQuizFailScore(null);
                }
              }}
            />
          </StageActionShell>
        )}

        {!viewingCompletedStep && stage === 'quiz' && quizNeedsRetake && quizFailScore !== null && (
          <StageResultShell
            tone="error"
            title="Basic Trade Knowledge Screening: NOT PASSED"
            body={`Score ${quizFailScore}%. Pass mark is ${quizPassScore}%. You can retake Test 1 immediately — no waiting.`}
            stats={[
              { label: 'Your score', value: `${quizFailScore}%` },
              { label: 'Pass mark', value: `${quizPassScore}%` },
              { label: 'Next step', value: 'Retake now' },
            ]}
          >
            <p className="text-sm text-muted-foreground" lang="hi">
              बेसिक ट्रेड नॉलेज स्क्रीनिंग: पास नहीं। स्कोर {quizFailScore}%. पास मार्क्स {quizPassScore}% है।
              आप टेस्ट 1 अभी दोबारा दे सकते हैं।
            </p>
            <Button onClick={() => void startQuizRetake()} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Retake Test 1 now / टेस्ट अभी दोबारा दें
            </Button>
          </StageResultShell>
        )}

        {!viewingCompletedStep && stage === 'quiz' && !quizNeedsRetake && !currentQuiz && (
          <StageActionShell
            icon={ClipboardList}
            title="Test 1 — Basic trade knowledge"
            description="Loading quiz questions for the job you applied to…"
          >
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Preparing Test 1
            </div>
          </StageActionShell>
        )}

        {!viewingCompletedStep && stage === 'quiz' && !quizNeedsRetake && currentQuiz && (
          <StageActionShell
            icon={ClipboardList}
            title="Test 1 — Basic trade knowledge"
            description={
              <>
                Answer 10 bilingual questions for{' '}
                <span className="font-medium text-foreground">{appliedSkillLabel === '—' ? 'your trade' : appliedSkillLabel}</span>
                {row.journey_job_id ? ' (from the job you applied to)' : ''}. This is a screening test, not a
                trade certificate. Question {quizIndex + 1} of {quizItems.length}.
                <span className="mt-2 block" lang="hi">
                  यह स्क्रीनिंग टेस्ट है, ट्रेड सर्टिफिकेट नहीं। प्रश्न {quizIndex + 1} / {quizItems.length}.
                </span>
                {quizDisclaimer?.en || quizDisclaimer?.hi ? (
                  <>
                    {quizDisclaimer.en ? <span className="mt-2 block">{quizDisclaimer.en}</span> : null}
                    {quizDisclaimer.hi ? (
                      <span className="mt-1 block" lang="hi">
                        {quizDisclaimer.hi}
                      </span>
                    ) : null}
                  </>
                ) : null}
              </>
            }
            footer={
              <Button onClick={() => void onQuizContinue()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                {quizIndex < quizItems.length - 1 ? 'Next question / अगला प्रश्न' : 'Finish Test 1 / टेस्ट पूरा करें'}
              </Button>
            }
          >
              {quizFailScore !== null && (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div className="text-sm text-foreground">
                    <p>
                    Last score <span className="font-semibold">{quizFailScore}%</span>. Pass mark is{' '}
                    {quizPassScore}%. This is a new attempt — answer all {quizItems.length} questions
                    again.
                    </p>
                    <p className="mt-1 text-muted-foreground" lang="hi">
                      पिछला स्कोर {quizFailScore}%. पास मार्क्स {quizPassScore}% है। यह नया प्रयास है —
                      सभी प्रश्न फिर से उत्तर दें।
                    </p>
                  </div>
                </div>
              )}

              {(() => {
                const embed = youtubeEmbedUrl(currentQuiz.youtube_url);
                if (embed) {
                  return (
                    <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-muted">
                      <iframe
                        title="Skill example video"
                        src={embed}
                        className="h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  );
                }
                if (currentQuiz.youtube_url) {
                  return (
                    <a
                      href={currentQuiz.youtube_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <Video className="h-4 w-4" /> Open example video
                    </a>
                  );
                }
                return null;
              })()}

              {currentQuiz.image_url && (
                <img
                  src={currentQuiz.image_url}
                  alt="Skill example"
                  className="rounded-xl max-h-64 w-full object-cover border border-border"
                />
              )}

              <h2 className="text-lg font-semibold font-heading leading-snug">{currentQuiz.question}</h2>
              {currentQuiz.question_hi ? (
                <p className="text-base text-muted-foreground leading-snug -mt-1" lang="hi">
                  {currentQuiz.question_hi}
                </p>
              ) : null}

              {isMcqQuizItem(currentQuiz) ? (
                <RadioGroup
                  value={typeof quizAnswers[currentQuiz.id] === 'string' ? String(quizAnswers[currentQuiz.id]) : ''}
                  onValueChange={(v) => onAnswerQuiz(v)}
                  className="grid gap-2"
                >
                  {currentQuiz.options!.map((opt, i) => {
                    const letter = ['A', 'B', 'C', 'D'][i] || String(i + 1);
                    return (
                      <label
                        key={opt.id}
                        className={cn(
                          'flex items-start gap-3 rounded-xl border border-border bg-background px-3 py-2.5 text-sm cursor-pointer',
                          quizAnswers[currentQuiz.id] === opt.id && 'border-primary bg-primary/5',
                        )}
                      >
                        <RadioGroupItem value={opt.id} className="mt-1" />
                        <span>
                          <span className="font-medium">{letter}. {opt.en}</span>
                          {opt.hi ? (
                            <span className="mt-0.5 block text-muted-foreground" lang="hi">
                              {opt.hi}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                </RadioGroup>
              ) : (
                <RadioGroup
                  value={
                    quizAnswers[currentQuiz.id] === undefined
                      ? ''
                      : quizAnswers[currentQuiz.id]
                        ? 'yes'
                        : 'no'
                  }
                  onValueChange={(v) => onAnswerQuiz(v === 'yes')}
                  className="flex gap-6"
                >
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <RadioGroupItem value="yes" /> Yes / हाँ
                  </label>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <RadioGroupItem value="no" /> No / नहीं
                  </label>
                </RadioGroup>
              )}
          </StageActionShell>
        )}

        {!viewingCompletedStep && stage === 'media' && (
          <StageActionShell
            icon={ImagePlus}
            title="Skill proof upload"
            description={
              <>
                Upload photos and short videos of your work as{' '}
                <span className="font-medium text-foreground">{appliedSkillLabel === '—' ? 'your trade' : appliedSkillLabel}</span> before Test 2 (video
                interview).
                <span className="mt-2 block text-foreground" lang="hi">
                  अपने काम करते हुए <span className="font-medium">8 से 10 photos</span> और{' '}
                  <span className="font-medium">4–5 videos</span> डालिए, जिनमें आप साफ दिखें — काम करते हुए।
                </span>
                <SkillProofClarityLine phrase={workPhrase} />
              </>
            }
            timeEstimate="Takes 5–10 minutes"
            footer={
              <Button onClick={() => void onCompleteMedia()} disabled={saving || !!uploadingKind}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Save &amp; continue to Identity
              </Button>
            }
          >
              <SkillProofNoProofNotice
                jobTitle={displayJobTitle}
                country={displayCountry}
                workerName={displayProfile?.full_name}
              />

              {uploadingKind && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5 text-sm text-foreground"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                  <span>
                    Uploading {uploadingKind === 'photo' ? 'photos' : 'videos'}
                    {uploadProgress
                      ? ` ${uploadProgress.current} of ${uploadProgress.total}`
                      : ''}
                    … Please wait.
                  </span>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div
                  className={cn(
                    'border border-dashed rounded-xl p-5 text-center transition-opacity',
                    uploadingKind === 'photo' && 'border-primary/50 bg-primary/5',
                    uploadingKind && uploadingKind !== 'photo' && 'opacity-60',
                  )}
                >
                  <ImagePlus className="h-7 w-7 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-medium mb-0.5">
                    Photos ({photoCount}/{PHOTO_TARGET_MAX})
                  </p>
                  <p className="text-[11px] text-muted-foreground mb-2">
                    Work photos (Target {PHOTO_TARGET_MIN}–{PHOTO_TARGET_MAX}) or 1 selfie
                  </p>
                  <input
                    ref={photoRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    disabled={!!uploadingKind}
                    onChange={(e) => void uploadMediaFiles(e.target.files, 'photo')}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!!uploadingKind}
                    onClick={() => photoRef.current?.click()}
                  >
                    {uploadingKind === 'photo' ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1" />
                    )}
                    {uploadingKind === 'photo' ? 'Uploading…' : 'Select photos'}
                  </Button>
                  <SkillProofGallery
                    items={skillMedia}
                    kind="photo"
                    onDelete={handleDeleteSkillMedia}
                    deleteDisabled={!!uploadingKind}
                  />
                </div>
                <div
                  className={cn(
                    'border border-dashed rounded-xl p-5 text-center transition-opacity',
                    uploadingKind === 'video' && 'border-primary/50 bg-primary/5',
                    uploadingKind && uploadingKind !== 'video' && 'opacity-60',
                  )}
                >
                  <Video className="h-7 w-7 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-medium mb-0.5">
                    Videos ({videoCount}/{VIDEO_TARGET_MAX})
                  </p>
                  <p className="text-[11px] text-muted-foreground mb-2">
                    Work videos (Target {VIDEO_TARGET_MIN}–{VIDEO_TARGET_MAX}) or 1 intro video
                  </p>
                  <input
                    ref={videoRef}
                    type="file"
                    accept="video/*"
                    multiple
                    className="hidden"
                    disabled={!!uploadingKind}
                    onChange={(e) => void uploadMediaFiles(e.target.files, 'video')}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!!uploadingKind}
                    onClick={() => videoRef.current?.click()}
                  >
                    {uploadingKind === 'video' ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1" />
                    )}
                    {uploadingKind === 'video' ? 'Uploading…' : 'Select videos'}
                  </Button>
                  <SkillProofGallery
                    items={skillMedia}
                    kind="video"
                    onDelete={handleDeleteSkillMedia}
                    deleteDisabled={!!uploadingKind}
                  />
                </div>
              </div>
          </StageActionShell>
        )}

        {!viewingCompletedStep && stage === 'identity' && kycDone && !identityNeedsMoreDocs && (
          <StageWaitingShell
            icon={ShieldCheck}
            title="We're verifying your identity"
            body="Your identity documents are submitted. SafeWork reviews them before scheduling your video interview."
            expected={journeyRules.stageExpectations.identity}
            notifyNote="You'll get an app notification the moment verification is done — no need to keep this page open."
            timeline={[
              {
                label: 'Identity documents submitted',
                detail: 'Aadhaar and face photo uploaded. A 10th certificate and resume can be added too.',
                status: 'done',
              },
              { label: 'SafeWork verifying your documents', status: 'current' },
              { label: 'Video interview scheduled', status: 'pending' },
            ]}
          >
            <div className="w-full space-y-4 rounded-xl border border-border bg-muted/20 p-4 text-left">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                What you submitted
              </p>
              <KycRecordSummary
                identity={{ pan: panNumber, aadhaarLast4: aadhaarOnFile, passport: passportNumber, passportExpiry }}
                kycDocs={kycDocs}
                submittedOn={row.kyc_verified_at || row.updated_at}
                verified={kycStatusValue === 'verified'}
              />
              <div className="rounded-xl border border-dashed border-border bg-background/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    {hasKycDoc(kycDocs, ['resume']) ? 'Resume / CV on file' : 'Add Resume / CV'}
                  </p>
                  <span className="text-[11px] text-muted-foreground">PDF, Word, or photo</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,image/*"
                    className="hidden"
                    id="wait-screen-resume-input"
                    disabled={uploadingResumeWait}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleDirectResumeUpload(file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingResumeWait}
                    onClick={() => document.getElementById('wait-screen-resume-input')?.click()}
                  >
                    {uploadingResumeWait ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {uploadingResumeWait ? 'Uploading…' : hasKycDoc(kycDocs, ['resume']) ? 'Upload new resume' : 'Upload resume / CV'}
                  </Button>
                  {hasKycDoc(kycDocs, ['resume']) && (
                    <span className="text-xs text-success flex items-center gap-1 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resume attached
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-2 border-t border-border pt-3">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">
                  These records are locked during review. If verification fails, you'll be able to
                  correct and re-upload them here.
                </p>
              </div>
            </div>
          </StageWaitingShell>
        )}

        {!viewingCompletedStep && stage === 'identity' && (!kycDone || identityNeedsMoreDocs) && (
          <StageActionShell
            icon={ShieldCheck}
            title={strictIdentityDocs ? 'Complete required identity documents' : 'Identity (KYC)'}
            description={
              strictIdentityDocs
                ? 'Your skill test is complete. Upload a face photo, PAN, Aadhaar, and a passport that is valid for at least 6 months. You can also add a 10th certificate.'
                : 'Aadhaar and a face photo are required. PAN, passport, and a 10th certificate can be added now or later.'
            }
            timeEstimate="Takes 5–7 minutes"
            footer={
              <Button type="button" onClick={() => void onSubmitIdentity()} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Submit identity &amp; continue
              </Button>
            }
          >
              {(kycStatusValue === 'rejected' || row.kyc_status === 'rejected') && (
                <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                    <div className="text-xs text-foreground">
                      <p className="font-semibold text-destructive">Your documents need to be re-submitted</p>
                      <p className="mt-0.5">
                        {row.kyc_rejection_reason
                          ? row.kyc_rejection_reason
                          : 'Some details did not match. Please re-check your PAN, Aadhaar and passport photos, then upload clear photos again.'}
                      </p>
                    </div>
                  </div>
                  {kycDocs.length > 0 && (
                    <div className="border-t border-destructive/20 pt-3">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Previously submitted — review before re-uploading
                      </p>
                      <KycRecordSummary
                        identity={{ pan: panNumber, aadhaarLast4: aadhaarOnFile, passport: passportNumber, passportExpiry }}
                        kycDocs={kycDocs}
                        submittedOn={row.updated_at}
                        verified={false}
                      />
                    </div>
                  )}
                </div>
              )}

              {kycUploading && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5 text-sm"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                  Uploading identity documents… Please wait.
                </div>
              )}

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <Label className="inline-flex items-center gap-1">
                    PAN Number{strictIdentityDocs ? ' *' : ''}
                    {!strictIdentityDocs ? <PanUploadLaterInfo /> : null}
                  </Label>
                  <Input
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value.toUpperCase().slice(0, 10))}
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    disabled={saving}
                  />
                </div>
                <KycPhotoField
                  label="PAN Card Front Photo"
                  required={strictIdentityDocs}
                  file={panFile}
                  disabled={saving}
                  onChange={setPanFile}
                />
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Aadhaar Number *</Label>
                  <Input
                    value={aadhaarNumber}
                    onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="123412341234"
                    inputMode="numeric"
                    maxLength={12}
                    disabled={saving}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {aadhaarOnFile
                      ? `On file: XXXX XXXX ${aadhaarOnFile}`
                      : 'Stored securely and used only for emigration paperwork'}
                  </p>
                </div>
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <KycPhotoField
                    label="Aadhaar Card Front Photo"
                    required
                    file={aadhaarFrontFile}
                    disabled={saving}
                    onChange={setAadhaarFrontFile}
                  />
                  <KycPhotoField
                    label="Aadhaar Card Back Photo"
                    required
                    file={aadhaarBackFile}
                    disabled={saving}
                    onChange={setAadhaarBackFile}
                  />
                </div>
                <KycPhotoField
                  label="Face selfie"
                  required
                  file={selfieFile}
                  disabled={saving}
                  onChange={setSelfieFile}
                />
                <p className="text-xs text-muted-foreground">
                  One clear photo of your face, looking at the camera. This is not a work photo.
                  {hasKycDoc(kycDocs, ['selfie']) ? ' A selfie is already on file.' : ''}
                </p>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-sm font-medium text-foreground inline-flex items-center gap-1.5">
                  Passport{strictIdentityDocs ? ' *' : ''}
                  <PassportRequirementInfo />
                </p>
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Passport Number{strictIdentityDocs ? ' *' : ''}</Label>
                    <Input
                      value={passportNumber}
                      onChange={(e) => setPassportNumber(normalizePassportNumber(e.target.value))}
                      placeholder="A1234567"
                      maxLength={9}
                      disabled={saving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Passport expiry date{strictIdentityDocs ? ' *' : ''}</Label>
                    <Input
                      type="date"
                      className="h-12"
                      value={passportExpiry}
                      min={todayDateInputValue()}
                      onChange={(e) => setPassportExpiry(e.target.value)}
                      disabled={saving}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {passportMinValidityHintEn()}
                    </p>
                    {passportExpiry && passportExpiryIssue(passportExpiry) ? (
                      <p className="text-[11px] text-destructive">{passportExpiryIssue(passportExpiry)}</p>
                    ) : null}
                  </div>
                </div>
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <KycPhotoField
                    label="Passport First Page Photo"
                    required={strictIdentityDocs}
                    file={passportFrontFile}
                    disabled={saving}
                    onChange={setPassportFrontFile}
                  />
                  <KycPhotoField
                    label="Passport Last Page Photo"
                    required={strictIdentityDocs}
                    file={passportLastFile}
                    disabled={saving}
                    onChange={setPassportLastFile}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {strictIdentityDocs
                    ? 'Upload a clear photo of the first page (photo + expiry) and the last page of your passport.'
                    : 'If you have a passport, upload a clear photo of the first page (photo + expiry) and the last page. You can also add it after your skill test — tap the info icon.'}
                </p>
              </div>
              {needsTenthMarksheet && (
                <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                  <p className="text-sm font-medium text-foreground">10th or any higher education</p>
                  <KycPhotoField
                    label="10th or higher education certificate photo"
                    file={tenthMarksheetFile}
                    disabled={saving}
                    onChange={setTenthMarksheetFile}
                  />
                  <p className="text-xs text-muted-foreground">
                    You can upload a Class 10 marksheet, or any higher certificate (12th, ITI, diploma, degree).
                  </p>
                </div>
              )}
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground">
                    Resume / CV / बायोडाटा
                  </p>
                </div>
                <KycPhotoField
                  label="Upload your resume or CV (PDF, Word, or photo)"
                  file={resumeFile}
                  disabled={saving}
                  accept=".pdf,.doc,.docx,image/*"
                  onChange={setResumeFile}
                />
                <p className="text-xs text-muted-foreground">
                  Upload your resume, CV, or biodata here (PDF, Word, or image). Employers can review your full work history.
                  {hasKycDoc(kycDocs, ['resume']) ? ' A resume is already on file.' : ''}
                </p>
              </div>
              <div className="rounded-md border bg-muted/30 p-3 text-xs leading-relaxed" role="note">
                <strong>Identity data notice:</strong> We collect your Aadhaar number and images, face photo, and any PAN or passport details/documents you provide to verify identity and eligibility and support your job application and placement process. SafeWork staff and service providers assisting with verification may access them; relevant application information may be shared with an employer or recruitment partner for a job you pursue. You can ask us to access, correct, erase data where retention is not legally required, or withdraw consent by emailing{' '}
                <a className="underline" href="mailto:mukultater@safeworkglobal.com?subject=Privacy%20request">mukultater@safeworkglobal.com</a>. Withdrawing consent may stop verification or placement steps that rely on these documents. See the <Link to="/privacy" className="underline">Privacy Notice</Link> for more information.
              </div>
              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={kycConsent}
                  disabled={saving}
                  onChange={(e) => setKycConsent(e.target.checked)}
                />
                <span>
                  {partnerKiosk
                    ? 'The worker has read the notice and personally consented to the collection and use of their identity data for identity verification, eligibility and job placement. I am recording that consent as their authorized partner representative.'
                    : 'I consent to the collection and use of the identity data described above for identity verification, eligibility and job placement. I confirm the information I submitted is accurate.'}
                </span>
              </label>
          </StageActionShell>
        )}

        {!viewingCompletedStep && stage === 'awaiting_interview' && (
          <StageWaitingShell
            icon={Calendar}
            title="Test 2 — Video interview"
            body={
              row.interview_scheduled_at ? (
                <>
                  <p>
                    {`Join on time from a quiet place with a good network.${
                      row.interviewer_name ? ` ${row.interviewer_name} will interview you.` : ''
                    }`}
                  </p>
                  <p className="mt-2 font-medium text-foreground">{INTERVIEW_MOBILE_CALL_NOTE}</p>
                </>
              ) : row.interview_status === 'rejected' ? (
                <>
                  <p>
                    Your last interview was not approved. SafeWork will reschedule a new interview — the new date will appear here.
                  </p>
                  <p className="mt-2 font-medium text-foreground">{INTERVIEW_MOBILE_CALL_NOTE}</p>
                </>
              ) : (
                <>
                  <p>
                    SafeWork will schedule your video interview and assign an interviewer. The date, time and joining link appear here.
                  </p>
                  <p className="mt-2 font-medium text-foreground">{INTERVIEW_MOBILE_CALL_NOTE}</p>
                </>
              )
            }
            expected={row.interview_scheduled_at ? undefined : journeyRules.stageExpectations.interview}
            notifyNote="You'll get an app notification when your interview is approved and you can proceed to the next step."
            timeline={[
              { label: 'Identity verified', status: 'done' },
              {
                label: row.interview_scheduled_at ? 'Interview scheduled' : 'SafeWork assigning an interviewer',
                detail: row.interview_scheduled_at
                  ? `${formatWhen(row.interview_scheduled_at)}${
                      row.interviewer_name ? ` · ${row.interviewer_name}` : ''
                    }`
                  : undefined,
                status: 'current',
              },
              { label: 'Attend the video interview', status: 'pending' },
            ]}
          >
            {row.interview_scheduled_at && (
              <div className="rounded-xl border border-border bg-muted/30 px-3 py-3 text-sm space-y-1 text-left">
                {row.interviewer_name && (
                  <p>
                    <span className="text-muted-foreground">Interviewer: </span>
                    <span className="font-medium">{row.interviewer_name}</span>
                  </p>
                )}
                <p>
                  <span className="text-muted-foreground">When: </span>
                  <span className="font-medium">{formatWhen(row.interview_scheduled_at)}</span>
                </p>
              </div>
            )}
            {row.interview_meeting_url && (
              <Button asChild>
                <a href={row.interview_meeting_url} target="_blank" rel="noreferrer">
                  <Video className="h-4 w-4 mr-1" />
                  Join interview
                </a>
              </Button>
            )}
            {showDevReset && (
            <Button
              variant="outline"
              disabled={saving}
              onClick={async () => {
                if (!subjectId) return;
                setSaving(true);
                try {
                  const next = await waiveAssessmentInterviewPilot(subjectId);
                  setRow({
                    ...next,
                    stage: normalizeVerificationStage(next.stage, next.trade_test_required),
                  });
                  notifyVerificationUpdated();
                  toast.success('Interview skipped for pilot — continue to payment');
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : 'Could not continue');
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Calendar className="h-4 w-4 mr-1" />}
              Continue (pilot — interview skipped)
            </Button>
            )}
          </StageWaitingShell>
        )}

        {!viewingCompletedStep && stage === 'awaiting_offer' && subjectId && (
          <OfferLetterStage
            userId={subjectId}
            phone={displayProfile?.phone}
            onAccepted={(next) => {
              setRow({
                ...next,
                stage: normalizeVerificationStage(next.stage, next.trade_test_required),
              });
              notifyVerificationUpdated();
            }}
          />
        )}

        {!viewingCompletedStep && stage === 'awaiting_payment' && subjectId && (
          <PaymentStage
            assessmentFee={assessmentFee}
            subjectId={subjectId}
            payerName={displayProfile?.full_name}
            payerEmail={displayableEmail(row?.email) || displayableEmail(displayProfile?.email)}
            payerContact={displayProfile?.phone}
            partnerKiosk={partnerKiosk}
            showDevReset={showDevReset}
            onPaid={(next) => {
              setRow({
                ...next,
                stage: normalizeVerificationStage(next.stage, next.trade_test_required),
              });
              notifyVerificationUpdated();
            }}
          />
        )}

        {!viewingCompletedStep && (stage === 'trade_test' || (stage === 'tests' && tradeNeeded)) && subjectId && (
          <WorkerTradeTestStage
            row={row}
            subjectId={subjectId}
            workerName={displayProfile?.full_name || 'Worker'}
            workerPhone={displayProfile?.phone}
            avatarUrl={displayProfile?.avatar_url}
            onBooked={() => {
              notifyVerificationUpdated();
              void load();
            }}
          />
        )}

        {!viewingCompletedStep && stage === 'medical' && subjectId && (
          <MedicalTestStage
            row={row}
            tradeNeeded={tradeNeeded}
            subjectId={subjectId}
            saving={saving}
            onSaving={setSaving}
            onUpdated={(next) => {
              setRow(next);
              notifyVerificationUpdated();
            }}
          />
        )}

        {!viewingCompletedStep && stage === 'bond' && subjectId && (
          <BondSecurityStage
            userId={subjectId}
            workerPhone={displayProfile?.phone}
            verification={row}
            template={bondTemplate}
            onChanged={() => {
              notifyVerificationUpdated();
              void load();
            }}
          />
        )}

        {!viewingCompletedStep && stage === 'pdot' && (
          <StageWaitingShell
            icon={GraduationCap}
            title="PDOT — Pre-departure orientation training"
            body={
              row.pdot_scheduled_at
                ? `Your PDOT training is scheduled for ${formatWhen(row.pdot_scheduled_at)}${row.pdot_provider ? ` with ${row.pdot_provider}` : ''}. Attend fully — SafeWork marks you GCC ready after completion.`
                : `SafeWork will confirm your PDOT training batch${row.pdot_provider ? ` with ${row.pdot_provider}` : ''}. Details appear here.`
            }
            expected={row.pdot_scheduled_at ? undefined : journeyRules.stageExpectations.pdot}
            notifyNote="You'll get an app notification when PDOT is completed and you can proceed to GCC ready."
            timeline={[
              { label: 'Bond received by SafeWork', status: 'done' },
              {
                label: row.pdot_scheduled_at ? 'PDOT training scheduled' : 'Confirming your PDOT batch',
                detail: row.pdot_scheduled_at ? formatWhen(row.pdot_scheduled_at) : undefined,
                status: 'current',
              },
              { label: 'GCC ready', status: 'pending' },
            ]}
          >
            {row.pdot_training_url && (
              <Button asChild variant="outline">
                <a href={row.pdot_training_url} target="_blank" rel="noreferrer">
                  <GraduationCap className="h-4 w-4 mr-1" />
                  Open training
                </a>
              </Button>
            )}
          </StageWaitingShell>
        )}

        {!viewingCompletedStep && stage === 'deployment' && (
          <Card>
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <Plane className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-semibold">Deployment</h2>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    SafeWork updates each step below as your travel paperwork clears.
                  </p>
                </div>
              </div>
              <ul className="space-y-2">
                {getDeploymentChecklist().map((item) => {
                  const value = deploymentItemStatus(row as unknown as Record<string, unknown>, item.key);
                  const done = value === 'completed' || value === 'approved' || value === 'issued';
                  return (
                    <li
                      key={item.key}
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <CheckCircle2
                          className={cn('h-4 w-4', done ? 'text-success' : 'text-muted-foreground/40')}
                        />
                        {item.label}
                      </span>
                      <Badge variant={done ? 'default' : 'secondary'}>{value.replace(/_/g, ' ')}</Badge>
                    </li>
                  );
                })}
              </ul>
              {row.deployed_at && (
                <p className="text-sm rounded-lg border border-success/30 bg-success/5 px-3 py-2">
                  Deployed on {new Date(row.deployed_at).toLocaleDateString('en-IN')} — all the best!
                </p>
              )}
            </CardContent>
          </Card>
        )}
          </div>

          <aside className="space-y-4 lg:sticky lg:top-6">
            <JourneySupportPanel stage={stage} />
          </aside>
        </div>
      </div>
      </>
      )}
    </JourneyShell>
  );
}
