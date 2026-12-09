"use client";

import Link from "next/link";
import { LoaderCircle, PhoneOutgoing } from "lucide-react";
import { useState } from "react";
import { FormField, fieldAria } from "@/components/app/form-field";
import { Notice } from "@/components/app/notice";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { testCallSchema } from "@/lib/domain/schemas";
import type { AgentConfiguration } from "@/lib/domain/types";
import { formatPhone } from "@/lib/phone";

type Result = { callId: string; webhook: "configured" | "not_configured" };

/** One call through Sarvam's instant outbound API — usually to your own phone — to hear the agent. */
export function TestCallDialog({ config, disabled }: { config: AgentConfiguration; disabled?: boolean }) {
  const { apiBase, member } = useHotel();
  const numbers = config.sarvam?.agentPhoneNumbers ?? [];
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [from, setFrom] = useState(numbers[0] ?? "");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string>();
  const [placing, setPlacing] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { agentConfigId: config.id, recipientName: name, phone, agentPhoneNumber: from || undefined };
    const parsed = testCallSchema.safeParse(body);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    setPlacing(true);
    setFormError(undefined);
    try {
      setResult(await api<Result>(`${apiBase}/calls/test`, { method: "POST", body }));
    } catch (err) {
      if (err instanceof ApiError && err.field("phone")) setErrors({ phone: err.field("phone") });
      else setFormError(errorMessage(err));
    } finally {
      setPlacing(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setName((n) => n || member?.displayName || "");
          setResult(null);
          setFormError(undefined);
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          <PhoneOutgoing aria-hidden /> Test call
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Place a test call</DialogTitle>
          <DialogDescription>Sarvam calls this number with the committed agent, so you can hear it end to end. Use your own phone.</DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4">
            <Notice tone="info">
              Sarvam is placing the call now. Your phone should ring within a minute.
              {result.webhook === "not_configured" &&
                " This server has no public HTTPS address, so Sarvam can't send the result back automatically. Open the call and use “Fetch from Sarvam” after it ends."}
            </Notice>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Close
              </Button>
              <Button asChild>
                <Link href={`/calls/${result.callId}`}>Open the call</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <form id="test-call" onSubmit={submit} noValidate className="space-y-4">
              <FormField label="Who's answering?" htmlFor="tc-name" error={errors.recipientName} description="The agent greets them by this name.">
                <Input {...fieldAria("tc-name", errors.recipientName, true)} value={name} onChange={(e) => (setName(e.target.value), setErrors({}))} maxLength={120} />
              </FormField>
              <FormField label="Mobile number" htmlFor="tc-phone" error={errors.phone}>
                <Input
                  {...fieldAria("tc-phone", errors.phone)}
                  value={phone}
                  onChange={(e) => (setPhone(e.target.value), setErrors({}))}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="98765 43210"
                />
              </FormField>
              {numbers.length > 1 && (
                <FormField label="Call from" htmlFor="tc-from">
                  <Select value={from} onValueChange={setFrom}>
                    <SelectTrigger id="tc-from" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {numbers.map((n) => (
                        <SelectItem key={n} value={n}>
                          {formatPhone(n)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              )}
              {formError && (
                <p role="alert" className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive-ink">
                  {formError}
                </p>
              )}
            </form>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="test-call" disabled={placing} aria-busy={placing}>
                {placing ? <LoaderCircle aria-hidden className="animate-spin" /> : <PhoneOutgoing aria-hidden />}
                Call now
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
