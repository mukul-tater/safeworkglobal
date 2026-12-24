import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard, TrendingUp, Users, CreditCard, Plane, Shield,
  BarChart3, AlertTriangle, Mail, Store, HardHat, Building2, FileText, Briefcase, UserCog,
  MessageSquare, ShieldAlert, IndianRupee,
  ClipboardCheck, Wallet, BarChartBig, Network, BookOpen, PlusCircle, MapPin, Video, Wrench,
  Banknote, ListChecks, Languages, Megaphone, HandCoins, LifeBuoy, ClipboardList,
  UsersRound, History,
} from "lucide-react";
import type { NavGroup, NavItem } from "@/components/layout/DashboardSidebar";
import { hasAdminScope, loadDashboardSummary, loadMyAdminScopes } from "@/lib/adminConsole";
import type { AdminQueueKey, AdminScope } from "@/lib/adminQueues";

export type AdminNavItem = NavItem & {
  /** Hidden from admins whose scopes don't cover it (super sees everything). */
  scope?: AdminScope;
  /** Dashboard summary queues whose counts are summed into the item's badge. */
  countKeys?: AdminQueueKey[];
};

export type AdminNavGroup = Omit<NavGroup, "items"> & { items: AdminNavItem[] };

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: "Home",
    defaultOpen: true,
    items: [
      { path: "/admin/dashboard", icon: LayoutDashboard, label: "Dashboard" },
      { path: "/admin/reports", icon: BarChart3, label: "Reports" },
      { path: "/admin/investor-dashboard", icon: TrendingUp, label: "Investor view" },
      { path: "/admin/marketing", icon: Megaphone, label: "Marketing" },
    ],
  },
  {
    label: "Worker pipeline",
    defaultOpen: true,
    items: [
      {
        path: "/admin/journey-ops",
        icon: ClipboardCheck,
        label: "Work queue",
        scope: "operations",
        countKeys: ["kyc", "interview", "payment", "medical", "bond"],
      },
      { path: "/admin/interviews", icon: Video, label: "Interviews", scope: "operations" },
      { path: "/admin/trade-test-allocations", icon: MapPin, label: "Assign trade test", scope: "operations" },
      { path: "/admin/trade-tests", icon: Wrench, label: "Conduct trade tests", scope: "operations" },
      { path: "/admin/partners-v2?type=SSVN", icon: Store, label: "Trade test partners", scope: "operations" },
      { path: "/admin/workers", icon: HardHat, label: "All workers", scope: "operations" },
    ],
  },
  {
    label: "Partners",
    defaultOpen: true,
    items: [
      { path: "/admin/partners", icon: Store, label: "eMitra partners", scope: "operations", countKeys: ["partners"] },
      { path: "/admin/partner-workers", icon: UserCog, label: "eMitra workers", scope: "operations" },
      { path: "/admin/emitra/worker-review", icon: ClipboardCheck, label: "eMitra worker review", scope: "operations" },
      { path: "/admin/lsps", icon: Network, label: "Rajasthan LSPs", scope: "operations" },
      { path: "/admin/lsp-portal", icon: Wallet, label: "LSP portal & payouts", scope: "operations" },
      { path: "/admin/lsp-weekly-report", icon: BarChartBig, label: "LSP weekly report", scope: "operations" },
      { path: "/admin/lsp-docs", icon: BookOpen, label: "LSP developer guide", scope: "operations" },
      { path: "/admin/partner-rewards", icon: IndianRupee, label: "Partner rewards", scope: "finance" },
      { path: "/admin/partner-payouts", icon: HandCoins, label: "Partner payouts", scope: "finance" },
      { path: "/admin/emitra/withdrawals", icon: Wallet, label: "Withdrawals", scope: "finance", countKeys: ["withdrawals"] },
      { path: "/admin/emitra/analytics", icon: BarChartBig, label: "eMitra analytics", scope: "operations" },
      { path: "/admin/partner-tickets", icon: LifeBuoy, label: "Partner tickets", scope: "operations" },
    ],
  },
  {
    label: "Jobs & employers",
    defaultOpen: true,
    items: [
      { path: "/admin/jobs", icon: Briefcase, label: "All jobs", scope: "content", countKeys: ["jobs"] },
      { path: "/admin/post-job", icon: PlusCircle, label: "Post a job", scope: "content" },
      { path: "/admin/applications", icon: FileText, label: "Applications", scope: "operations" },
      { path: "/admin/employers", icon: Building2, label: "Employers", scope: "operations" },
      { path: "/admin/employer-access", icon: Shield, label: "Employer access", scope: "operations" },
    ],
  },
  {
    label: "People & records",
    items: [
      { path: "/admin/users", icon: Users, label: "All users" },
      { path: "/admin/id-verification", icon: CreditCard, label: "ID verification", scope: "operations" },
      { path: "/admin/ecr-management", icon: Plane, label: "ECR", scope: "operations" },
      { path: "/admin/compliance", icon: ClipboardList, label: "Compliance", scope: "operations" },
    ],
  },
  {
    label: "Trust & support",
    items: [
      { path: "/admin/disputes", icon: AlertTriangle, label: "Disputes", scope: "support", countKeys: ["disputes"] },
      { path: "/admin/content-moderation", icon: ShieldAlert, label: "Content moderation", scope: "support" },
      { path: "/admin/messages", icon: MessageSquare, label: "Messages", scope: "support" },
      { path: "/admin/contact-submissions", icon: Mail, label: "Contact submissions", scope: "support", countKeys: ["contacts"] },
      { path: "/admin/privacy-requests", icon: Shield, label: "Privacy requests", scope: "support" },
    ],
  },
  {
    label: "Configuration",
    items: [
      // Visible to every admin: the page is read-only without the finance scope.
      { path: "/admin/payment-settings", icon: Banknote, label: "Fees & payments" },
      { path: "/admin/journey-rules", icon: ListChecks, label: "Journey rules", scope: "operations" },
      { path: "/admin/site-content", icon: Languages, label: "Site content", scope: "content" },
      { path: "/admin/quiz-cms", icon: BookOpen, label: "Quiz CMS", scope: "content" },
      { path: "/admin/team", icon: UsersRound, label: "Admin team" },
      { path: "/admin/audit-log", icon: History, label: "Audit log" },
    ],
  },
];

