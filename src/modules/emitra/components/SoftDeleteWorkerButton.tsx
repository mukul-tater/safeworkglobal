import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { setEmitraWorkerArchived } from '@/lib/emitraWorkerArchive';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export default function SoftDeleteWorkerButton({ workerId, name, recordType = 'account', onRemoved }: {
  workerId: string; name: string; recordType?: 'account' | 'legacy'; onRemoved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      await setEmitraWorkerArchived(workerId, recordType, true);
    },
    onSuccess: async () => {
      setOpen(false);
      onRemoved();
      await queryClient.invalidateQueries({ queryKey: ['emitra-workers'] });
      toast.success('Worker removed from your list. Account and uploads are preserved.');
    },
  });
  return <>
    <Button size="sm" variant="outline" onClick={() => { mutation.reset(); setOpen(true); }} aria-label={`Delete ${name}`}>
      <Trash2 className="mr-1 h-4 w-4" /> Delete
    </Button>
    <AlertDialog open={open} onOpenChange={(next) => { if (!mutation.isPending) setOpen(next); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name} from your workers?</AlertDialogTitle>
          <AlertDialogDescription>
            This is a soft delete. The worker will disappear from your centre’s active list.
            Their account, applications and uploaded documents will not be deleted.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={mutation.isPending} onClick={(event) => { event.preventDefault(); mutation.mutate(); }}>
            {mutation.isPending ? 'Removing…' : 'Confirm soft delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}