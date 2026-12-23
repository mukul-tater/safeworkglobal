import { useState } from 'react';
import { Download, Loader2, UserMinus, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import type { AdminTeamMember } from '@/lib/adminConsole';

type Props = {
  pageCount: number;
  selectedCount: number;
  onSelectAll: (checked: boolean) => void;
  team: AdminTeamMember[];
  meId: string | null;
  busy: boolean;
  onAssign: (adminId: string | null) => void;
  onExport: () => void;
};

/** Select-all for the page and bulk actions. Approvals are never bulk. */
export default function QueueBulkBar({ pageCount, selectedCount, onSelectAll, team, meId, busy, onAssign, onExport }: Props) {
  const [pickerValue, setPickerValue] = useState('');
  const allChecked = pageCount > 0 && selectedCount === pageCount;
  const someChecked = selectedCount > 0 && !allChecked;
  const none = selectedCount === 0;

  return (
    <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background/95 p-2 backdrop-blur">
      <label className="flex items-center gap-2 px-1 text-sm">
        <Checkbox
          checked={allChecked ? true : someChecked ? 'indeterminate' : false}
          disabled={pageCount === 0}
          onCheckedChange={(v) => onSelectAll(v === true)}
          aria-label="Select all on this page"
        />
        {none ? 'Select all on this page' : `${selectedCount} selected`}
      </label>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {busy ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Working" /> : null}
        <Button type="button" size="sm" variant="outline" disabled={none || busy || !meId} onClick={() => onAssign(meId)}>
          <UserPlus className="mr-1 h-4 w-4" aria-hidden="true" />
          Assign to me
        </Button>
        <Select
          value={pickerValue}
          onValueChange={(v) => {
            setPickerValue('');
            onAssign(v);
          }}
          disabled={none || busy || team.length === 0}
        >
          <SelectTrigger className="h-9 w-[170px]" aria-label="Assign to an admin">
            <SelectValue placeholder="Assign to…" />
          </SelectTrigger>
          <SelectContent>
            {team.map((m) => (
              <SelectItem key={m.user_id} value={m.user_id}>
                {m.full_name || m.email || m.user_id.slice(0, 8)}
                {m.user_id === meId ? ' (me)' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" size="sm" variant="outline" disabled={none || busy} onClick={() => onAssign(null)}>
          <UserMinus className="mr-1 h-4 w-4" aria-hidden="true" />
          Unassign
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={none} onClick={onExport}>
          <Download className="mr-1 h-4 w-4" aria-hidden="true" />
          Export CSV
        </Button>
      </div>
    </div>
  );
}
