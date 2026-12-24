import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import DashboardLayout from '@/components/layout/DashboardLayout';
import PortalBreadcrumb from '@/components/PortalBreadcrumb';
import AddAdLeadDialog from '@/components/admin/AddAdLeadDialog';
import MarketingLeadsMatrixCard from '@/components/admin/MarketingLeadsMatrixCard';
import SiteTrafficCard from '@/components/admin/SiteTrafficCard';
import { Button } from '@/components/ui/button';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { getSiteVisitStats } from '@/lib/recordSiteVisit';
import { UserPlus } from 'lucide-react';

export default function AdminMarketing() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [matrixKey, setMatrixKey] = useState(0);
  const addOpen = searchParams.get('add') === 'lead';

  const traffic = useQuery({ queryKey: ['admin-site-visit-stats'], queryFn: getSiteVisitStats });

  const setAddOpen = (open: boolean) => {
    const params = new URLSearchParams(searchParams);
    if (open) params.set('add', 'lead');
    else params.delete('add');
    setSearchParams(params, { replace: true });
  };

  return (
    <DashboardLayout navGroups={adminNavGroups} portalLabel="Admin Panel" portalName="Admin Panel" profileMenuItems={adminProfileMenu}>
      <PortalBreadcrumb />
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">Marketing</h1>
          <p className="mt-1 text-sm text-muted-foreground">Ad and DM leads, campaign performance and site visitors.</p>
        </div>
        <Button className="h-11 gap-2 sm:h-10" onClick={() => setAddOpen(true)}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Add ad / DM lead
        </Button>
      </header>

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <MarketingLeadsMatrixCard key={matrixKey} />
        </div>
        <div className="min-w-0">
          {traffic.data ? (
            <SiteTrafficCard stats={traffic.data} />
          ) : (
            <p className="rounded-lg border p-4 text-sm text-muted-foreground">
              {traffic.isError ? "Visitor counts didn't load." : 'Loading visitors…'}
            </p>
          )}
        </div>
      </div>

      <AddAdLeadDialog open={addOpen} onOpenChange={setAddOpen} onLeadAdded={() => setMatrixKey((k) => k + 1)} />
    </DashboardLayout>
  );
}