export const adminProfileMenu = [
  { label: "Dashboard", icon: LayoutDashboard, path: "/admin/dashboard" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Admin nav with scope filtering and live queue counts. Only queries when
 * `enabled`, so other portals that share DashboardLayout never call admin RPCs.
 */
export function useAdminNavGroups(enabled: boolean): AdminNavGroup[] {
  const scopesQuery = useQuery({
    // Same key and loader as useAdminScopes, so the cache is shared.
    queryKey: ["admin-my-scopes"],
    queryFn: loadMyAdminScopes,
    staleTime: 5 * 60_000,
    enabled,
  });
  const summaryQuery = useQuery({
    queryKey: ["admin-nav-summary"],
    queryFn: () => {
      const to = new Date();
      return loadDashboardSummary(new Date(to.getTime() - DAY_MS), to);
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    enabled,
  });

  const scopes = scopesQuery.data;
  const queues = summaryQuery.data?.queues;

  return useMemo(() => {
    if (!enabled) return adminNavGroups;
    return adminNavGroups
      .map((group) => ({
        ...group,
        items: group.items
          // While scopes load (or fail to load), show everything; the server still enforces.
          .filter((item) => !item.scope || !scopes || hasAdminScope(scopes, item.scope))
          .map((item) => {
            if (!item.countKeys || !queues) return item;
            let total = 0;
            let known = false;
            for (const key of item.countKeys) {
              const count = queues[key]?.count;
              if (typeof count === "number") {
                total += count;
                known = true;
              }
            }
            return known ? { ...item, count: total } : item;
          }),
      }))
      .filter((group) => group.items.length > 0);
  }, [enabled, scopes, queues]);
}
