import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import JobResultCard, { type JobListItem } from '@/components/jobs/JobResultCard';
import JobCountryGrid from '@/components/jobs/JobCountryGrid';
import JobTradeGrid from '@/components/jobs/JobTradeGrid';
import { supabase } from '@/integrations/supabase/client';
import { useWorkerKiosk } from '@/modules/partner/context/WorkerKioskContext';
import { journeyJobDetailPath } from '@/lib/journeyJobNavigation';

function notifyJobSelected(userId: string) {
  void supabase.functions.invoke('email-journey-step-cleared', {
    body: { kind: 'job_selected', user_id: userId },
  }).then(({ error }) => {
    if (error) console.error('job selected email failed', error);
  });
}
import { adminRangeSalaryDisplay, convertSalaryToINR, withCzkAndInrPay } from '@/lib/jobSalaryUtils';
import { formatAgeRange, formatJobPlace } from '@/lib/jobsBrowse';
import { inferWorkerSkillFromJob } from '@/lib/inferWorkerSkillFromJob';
import { JOB_CATEGORIES } from '@/lib/constants';
import { getPublicJobAbout, getPublicJobSalary, getPublicJobServiceCharge, getPublicJobTitle, inferUaeListedJob, isHiddenPublicJob, listedJobDisplayName, listedSalaryIsMonthly, listingOptions, publicJobHindiTitle, publicSkillName } from '@/lib/uaeListedJobs';
import ChangeJobDialog from '@/modules/worker-verification/components/journey/ChangeJobDialog';
import JobChangeFeeDialog from '@/modules/worker-verification/components/journey/JobChangeFeeDialog';
import {
  clearPendingJourneyJob,
  getPendingJourneyJob,
} from '@/modules/worker-verification/lib/pendingJourneyJob';
import {
  applyToJobForJourney,
  changeJourneyJob,
  getJobSwitchPolicy,
  listAppliedJobIds,
  listFavouriteJobIds,
  toggleFavouriteJob,
  type JobSwitchPolicy,
} from '@/modules/worker-verification/services/jobJourneyService';
import type { WorkerVerification } from '@/modules/worker-verification/types';

const KNOWN_CATEGORIES = JOB_CATEGORIES.filter((c) => c !== 'All Categories');

function inferCategory(title: string, description: string, country?: string): string {
  return inferUaeListedJob(title, description, country)
    ?? KNOWN_CATEGORIES.find((category) => `${title} ${description}`.toLowerCase().includes(category.toLowerCase()))
    ?? 'Other';
}

function listsJobsWithoutTrade(country: string): boolean {
  const value = country.trim().toLowerCase();
  return value === 'ukraine' || value === 'europe';
}

