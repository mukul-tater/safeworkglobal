import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Props = {
  page: number;
  pageSize: number;
  total: number | null;
  rowCount: number;
  hasNext: boolean;
  fetching?: boolean;
  onPageChange: (page: number) => void;
  noun?: string;
};

/** "Showing 26–50 of 312" with previous / next. Pages are zero-based. */
export default function AdminPagination({
  page,
  pageSize,
  total,
  rowCount,
  hasNext,
  fetching,
  onPageChange,
  noun = 'results',
}: Props) {
  const start = rowCount === 0 ? 0 : page * pageSize + 1;
  const end = page * pageSize + rowCount;
  const label =
    total == null
      ? rowCount === 0
        ? `No ${noun}`
        : `Showing ${start}–${end}`
      : total === 0
        ? `No ${noun}`
        : `Showing ${start}–${end} of ${total.toLocaleString('en-IN')}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-sm text-muted-foreground">
      <span aria-live="polite">
        {label}
        {fetching ? ' · loading…' : ''}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page === 0 || fetching}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasNext || fetching}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
