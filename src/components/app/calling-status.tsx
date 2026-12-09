"use client";

import Link from "next/link";
import { PhoneOff, ShieldAlert, ShieldCheck } from "lucide-react";
import { useIntegrationStatus } from "@/hooks/use-integration-status";
import { cn } from "@/lib/utils";
import { RailTooltip } from "./rail-tooltip";

/**
 * Persistent indicator of whether this deployment can place calls. Three gates must be open:
 * the OUTBOUND_CALLING_ENABLED switch, Sarvam credentials, and the admin compliance attestation.
 */
export function CallingStatus({ className, collapsed }: { className?: string; collapsed?: boolean }) {
  const { data, loading, complianceComplete, canLaunchCampaigns } = useIntegrationStatus();
  if (loading && !data) {
    return <div className={cn("rounded-md bg-sidebar-accent/50", collapsed ? "size-9" : "h-[3.25rem]", className)} aria-hidden />;
  }

  let tone: "off" | "warn" | "ok" = "ok";
  let title = "Calling enabled";
  let detail = "All launch checks passed";
  let Icon = ShieldCheck;
  if (!data?.callingEnabled) {
    tone = "off";
    title = "Calling switched off";
    detail = "OUTBOUND_CALLING_ENABLED is not set";
    Icon = PhoneOff;
  } else if (!data.sarvamConfigured) {
    tone = "warn";
    title = "Sarvam not connected";
    detail = "Add API credentials";
    Icon = ShieldAlert;
  } else if (!complianceComplete) {
    tone = "warn";
    title = "Compliance pending";
    detail = "Complete the launch checklist";
    Icon = ShieldAlert;
  }

  return (
    <RailTooltip label={collapsed ? `${title}: ${detail}` : undefined}>
    <Link
      href="/settings/compliance"
      className={cn(
        "flex items-start gap-2.5 rounded-md border text-left transition-colors outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50",
        collapsed ? "size-9 items-center justify-center" : "px-2.5 py-2",
        className,
      )}
      aria-label={`${title}. ${detail}. Open compliance settings.`}
      data-ready={canLaunchCampaigns}
    >
      <Icon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          !collapsed && "mt-0.5",
          tone === "ok" && "text-success-ink",
          tone === "warn" && "text-warning-ink",
          tone === "off" && "text-muted-foreground",
        )}
      />
      {!collapsed && (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-xs font-medium">{title}</span>
          <span className="truncate text-[0.6875rem] text-muted-foreground">{detail}</span>
        </span>
      )}
    </Link>
    </RailTooltip>
  );
}
