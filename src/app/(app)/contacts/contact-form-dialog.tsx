"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormField, fieldAria } from "@/components/app/form-field";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { contactInputSchema, type ContactInput } from "@/lib/domain/schemas";
import {
  CONSENT_LABELS,
  CONSENT_STATUSES,
  CONTACT_SOURCES,
  CONTACT_SOURCE_LABELS,
  DND_LABELS,
  DND_STATUSES,
  SARVAM_LANGUAGES,
  type Contact,
} from "@/lib/domain/types";
import { formatPhone } from "@/lib/phone";

const NO_LANGUAGE = "__none";

function fromContact(c?: Contact): ContactInput {
  return {
    fullName: c?.fullName ?? "",
    phone: c ? formatPhone(c.phone) : "",
    email: c?.email ?? "",
    preferredLanguage: c?.preferredLanguage,
    previousEnquiry: c?.previousEnquiry ?? "",
    source: c?.source ?? "website_enquiry",
    consentStatus: c?.consent.status ?? "unknown",
    consentMethod: c?.consent.method ?? "",
    dndStatus: c?.dndStatus ?? "not_checked",
    notes: c?.notes ?? "",
  };
}

/** Add or edit one guest. Consent must be recorded explicitly; it defaults to "Not recorded". */
export function ContactFormDialog({ contact, trigger }: { contact?: Contact; trigger: React.ReactNode }) {
  const { apiBase } = useHotel();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ContactInput>(() => fromContact(contact));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function set<K extends keyof ContactInput>(key: K, value: ContactInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = contactInputSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const body = { ...form, consentCapturedAt: form.consentStatus === "granted" && contact?.consent.status !== "granted" ? Date.now() : undefined };
      if (contact) await api(`${apiBase}/contacts/${contact.id}`, { method: "PATCH", body });
      else await api(`${apiBase}/contacts`, { method: "POST", body });
      toast.success(contact ? "Guest updated." : "Guest added.");
      setOpen(false);
      if (!contact) setForm(fromContact());
    } catch (error) {
      if (error instanceof ApiError) {
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(error.details?.fieldErrors ?? {})) if (v?.[0]) next[k] = v[0];
        setErrors(next);
      }
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (saving) return;
        setOpen(v);
        if (v) {
          setForm(fromContact(contact));
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{contact ? `Edit ${contact.fullName}` : "Add a guest"}</DialogTitle>
          <DialogDescription>
            Only guests with recorded consent who aren&apos;t on the NDNC registry can be called.
          </DialogDescription>
        </DialogHeader>
        <form id="contact-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <FormField label="Full name" htmlFor="c-name" error={errors.fullName}>
            <Input {...fieldAria("c-name", errors.fullName)} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="off" />
          </FormField>
          <FormField label="Mobile number" htmlFor="c-phone" error={errors.phone} description="Indian number, with or without +91.">
            <Input
              {...fieldAria("c-phone", errors.phone, true)}
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
              inputMode="tel"
              autoComplete="off"
              placeholder="98765 43210"
            />
          </FormField>
          <FormField label="Email" htmlFor="c-email" optional error={errors.email}>
            <Input {...fieldAria("c-email", errors.email)} type="email" value={form.email ?? ""} onChange={(e) => set("email", e.target.value)} />
          </FormField>
          <FormField label="Preferred language" htmlFor="c-lang" optional>
            <Select
              value={form.preferredLanguage ?? NO_LANGUAGE}
              onValueChange={(v) => set("preferredLanguage", v === NO_LANGUAGE ? undefined : (v as ContactInput["preferredLanguage"]))}
            >
              <SelectTrigger id="c-lang" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LANGUAGE}>Not known</SelectItem>
                {SARVAM_LANGUAGES.map((l) => (
                  <SelectItem key={l} value={l}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Source" htmlFor="c-source">
            <Select value={form.source} onValueChange={(v) => set("source", v as ContactInput["source"])}>
              <SelectTrigger id="c-source" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONTACT_SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {CONTACT_SOURCE_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="NDNC status" htmlFor="c-dnd" description="Check the number against the NDNC registry before calling.">
            <Select value={form.dndStatus} onValueChange={(v) => set("dndStatus", v as ContactInput["dndStatus"])}>
              <SelectTrigger id="c-dnd" className="w-full" aria-describedby="c-dnd-help">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DND_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {DND_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Consent to be called" htmlFor="c-consent">
            <Select value={form.consentStatus} onValueChange={(v) => set("consentStatus", v as ContactInput["consentStatus"])}>
              <SelectTrigger id="c-consent" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONSENT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {CONSENT_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            label="How consent was given"
            htmlFor="c-method"
            optional={form.consentStatus !== "granted"}
            error={errors.consentMethod}
            description="e.g. Website enquiry form checkbox, front desk register."
          >
            <Input
              {...fieldAria("c-method", errors.consentMethod, true)}
              value={form.consentMethod ?? ""}
              onChange={(e) => set("consentMethod", e.target.value)}
            />
          </FormField>
          <FormField label="Previous enquiry" htmlFor="c-enquiry" optional className="sm:col-span-2" description="The agent mentions this when it calls.">
            <Textarea
              {...fieldAria("c-enquiry", undefined, true)}
              rows={2}
              value={form.previousEnquiry ?? ""}
              onChange={(e) => set("previousEnquiry", e.target.value)}
              maxLength={500}
            />
          </FormField>
          <FormField label="Internal notes" htmlFor="c-notes" optional className="sm:col-span-2">
            <Textarea id="c-notes" rows={2} value={form.notes ?? ""} onChange={(e) => set("notes", e.target.value)} maxLength={2000} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="contact-form" disabled={saving} aria-busy={saving}>
            {saving && <LoaderCircle aria-hidden className="animate-spin" />}
            {contact ? "Save changes" : "Add guest"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
