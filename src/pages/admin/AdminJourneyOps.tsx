import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { listInterviewers, scheduleWorkerInterview } from '@/modules/worker-verification/services/verificationService';
import AdminJobSwitchPanel from '@/pages/admin/AdminJobSwitchPanel';
import AdminPagination from '@/components/admin/AdminPagination';
import { useAdminPagedList } from '@/hooks/useAdminPagedList';
import { ADMIN_QUEUES, formatTarget } from '@/lib/adminQueues';
import { assignQueueItems, loadAdminTeam, type AdminTeamMember } from '@/lib/adminConsole';
import BondTemplateCard from '@/components/admin/queue/BondTemplateCard';
import InterviewConfirmDialog from '@/components/admin/queue/InterviewConfirmDialog';
import QueueBulkBar from '@/components/admin/queue/QueueBulkBar';
import QueueRowActions from '@/components/admin/queue/QueueRowActions';
import QueueRowCard from '@/components/admin/queue/QueueRowCard';
import QueueToolbar from '@/components/admin/queue/QueueToolbar';
import ShortcutsHelp from '@/components/admin/queue/ShortcutsHelp';
import { CANDIDATE_CAP, exportQueueCsv, fetchQueuePage } from '@/components/admin/queue/queueData';
import {
  SUBMITTED_FILTER_TABS,
  TABS,
  isOpsTab,
  type Interviewer,
  type OpsTab,
  type PendingInterview,
  type QueueAssignee,
  type QueueFilters,
  type QueueRow,
  type QueueSort,
  type QueueSource,
} from '@/components/admin/queue/types';

const REFRESH_MS = 60_000;
const TYPING_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="combobox"], [role="listbox"], [role="menu"], [role="option"]';

