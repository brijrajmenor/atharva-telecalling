"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { fieldAria, FormField } from "./form-field";

export function CreateHotelForm({ onCreated }: { onCreated?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api("/api/hotels", {
        body: {
          name: String(form.get("name") ?? ""),
          city: String(form.get("city") ?? ""),
          contactPhone: String(form.get("contactPhone") ?? ""),
          timezone: "Asia/Kolkata",
        },
      });
      toast.success("Property added");
      onCreated?.();
    } catch (err) {
      if (err instanceof ApiError) setError(err);
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">Each property has its own contacts, campaigns, AI agent settings and team.</p>
      <FormField label="Hotel name" htmlFor="hotel-name" error={error?.field("name")}>
        <Input name="name" required autoComplete="organization" {...fieldAria("hotel-name", error?.field("name"))} />
      </FormField>
      <FormField label="City" htmlFor="hotel-city" optional error={error?.field("city")}>
        <Input name="city" autoComplete="address-level2" {...fieldAria("hotel-city", error?.field("city"))} />
      </FormField>
      <FormField label="Front desk phone" htmlFor="hotel-phone" optional error={error?.field("contactPhone")}>
        <Input name="contactPhone" type="tel" inputMode="tel" {...fieldAria("hotel-phone", error?.field("contactPhone"))} />
      </FormField>
      {error && !error.details?.fieldErrors && <p className="text-sm text-destructive-ink">{error.message}</p>}
      <Button type="submit" disabled={busy} className="w-full" size="lg">
        {busy && <LoaderCircle aria-hidden className="animate-spin" />}
        Add property
      </Button>
    </form>
  );
}
