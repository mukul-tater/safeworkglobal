import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Trash2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { adminNavGroups, adminProfileMenu } from '@/config/adminNav';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminScopes } from '@/hooks/useAdminScopes';
import {
  ADMIN_SCOPE_LABELS,
  grantAdmin,
  loadAdminTeam,
  revokeAdmin,
  setAdminScopes,
  type AdminTeamMember,
} from '@/lib/adminConsole';
import type { AdminScope } from '@/lib/adminQueues';

const SCOPE_ORDER: AdminScope[] = ['super', 'operations', 'finance', 'support', 'content'];
const TEAM_KEY = ['admin-team'];

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function ScopeChips({ scopes }: { scopes: AdminScope[] }) {
  // An admin with no scope row is treated as super by the server.
  const shown = scopes.length === 0 ? (['super'] as AdminScope[]) : scopes;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((scope) => (
        <Badge key={scope} variant={scope === 'super' ? 'default' : 'secondary'} className="font-normal">
          {ADMIN_SCOPE_LABELS[scope]?.label ?? scope}
        </Badge>
      ))}
    </div>
  );
}

function ScopeCheckboxes({
  value,
  onChange,
  idPrefix,
}: {
  value: AdminScope[];
  onChange: (next: AdminScope[]) => void;
  idPrefix: string;
}) {
  return (
    <div className="space-y-3">
      {SCOPE_ORDER.map((scope) => {
        const id = `${idPrefix}-${scope}`;
        const checked = value.includes(scope);
        return (
          <div key={scope} className="flex items-start gap-3">
            <Checkbox
              id={id}
              checked={checked}
              onCheckedChange={(next) =>
                onChange(next === true ? [...value, scope] : value.filter((s) => s !== scope))
              }
            />
            <Label htmlFor={id} className="cursor-pointer font-normal leading-snug">
              <span className="block font-medium">{ADMIN_SCOPE_LABELS[scope].label}</span>
              <span className="block text-xs text-muted-foreground">{ADMIN_SCOPE_LABELS[scope].detail}</span>
            </Label>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminTeam() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { can, loading: scopesLoading } = useAdminScopes();
  const isSuper = can('super');

  const team = useQuery({ queryKey: TEAM_KEY, queryFn: loadAdminTeam });

  const [addOpen, setAddOpen] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addScopes, setAddScopes] = useState<AdminScope[]>(['operations']);

  const [editing, setEditing] = useState<AdminTeamMember | null>(null);
  const [editScopes, setEditScopes] = useState<AdminScope[]>([]);

  const [removing, setRemoving] = useState<AdminTeamMember | null>(null);
  const [removeReason, setRemoveReason] = useState('');

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: TEAM_KEY });
    void queryClient.invalidateQueries({ queryKey: ['admin-my-scopes'] });
  };

  const addMutation = useMutation({
    mutationFn: () => grantAdmin(addEmail.trim().toLowerCase(), addScopes),
    onSuccess: () => {
      toast.success(`${addEmail.trim()} is now an admin`);
      setAddOpen(false);
      setAddEmail('');
      setAddScopes(['operations']);
      refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const editMutation = useMutation({
    mutationFn: (userId: string) => setAdminScopes(userId, editScopes),
    onSuccess: () => {
      toast.success('Roles updated');
      setEditing(null);
      refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => revokeAdmin(userId, removeReason.trim() || undefined),
    onSuccess: () => {
      toast.success('Admin access removed');
      setRemoving(null);
      setRemoveReason('');
      refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const members = team.data ?? [];

  return (
    <DashboardLayout
      navGroups={adminNavGroups}
      portalLabel="Admin Panel"
      portalName="Admin Panel"
      profileMenuItems={adminProfileMenu}
    >
      <div className="max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="mb-2 text-2xl font-bold">Admin team</h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Who can use the admin console and what they can change. Roles limit what each admin can do; the
              server enforces them.
            </p>
          </div>
          {isSuper && (
            <Button onClick={() => setAddOpen(true)}>
              <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
              Add admin
            </Button>
          )}
        </div>

        {!isSuper && !scopesLoading && (
          <Alert>
            <AlertDescription>
              Read only. Only super admins can add admins, change roles or remove access.
            </AlertDescription>
          </Alert>
        )}

        <Card>
          <CardContent className="p-0">
            {team.isLoading ? (
              <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading admins…
              </div>
            ) : team.error ? (
              <p className="p-6 text-sm text-destructive">{errorMessage(team.error)}</p>
            ) : members.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No admins found.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Roles</TableHead>
                    <TableHead>Granted</TableHead>
                    <TableHead>Last sign-in</TableHead>
                    {isSuper && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((member) => {
                    const isSelf = member.user_id === user?.id;
                    return (
                      <TableRow key={member.user_id}>
                        <TableCell className="font-medium">
                          {member.full_name || '—'}
                          {isSelf && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}
                        </TableCell>
                        <TableCell className="break-all">{member.email || '—'}</TableCell>
                        <TableCell>
                          <ScopeChips scopes={member.scopes ?? []} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{formatDate(member.granted_at)}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{formatDate(member.last_sign_in_at)}</TableCell>
                        {isSuper && (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditing(member);
                                  setEditScopes(member.scopes?.length ? member.scopes : ['super']);
                                }}
                              >
                                <Pencil className="mr-1 h-4 w-4" aria-hidden="true" />
                                Edit roles
                              </Button>
                              {!isSelf && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  onClick={() => {
                                    setRemoving(member);
                                    setRemoveReason('');
                                  }}
                                >
                                  <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
                                  Remove
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={addOpen} onOpenChange={(next) => !addMutation.isPending && setAddOpen(next)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add admin</DialogTitle>
            <DialogDescription>
              The person must already have a SafeWork Global account with a confirmed email. Ask them to sign up
              and confirm their email first, then add them here.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              addMutation.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="add-admin-email">Email</Label>
              <Input
                id="add-admin-email"
                type="email"
                required
                value={addEmail}
                onChange={(event) => setAddEmail(event.target.value)}
                placeholder="name@safeworkglobal.com"
              />
            </div>
            <div className="space-y-2">
              <Label>Roles</Label>
              <ScopeCheckboxes value={addScopes} onChange={setAddScopes} idPrefix="add-scope" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)} disabled={addMutation.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={addMutation.isPending || !addEmail.trim() || addScopes.length === 0}>
                {addMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                Add admin
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(next) => !next && !editMutation.isPending && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit roles</DialogTitle>
            <DialogDescription>{editing?.full_name || editing?.email}</DialogDescription>
          </DialogHeader>
          <ScopeCheckboxes value={editScopes} onChange={setEditScopes} idPrefix="edit-scope" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={editMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => editing && editMutation.mutate(editing.user_id)}
              disabled={editMutation.isPending || editScopes.length === 0}
            >
              {editMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Save roles
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!removing}
        onOpenChange={(next) => !next && !removeMutation.isPending && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove admin access</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.full_name || removing?.email} will lose access to the admin console. Their account
              itself is not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="remove-admin-reason">Reason (optional)</Label>
            <Textarea
              id="remove-admin-reason"
              rows={3}
              value={removeReason}
              onChange={(event) => setRemoveReason(event.target.value)}
              placeholder="Shown in the audit log"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeMutation.isPending}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={removeMutation.isPending}
              onClick={() => removing && removeMutation.mutate(removing.user_id)}
            >
              {removeMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Remove access
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