async function fetchActiveJobs(): Promise<JobListItem[]> {
  const { data, error } = await supabase
    .from('jobs')
    .select('*')
    .eq('status', 'ACTIVE')
    .order('posted_at', { ascending: false, nullsFirst: false })
    .limit(80);
  if (error) throw new Error(error.message);

  const rows = (data || []).filter(
    (job: { title?: string; slug?: string; hidden_from_public?: boolean | null }) =>
      !isHiddenPublicJob(String(job.title ?? ''), job.slug, job.hidden_from_public),
  );
  const jobIds = rows.map((job: { id: string }) => job.id);
  const skillsByJob = new Map<string, string[]>();

  if (jobIds.length > 0) {
    const { data: skillRows } = await supabase
      .from('job_skills')
      .select('job_id, skill_name')
      .in('job_id', jobIds);
    (skillRows || []).forEach((row: { job_id: string; skill_name: string }) => {
      const list = skillsByJob.get(row.job_id) ?? [];
      list.push(row.skill_name);
      skillsByJob.set(row.job_id, list);
    });
  }

  return rows.map((job: Record<string, unknown>) => {
    const storedDescription = String(job.description ?? '');
    const country = String(job.country ?? '');
    const options = listingOptions(job as { use_saved_copy?: boolean | null; benefits_hi?: string | null });
    const description = getPublicJobAbout(String(job.title), storedDescription, '', country, options) || storedDescription;
    const skills = (skillsByJob.get(String(job.id)) ?? []).map((skill) => publicSkillName(skill));
    const postedRaw = job.posted_at ?? job.created_at;
    const dualSalary = adminRangeSalaryDisplay({
      salary_min: job.salary_min as number | null,
      salary_max: job.salary_max as number | null,
      currency: job.currency as string | null,
      local_salary_min: job.local_salary_min as number | null,
      local_salary_max: job.local_salary_max as number | null,
      local_salary_currency: job.local_salary_currency as string | null,
    });
    const listedSalary = dualSalary ? null : getPublicJobSalary(String(job.title), description, country, options);
    const monthlyListed = listedSalaryIsMonthly(listedSalary);
    const rawSalaryMin = monthlyListed ? listedSalary.salary_min : ((job.salary_min as number | null) ?? null);
    const rawSalaryMax = monthlyListed ? listedSalary.salary_max : ((job.salary_max as number | null) ?? null);
    const currency = monthlyListed ? 'INR' : String(job.currency || 'INR');
    return {
      id: String(job.id),
      slug: String(job.slug || job.id),
      title: getPublicJobTitle(String(job.title), storedDescription, country, options),
      titleHi: publicJobHindiTitle(String(job.title), storedDescription, country, job.title_hi as string | null),
      processingTime: (job.processing_time as string | null) || null,
      processingTimeHi: (job.processing_time_hi as string | null) || null,
      ageLabel: formatAgeRange(job.age_min as number | null, job.age_max as number | null),
      company: '',
      companyLogoUrl: null,
      location: formatJobPlace(String(job.location ?? ''), country),
      country,
      salaryDisplay: dualSalary ?? (withCzkAndInrPay(listedSalary?.salary_display ?? (job.salary_display as string | null)) || null),
      useStoredSalary: Boolean(dualSalary) || (Boolean(options.useSavedCopy) && Boolean(String(job.salary_display || '').trim())),
      rawSalaryMin,
      rawSalaryMax,
      currency,
      salaryMin: dualSalary && String(job.local_salary_currency || 'INR') === 'INR'
        ? ((job.local_salary_min as number | null) ?? null)
        : rawSalaryMin == null ? null : convertSalaryToINR(rawSalaryMin, currency),
      salaryMax: dualSalary && String(job.local_salary_currency || 'INR') === 'INR'
        ? ((job.local_salary_max as number | null) ?? (job.local_salary_min as number | null) ?? null)
        : rawSalaryMax == null ? null : convertSalaryToINR(rawSalaryMax, currency),
      type: job.job_type === 'FULL_TIME' ? 'Full-time' : job.job_type === 'PART_TIME' ? 'Part-time' : 'Contract',
      category: (typeof job.category === 'string' && job.category.trim()) || inferCategory(String(job.title), description, country),
      experienceLevel: String(job.experience_level ?? ''),
      visaSponsorship: Boolean(job.visa_sponsorship),
      postedAt: postedRaw ? new Date(String(postedRaw)) : new Date(),
      description: description.length > 180 ? `${description.slice(0, 180).trimEnd()}…` : description,
      skills,
      serviceCharge: getPublicJobServiceCharge(
        String(job.title),
        storedDescription,
        job.service_charge as number | null,
        country,
      ),
    };
  });
}

interface Props {
  workerUserId: string;
  journeyJobId?: string | null;
  canChangeJob?: boolean;
  onAdvanced: (next: WorkerVerification) => void;
}