export default function AdminJourneyOps() {
  const { user } = useAuth();
  const meId = user?.id ?? null;
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: OpsTab = isOpsTab(tabParam) ? tabParam : 'kyc';
  const submittedOnly = searchParams.get('filter') === 'submitted' && SUBMITTED_FILTER_TABS.includes(tab);
  const setTab = (next: OpsTab) => setSearchParams({ tab: next }, { replace: true });
  const clearSubmitted = () => setSearchParams({ tab }, { replace: true });

  const [source, setSource] = useState<QueueSource>('all');
  const [assignee, setAssignee] = useState<QueueAssignee>('anyone');
  const [sort, setSort] = useState<QueueSort>('oldest');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const targetHours = ADMIN_QUEUES.find((q) => q.key === tab)?.targetHours ?? null;
  const filters: QueueFilters = {
    tab,
    submittedOnly,
    source,
    assignee,
    sort,
    overdueOnly: overdueOnly && targetHours != null,
    targetHours,
    meId,
  };

  const cappedRef = useRef(false);
  const list = useAdminPagedList<QueueRow>({
    key: 'journey-ops-queue',
    pageSize: 25,
    filters: [tab, submittedOnly, source, assignee, sort, filters.overdueOnly, meId],
    fetchPage: async (args) => {
      const page = await fetchQueuePage(filters, args);
      cappedRef.current = page.capped;
      return { rows: page.rows, total: page.total };
    },
  });
  const rows = list.rows;
  const reloadRef = useRef(list.reload);
  reloadRef.current = list.reload;
  const reload = useCallback(() => reloadRef.current(), []);

  const [actingId, setActingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, Record<string, string>>>({});
  const [interviewers, setInterviewers] = useState<Interviewer[]>([]);
  const [pendingInterview, setPendingInterview] = useState<PendingInterview | null>(null);
  const [team, setTeam] = useState<AdminTeamMember[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement>(null);

  const setField = useCallback(
    (id: string, key: string, value: string) =>
      setForm((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [key]: value } })),
    [],
  );

  // Keep the selection across refetches for ids that are still on the page.
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const present = new Set(rows.map((r) => r.id));
      const next = new Set([...prev].filter((id) => present.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [rows]);

  useEffect(() => {
    if (list.error) toast.error(list.error.message || 'Failed to load workers');
  }, [list.error]);

  // Live-ish updates: every 60 s while the browser tab is visible, and on window focus.
  const actingRef = useRef(false);
  actingRef.current = actingId !== null || bulkBusy;
  useEffect(() => {
    const refresh = () => {
      setNow(Date.now());
      if (document.visibilityState === 'visible' && !actingRef.current) void reload();
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [reload]);

  useEffect(() => {
    setNow(Date.now());
  }, [rows]);

  useEffect(() => {
    loadAdminTeam()
      .then(setTeam)
      .catch(() => setTeam([]));
  }, []);

  useEffect(() => {
    if (tab !== 'interview') return;
    const self: Interviewer | null = user
      ? {
          user_id: user.id,
          full_name: (user.user_metadata?.full_name as string) || null,
          email: user.email ?? null,
          isAdmin: true,
        }
      : null;
    listInterviewers()
      .then((found) => {
        setInterviewers(self && !found.some((i) => i.user_id === self.user_id) ? [...found, self] : found);
      })
      .catch(() => setInterviewers(self ? [self] : []));
  }, [tab, user]);

  const teamNames = useMemo(
    () => new Map(team.map((m) => [m.user_id, m.full_name || m.email || 'Admin'])),
    [team],
  );
  const assigneeName = useCallback(
    (id: string | null | undefined) => {
      if (!id) return '';
      if (id === meId) return `${teamNames.get(id) || 'Admin'} (me)`;
      return teamNames.get(id) || `Admin ${id.slice(0, 8)}`;
    },
    [teamNames, meId],
  );

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setActingId(id);
    try {
      await fn();
      toast.success(ok);
      await reload();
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

  const toggleRow = useCallback((id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const selectAll = (checked: boolean) => setSelected(checked ? new Set(rows.map((r) => r.id)) : new Set());

  const assignSelected = async (adminId: string | null) => {
    const ids = rows.filter((r) => selected.has(r.id)).map((r) => r.id);
    if (!ids.length) return;
    setBulkBusy(true);
    try {
      const count = await assignQueueItems(ids, adminId);
      toast.success(
        adminId
          ? `${count} item${count === 1 ? '' : 's'} assigned to ${assigneeName(adminId)}`
          : `${count} item${count === 1 ? '' : 's'} unassigned`,
      );
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change the assignment');
    } finally {
      setBulkBusy(false);
    }
  };

  const exportSelected = () => {
    const chosen = rows.filter((r) => selected.has(r.id));
    if (chosen.length) exportQueueCsv(chosen, assigneeName, tab);
  };

  // J / K / X / ? — scoped to this page's container, ignored while typing.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.isContentEditable || target.closest(TYPING_SELECTOR)) return;
    const cards = Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-queue-row]') ?? []);
    const current = target.closest<HTMLElement>('[data-queue-row]');
    const index = current ? cards.indexOf(current) : -1;
    const focusCard = (i: number) => {
      const card = cards[i];
      if (!card) return;
      card.focus();
      card.scrollIntoView({ block: 'nearest' });
    };
    const key = e.key.toLowerCase();
    if (key === 'j') {
      e.preventDefault();
      focusCard(index < 0 ? 0 : Math.min(index + 1, cards.length - 1));
    } else if (key === 'k') {
      e.preventDefault();
      focusCard(index < 0 ? 0 : Math.max(index - 1, 0));
    } else if (key === 'x' && current?.dataset.queueId) {
      e.preventDefault();
      const id = current.dataset.queueId;
      toggleRow(id, !selected.has(id));
    } else if (e.key === '?') {
      e.preventDefault();
      setHelpOpen(true);
    }
  };

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin Panel"
      portalName="Admin Panel"
      profileMenuItems={adminProfileMenu}
    >
      <div ref={containerRef} tabIndex={-1} onKeyDown={onKeyDown} className="outline-none">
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

        {tab === 'bond' && <BondTemplateCard />}

        <QueueToolbar
          searchInput={list.searchInput}
          onSearchChange={list.setSearchInput}
          source={source}
          onSourceChange={setSource}
          assignee={assignee}
          onAssigneeChange={setAssignee}
          sort={sort}
          onSortChange={setSort}
          overdueOnly={filters.overdueOnly}
          onOverdueChange={setOverdueOnly}
          targetLabel={targetHours != null ? formatTarget(targetHours) : null}
          submittedOnly={submittedOnly}
          onClearSubmitted={clearSubmitted}
          onShowShortcuts={() => setHelpOpen(true)}
        />

        <QueueBulkBar
          pageCount={rows.length}
          selectedCount={selected.size}
          onSelectAll={selectAll}
          team={team}
          meId={meId}
          busy={bulkBusy}
          onAssign={(adminId) => void assignSelected(adminId)}
          onExport={exportSelected}
        />

        {cappedRef.current && !list.loading ? (
          <p className="mb-2 text-xs text-amber-700">
            Showing the first {CANDIDATE_CAP.toLocaleString('en-IN')} matching workers. Narrow the search to see the rest.
          </p>
        ) : null}

        {list.loading ? (
          <div className="py-16 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div>
        ) : rows.length === 0 ? (
          <Card className="p-10 text-center text-muted-foreground">
            {list.error ? 'Could not load workers. Try again.' : 'No workers in this step right now.'}
          </Card>
        ) : (
          <div className="space-y-3">
            {rows.map((r, index) => (
              <QueueRowCard
                key={r.id}
                row={r}
                index={index}
                selected={selected.has(r.id)}
                onToggle={toggleRow}
                assigneeName={r.assignee_id ? assigneeName(r.assignee_id) : null}
                targetHours={targetHours}
                now={now}
              >
                <QueueRowActions
                  tab={tab}
                  r={r}
                  busy={actingId === r.user_id}
                  rowForm={form[r.user_id]}
                  setField={setField}
                  run={run}
                  onChanged={reload}
                  interviewers={interviewers}
                  userId={user?.id}
                  onScheduleInterview={setPendingInterview}
                />
              </QueueRowCard>
            ))}
          </div>
        )}

        <AdminPagination
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          rowCount={rows.length}
          hasNext={list.hasNext}
          fetching={list.fetching}
          onPageChange={list.setPage}
          noun="workers"
        />
      </div>

      <InterviewConfirmDialog
        pendingInterview={pendingInterview}
        onCancel={() => setPendingInterview(null)}
        onConfirm={confirmPendingInterview}
      />
      <ShortcutsHelp open={helpOpen} onOpenChange={setHelpOpen} />
    </DashboardLayout>
  );
}
