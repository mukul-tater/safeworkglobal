import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { VERIFICATION_STAGE_LABELS, type VerificationStage } from '@/modules/worker-verification/constants';
import type { PendingInterview } from './types';

export default function InterviewConfirmDialog({
  pendingInterview,
  onCancel,
  onConfirm,
}: {
  pendingInterview: PendingInterview | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
  <AlertDialog
    open={!!pendingInterview}
    onOpenChange={(open) => {
      if (!open) onCancel();
    }}
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {pendingInterview?.rewind
            ? 'Send this worker back to interview?'
            : 'Schedule interview?'}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {pendingInterview?.rewind ? (
            <>
              {pendingInterview.name} already completed the interview
              {pendingInterview.stage
                ? ` and is currently on ${
                    VERIFICATION_STAGE_LABELS[pendingInterview.stage as VerificationStage] ||
                    pendingInterview.stage
                  }`
                : ''}
              . Scheduling a new one will send them back to the video interview step. Later
              payment / trade test records are kept only if you confirm this rewind.
            </>
          ) : (
            <>
              Schedule a video interview for {pendingInterview?.name}? Cancel if you clicked
              this by mistake — nothing is saved until you confirm.
            </>
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          className={pendingInterview?.rewind ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}
          onClick={onConfirm}
        >
          {pendingInterview?.rewind ? 'Yes, rewind to interview' : 'Schedule interview'}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
  );
}