export default function JourneyJobPicker({
  workerUserId,
  journeyJobId,
  canChangeJob = false,
  onAdvanced,
}: Props) {
  const navigate = useNavigate();
  const { journeyPath } = useWorkerKiosk();
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [country, setCountry] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  const [pendingSaveId, setPendingSaveId] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [currentTitle, setCurrentTitle] = useState<string | null>(null);
  const [pickingReplacement, setPickingReplacement] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [feeOpen, setFeeOpen] = useState(false);
  const [pendingTarget, setPendingTarget] = useState<JobListItem | null>(null);
  const [policy, setPolicy] = useState<JobSwitchPolicy>({
    enabled: true,
    blocked: false,
    feeDue: 0,
    feePaid: false,
    canSwitch: true,
    reason: null,
  });
  const autoApplyDone = useRef(false);

  const reloadMeta = useCallback(async () => {
    const [saved, applied] = await Promise.all([
      listFavouriteJobIds(workerUserId),
      listAppliedJobIds(workerUserId),
    ]);
    setSavedIds(saved);
    setAppliedIds(applied);
    try {
      setPolicy(await getJobSwitchPolicy(workerUserId));
    } catch {
      // The switch RPC explains itself when the worker actually changes job.
    }
  }, [workerUserId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await fetchActiveJobs();
        if (!cancelled) setJobs(list);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not load jobs');
      } finally {
        if (!cancelled) setLoading(false);
      }
      try {
        await reloadMeta();
      } catch {
        // Favourites / applied metadata must not hide the job list.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadMeta]);

  useEffect(() => {
    if (!journeyJobId) {
      setCurrentTitle(null);
      return;
    }
    const listed = jobs.find((job) => job.id === journeyJobId);
    if (listed) {
      setCurrentTitle(listed.title);
      return;
    }
    let cancelled = false;
    void supabase
      .from('jobs')
      .select('title, description, country, use_saved_copy')
      .eq('id', journeyJobId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const title = (data as { title?: string } | null)?.title;
        const description = (data as { description?: string } | null)?.description ?? '';
        const jobCountry = (data as { country?: string } | null)?.country;
        const savedCopy = Boolean((data as { use_saved_copy?: boolean } | null)?.use_saved_copy);
        setCurrentTitle(title ? getPublicJobTitle(title, description, jobCountry, { useSavedCopy: savedCopy }) : null);
      });
    return () => {
      cancelled = true;
    };
  }, [journeyJobId, jobs]);

  const locked = Boolean(journeyJobId) && !pickingReplacement;

  const countryJobs = useMemo(
    () => (country ? jobs.filter((job) => job.country.toLowerCase() === country.toLowerCase()) : jobs),
    [jobs, country],
  );

  const visible = useMemo(() => {
    return countryJobs.filter((job) => {
      if (favouritesOnly && !savedIds.has(job.id)) return false;
      if (category && job.category !== category) return false;
      return true;
    });
  }, [countryJobs, favouritesOnly, savedIds, category]);

  const applyJob = async (job: JobListItem, change: boolean) => {
    setApplyingId(job.id);
    try {
      const fn = change ? changeJourneyJob : applyToJobForJourney;
      const { verification } = await fn({
        jobId: job.id,
        workerUserId,
        title: job.title,
        description: job.description,
        skills: job.skills,
        country: job.country,
      });
      setAppliedIds((prev) => new Set(prev).add(job.id));
      clearPendingJourneyJob();
      setPickingReplacement(false);
      void reloadMeta();
      const skill = inferWorkerSkillFromJob(job.title, job.description, job.skills, job.country);
      toast.success(
        skill !== 'Other'
          ? `Applied. Test 1 will check ${listedJobDisplayName(skill)} work.`
          : 'Application submitted. Continue to Test 1.',
      );
      notifyJobSelected(workerUserId);
      if (verification) onAdvanced(verification);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not apply';
      if (message === 'CHANGE_JOB_REQUIRED') {
        setPendingTarget(job);
        setChangeOpen(true);
      } else {
        toast.error(message);
      }
    } finally {
      setApplyingId(null);
    }
  };

  const onToggleSave = async (job: JobListItem) => {
    setPendingSaveId(job.id);
    try {
      const nowSaved = await toggleFavouriteJob({ jobId: job.id, workerUserId });
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (nowSaved) next.add(job.id);
        else next.delete(job.id);
        return next;
      });
      toast.success(nowSaved ? 'Added to favourite jobs' : 'Removed from favourites');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update favourites');
    } finally {
      setPendingSaveId(null);
    }
  };

  const switchAllowed = canChangeJob && policy.enabled && !policy.blocked;

  const needsFee = policy.feeDue > 0 && !policy.feePaid;

  const requestApply = (job: JobListItem) => {
    if (journeyJobId && job.id === journeyJobId) {
      toast.info('This is already your current job.');
      return;
    }
    if (journeyJobId && job.id !== journeyJobId) {
      if (!switchAllowed) {
        toast.error(policy.reason || 'Job changes are turned off');
        return;
      }
      setPendingTarget(job);
      if (needsFee) {
        setFeeOpen(true);
        return;
      }
      if (!pickingReplacement) {
        setChangeOpen(true);
        return;
      }
    }
    void applyJob(job, Boolean(journeyJobId && job.id !== journeyJobId));
  };

  useEffect(() => {
    if (loading || journeyJobId || autoApplyDone.current) return;
    const pending = getPendingJourneyJob();
    if (!pending) return;
    autoApplyDone.current = true;
    const match = jobs.find((job) => job.id === pending.jobId || job.slug === pending.slug);
    if (match) {
      void applyJob(match, false);
      return;
    }
    void (async () => {
      try {
        const { verification } = await applyToJobForJourney({
          jobId: pending.jobId,
          workerUserId,
          title: pending.title,
        });
        clearPendingJourneyJob();
        notifyJobSelected(workerUserId);
        toast.success('Application submitted. Continue to Test 1.');
        if (verification) onAdvanced(verification);
      } catch (err) {
        autoApplyDone.current = false;
        toast.error(err instanceof Error ? err.message : 'Could not apply to the job you selected');
      }
    })();
  }, [loading, journeyJobId, jobs, workerUserId, onAdvanced]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading jobs…
      </div>
    );
  }

  const emptyMessage = (() => {
    if (jobs.length === 0) {
      return 'No live job postings yet. New UAE openings will appear here.';
    }
    if (favouritesOnly) {
      return 'No favourite jobs yet. Turn off Favourites to see all live jobs, or tap the bookmark on a job to save it.';
    }
    return 'No matching jobs right now.';
  })();

  return (
    <div className="space-y-4">
      {journeyJobId && (
        <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium">Current job</p>
            <p className="text-sm text-muted-foreground">{currentTitle || 'Applied job is linked to your journey.'}</p>
          </div>
          {switchAllowed && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPendingTarget(null);
                setChangeOpen(true);
              }}
            >
              Change job
            </Button>
          )}
        </div>
      )}

      {pickingReplacement && (
        <p className="text-sm text-muted-foreground">
          Pick a new job and tap Apply. This job is saved. The new job becomes the only active one.
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          type="button"
          variant={favouritesOnly ? 'default' : 'outline'}
          className="h-11 shrink-0"
          onClick={() => setFavouritesOnly((v) => !v)}
        >
          <Bookmark className="mr-1.5 h-4 w-4" />
          Favourites{savedIds.size ? ` (${savedIds.size})` : ''}
        </Button>
      </div>

      {!country ? (
        <JobCountryGrid
          onSelect={(next) => {
            setCountry(next);
            setCategory(null);
          }}
        />
      ) : !listsJobsWithoutTrade(country) && !category ? (
        <>
          <button
            type="button"
            className="text-sm text-muted-foreground hover:text-foreground"
            onClick={() => {
              setCountry(null);
              setCategory(null);
            }}
          >
            ← All countries
          </button>
          <JobTradeGrid
            onSelect={(job) => {
              setCountry(country);
              setCategory(job);
            }}
          />
        </>
      ) : (
        <>
          <button
            type="button"
            className="text-sm text-muted-foreground hover:text-foreground"
            onClick={() => {
              if (listsJobsWithoutTrade(country)) {
                setCountry(null);
                setCategory(null);
                return;
              }
              setCategory(null);
            }}
          >
            {listsJobsWithoutTrade(country) ? '← All countries' : `← All jobs in ${country}`}
          </button>

          {visible.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-dashed border-border px-4 py-10 text-center">
              <p className="text-sm text-muted-foreground">{emptyMessage}</p>
              {favouritesOnly && jobs.length > 0 && (
                <Button type="button" variant="outline" onClick={() => setFavouritesOnly(false)}>
                  Show all jobs
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {visible.map((job) => {
                const isCurrent = job.id === journeyJobId;
                const applying = applyingId === job.id;
                return (
                  <JobResultCard
                    key={job.id}
                    job={job}
                    saved={savedIds.has(job.id)}
                    savePending={pendingSaveId === job.id}
                    onToggleSave={onToggleSave}
                    onOpen={() => navigate(journeyJobDetailPath(job.slug, journeyPath))}
                    onAction={() => requestApply(job)}
                    actionLabel={
                      applying
                        ? 'Applying…'
                        : isCurrent
                          ? 'Current job'
                          : journeyJobId && !switchAllowed
                            ? 'Already on a job'
                            : appliedIds.has(job.id)
                              ? switchAllowed
                                ? 'Switch to this job'
                                : 'Applied'
                              : 'Apply'
                    }
                    actionDisabled={applying || isCurrent || Boolean(journeyJobId && !isCurrent && !switchAllowed)}
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      <ChangeJobDialog
        open={changeOpen}
        currentJobTitle={currentTitle}
        nextJobTitle={pendingTarget?.title}
        onOpenChange={setChangeOpen}
        onConfirm={() => {
          if (!switchAllowed) {
            toast.error(policy.reason || 'This job cannot be changed');
            return;
          }
          if (needsFee) {
            setChangeOpen(false);
            setFeeOpen(true);
            return;
          }
          if (pendingTarget) {
            void applyJob(pendingTarget, true);
            setPendingTarget(null);
            return;
          }
          setPickingReplacement(true);
        }}
      />
      <JobChangeFeeDialog
        open={feeOpen}
        amount={policy.feeDue}
        workerUserId={workerUserId}
        onOpenChange={setFeeOpen}
        onPaid={() => {
          setFeeOpen(false);
          setPolicy((prev) => ({ ...prev, feePaid: true, canSwitch: true, reason: null }));
          if (pendingTarget) {
            void applyJob(pendingTarget, true);
            setPendingTarget(null);
          }
        }}
      />
    </div>
  );
}
