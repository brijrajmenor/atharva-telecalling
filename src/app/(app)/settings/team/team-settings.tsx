"use client";

import { sendPasswordResetEmail } from "firebase/auth";
import { LoaderCircle, UserMinus, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable, type Column } from "@/components/app/data-table";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { Panel } from "@/components/app/panel";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMembers } from "@/hooks/use-members";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { teamMemberSchema } from "@/lib/domain/schemas";
import { ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, type HotelMember, type Role } from "@/lib/domain/types";
import { firebase } from "@/lib/firebase/client";
import { fmtDate } from "@/lib/format";

type Row = HotelMember & { id: string };

export function TeamSettings() {
  const { apiBase, member, can, hotel } = useHotel();
  const { members, loading } = useMembers();
  const admin = can("admin");
  const [busy, setBusy] = useState<string | null>(null);

  async function changeRole(m: Row, role: Role) {
    setBusy(m.id);
    try {
      await api(`${apiBase}/team/${m.id}`, { method: "PATCH", body: { role } });
      toast.success(`${m.displayName} is now ${ROLE_LABELS[role].toLowerCase()}.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const columns: Column<Row>[] = [
    {
      id: "name",
      header: "Name",
      primary: true,
      sortValue: (m) => m.displayName,
      cell: (m) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">
            {m.displayName}
            {m.id === member?.uid && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
          </span>
          <span className="truncate text-xs text-muted-foreground">{m.email}</span>
        </span>
      ),
    },
    {
      id: "role",
      header: "Role",
      sortValue: (m) => ROLES.indexOf(m.role),
      cell: (m) =>
        admin && m.id !== member?.uid ? (
          <Select value={m.role} onValueChange={(r) => void changeRole(m, r as Role)} disabled={busy === m.id}>
            <SelectTrigger className="h-8 w-44" aria-label={`Role for ${m.displayName}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          ROLE_LABELS[m.role]
        ),
    },
    { id: "added", header: "Added", hideBelow: "md", align: "right", sortValue: (m) => m.addedAt, cell: (m) => <span className="text-muted-foreground">{fmtDate(m.addedAt)}</span> },
    ...(admin
      ? [
          {
            id: "remove",
            header: <span className="sr-only">Remove</span>,
            align: "right" as const,
            cell: (m: Row) =>
              m.id === member?.uid ? null : (
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Remove ${m.displayName}`}>
                      <UserMinus aria-hidden />
                    </Button>
                  }
                  title={`Remove ${m.displayName}?`}
                  description={
                    <p>
                      They lose access to {hotel?.name ?? "this hotel"} immediately. Their sign-in stays, so you can add them again later. Leads assigned to them keep the
                      assignment until you change it.
                    </p>
                  }
                  confirmLabel="Remove from team"
                  destructive
                  onConfirm={async () => {
                    await api(`${apiBase}/team/${m.id}`, { method: "DELETE" });
                    toast.success(`${m.displayName} removed.`);
                  }}
                />
              ),
          },
        ]
      : []),
  ];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel flush title="Team" description="People who can sign in to this hotel." actions={admin && <AddMemberDialog />}>
        <DataTable caption="Team members" rows={members as Row[]} columns={columns} getRowId={(m) => m.id} loading={loading} />
      </Panel>
      <div className="space-y-6">
        <Panel title="Roles">
          <dl className="space-y-3">
            {ROLES.map((r) => (
              <div key={r}>
                <dt className="text-sm font-medium">{ROLE_LABELS[r]}</dt>
                <dd className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        {!admin && <Notice tone="info">Only admins can add or remove people.</Notice>}
      </div>
    </div>
  );
}

function AddMemberDialog() {
  const { apiBase } = useHotel();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { email, displayName: name, role };
    const parsed = teamMemberSchema.safeParse(body);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ created: boolean }>(`${apiBase}/team`, { method: "POST", body });
      if (res.created) {
        // New sign-in: Firebase emails them a link to choose their own password.
        try {
          await sendPasswordResetEmail(firebase().auth, parsed.data.email);
          toast.success(`${name} added. They'll get an email to set their password.`);
        } catch {
          toast.warning(`${name} added, but the password email couldn't be sent. Ask them to use "Forgot password" on the sign-in page.`);
        }
      } else {
        toast.success(`${name} added. They can sign in with their existing account.`);
      }
      setOpen(false);
      setEmail("");
      setName("");
      setRole("staff");
    } catch (err) {
      if (err instanceof ApiError && err.details?.fieldErrors) setErrors({ email: err.field("email"), displayName: err.field("displayName") });
      else setErrors({ email: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setErrors({}))}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlus aria-hidden /> Add person
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a team member</DialogTitle>
          <DialogDescription>New people get an email to set their own password. You never see or choose it.</DialogDescription>
        </DialogHeader>
        <form id="add-member" onSubmit={submit} noValidate className="space-y-4">
          <FormField label="Name" htmlFor="tm-name" error={errors.displayName}>
            <Input {...fieldAria("tm-name", errors.displayName)} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" />
          </FormField>
          <FormField label="Work email" htmlFor="tm-email" error={errors.email}>
            <Input {...fieldAria("tm-email", errors.email)} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </FormField>
          <FormField label="Role" htmlFor="tm-role" description={ROLE_DESCRIPTIONS[role]}>
            <Select value={role} onValueChange={(r) => setRole(r as Role)}>
              <SelectTrigger id="tm-role" className="w-full" aria-describedby="tm-role-help">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="add-member" disabled={saving} aria-busy={saving}>
            {saving && <LoaderCircle aria-hidden className="animate-spin" />}
            Add person
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
