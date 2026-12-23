import { ArrowDownUp, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { QueueAssignee, QueueSort, QueueSource } from './types';

type Props = {
  searchInput: string;
  onSearchChange: (value: string) => void;
  source: QueueSource;
  onSourceChange: (value: QueueSource) => void;
  assignee: QueueAssignee;
  onAssigneeChange: (value: QueueAssignee) => void;
  sort: QueueSort;
  onSortChange: (value: QueueSort) => void;
  overdueOnly: boolean;
  onOverdueChange: (value: boolean) => void;
  /** Null when the tab has no target time (no overdue filter). */
  targetLabel: string | null;
  submittedOnly: boolean;
  onClearSubmitted: () => void;
  onShowShortcuts: () => void;
};

export default function QueueToolbar({
  searchInput,
  onSearchChange,
  source,
  onSourceChange,
  assignee,
  onAssigneeChange,
  sort,
  onSortChange,
  overdueOnly,
  onOverdueChange,
  targetLabel,
  submittedOnly,
  onClearSubmitted,
  onShowShortcuts,
}: Props) {
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            className="pl-8"
            placeholder="Search worker name or phone"
            aria-label="Search worker name or phone"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
        <Select value={source} onValueChange={(v) => onSourceChange(v as QueueSource)}>
          <SelectTrigger className="w-[150px]" aria-label="Source">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All sources</SelectItem>
            <SelectItem value="organic">Organic</SelectItem>
            <SelectItem value="emitra">eMitra</SelectItem>
          </SelectContent>
        </Select>
        <Select value={assignee} onValueChange={(v) => onAssigneeChange(v as QueueAssignee)}>
          <SelectTrigger className="w-[160px]" aria-label="Assignee">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="anyone">Any assignee</SelectItem>
            <SelectItem value="me">Assigned to me</SelectItem>
            <SelectItem value="unassigned">Unassigned</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10"
          onClick={() => onSortChange(sort === 'oldest' ? 'newest' : 'oldest')}
          aria-label={`Sorted ${sort === 'oldest' ? 'oldest waiting first' : 'newest first'}; switch order`}
        >
          <ArrowDownUp className="mr-1 h-4 w-4" aria-hidden="true" />
          {sort === 'oldest' ? 'Oldest first' : 'Newest first'}
        </Button>
        {targetLabel ? (
          <div className="flex h-10 items-center gap-2 px-1">
            <Switch id="queue-overdue-only" checked={overdueOnly} onCheckedChange={onOverdueChange} />
            <Label htmlFor="queue-overdue-only" className="text-sm font-normal">
              Overdue only <span className="text-muted-foreground">(&gt; {targetLabel})</span>
            </Label>
          </div>
        ) : null}
        <Button type="button" variant="ghost" size="sm" className="h-10" onClick={onShowShortcuts}>
          Shortcuts <kbd className="ml-1 rounded border px-1 text-[10px]">?</kbd>
        </Button>
      </div>
      {submittedOnly ? (
        <Badge variant="secondary" className="gap-1 py-1 pl-2.5 pr-1 font-normal">
          Waiting for review only
          <button
            type="button"
            className="rounded-sm p-0.5 hover:bg-muted"
            onClick={onClearSubmitted}
            aria-label="Remove filter: waiting for review only"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </Badge>
      ) : null}
    </div>
  );
}
