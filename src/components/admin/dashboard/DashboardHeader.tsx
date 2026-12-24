import { ChevronDown, Download, Plus, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { PERIOD_OPTIONS, formatAgo, type DashboardPeriod } from './format';

type Props = {
  period: DashboardPeriod;
  onPeriodChange: (period: DashboardPeriod) => void;
  updatedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
  onExport: () => void;
  canExport: boolean;
  newItems: { label: string; href: string }[];
  now: number;
};

export default function DashboardHeader({
  period, onPeriodChange, updatedAt, refreshing, onRefresh, onExport, canExport, newItems, now,
}: Props) {
  return (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold md:text-3xl">Operations</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground" aria-live="polite">
          <span>{updatedAt ? `Updated ${formatAgo(new Date(updatedAt).toISOString(), now)}` : 'Loading…'}</span>
          <span aria-hidden="true">·</span>
          <Button
            variant="link"
            size="sm"
            className="h-11 gap-1 px-1 sm:h-auto"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} aria-hidden="true" />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          value={period}
          onValueChange={(v) => v && onPeriodChange(v as DashboardPeriod)}
          aria-label="Period"
          className="rounded-md border p-0.5"
        >
          {PERIOD_OPTIONS.map((o) => (
            <ToggleGroupItem key={o.value} value={o.value} className="h-11 px-3 text-sm sm:h-9">
              {o.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button variant="outline" className="h-11 gap-2 sm:h-9" onClick={onExport} disabled={!canExport}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Export
        </Button>
        {newItems.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-11 gap-1 sm:h-9">
                <Plus className="h-4 w-4" aria-hidden="true" />
                New
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {newItems.map((item) => (
                <DropdownMenuItem key={item.href} asChild className="min-h-11 sm:min-h-0">
                  <Link to={item.href}>{item.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
}
