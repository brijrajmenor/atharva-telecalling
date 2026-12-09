"use client";

import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormField, fieldAria } from "@/components/app/form-field";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { leadCreateSchema } from "@/lib/domain/schemas";
import { LEAD_STATUS_LABELS, OPEN_LEAD_STATUSES, type Lead, type LeadStatus } from "@/lib/domain/types";

type Errors = Partial<Record<"customerName" | "phone" | "customerComments", string>>;

/** Manual lead — e.g. a guest who rang the hotel back after an AI call. */
export function NewLeadDialog({ trigger }: { trigger: React.ReactNode }) {
  const router = useRouter();
  const { apiBase } = useHotel();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<LeadStatus>("new");
  const [comments, setComments] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  function reset() {
    setName("");
    setPhone("");
    setStatus("new");
    setComments("");
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { customerName: name, phone, status, customerComments: comments };
    const parsed = leadCreateSchema.safeParse(body);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Errors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const lead = await api<Lead>(`${apiBase}/leads`, { method: "POST", body });
      toast.success("Lead added.");
      setOpen(false);
      reset();
      router.push(`/leads/${lead.id}`);
    } catch (err) {
      if (err instanceof ApiError && (err.field("phone") || err.field("customerName"))) {
        setErrors({ phone: err.field("phone"), customerName: err.field("customerName") });
      } else toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a lead</DialogTitle>
          <DialogDescription>For guests who reached you another way, such as calling the hotel back.</DialogDescription>
        </DialogHeader>
        <form id="new-lead" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <FormField label="Guest name" htmlFor="lead-name" error={errors.customerName}>
            <Input {...fieldAria("lead-name", errors.customerName)} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </FormField>
          <FormField label="Mobile number" htmlFor="lead-phone" error={errors.phone}>
            <Input
              {...fieldAria("lead-phone", errors.phone)}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="98765 43210"
              autoComplete="off"
            />
          </FormField>
          <FormField label="Status" htmlFor="lead-status" className="sm:col-span-2">
            <Select value={status} onValueChange={(v) => setStatus(v as LeadStatus)}>
              <SelectTrigger id="lead-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OPEN_LEAD_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {LEAD_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="What did the guest ask for?" htmlFor="lead-comments" optional className="sm:col-span-2" error={errors.customerComments}>
            <Textarea id="lead-comments" value={comments} onChange={(e) => setComments(e.target.value)} rows={3} maxLength={2000} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="new-lead" disabled={saving} aria-busy={saving}>
            {saving && <LoaderCircle aria-hidden className="animate-spin" />}
            Add lead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
