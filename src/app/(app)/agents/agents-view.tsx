"use client";

import Link from "next/link";

import { Bot, ChevronRight, Plus } from "lucide-react";
import { useMemo } from "react";
import { DemoBadge } from "@/components/app/demo-badge";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/panel";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRtdbList } from "@/hooks/use-rtdb";
import type { AgentConfiguration, Campaign } from "@/lib/domain/types";
import { fmtRelative } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { AgentReadinessBadge } from "./agent-readiness-badge";

const ACTIVE = new Set<Campaign["status"]>(["launching", "scheduled", "running", "paused"]);

export function AgentsView() {
  const { hotelId, can } = useHotel();
  const agents = useRtdbList<AgentConfiguration & { demo?: boolean }>(hotelId ? `agentConfigurations/${hotelId}` : null);
  const campaigns = useRtdbList<Campaign>(hotelId ? `campaigns/${hotelId}` : null);
  const activeUse = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of campaigns.data) if (ACTIVE.has(c.status)) m.set(c.agentConfigId, (m.get(c.agentConfigId) ?? 0) + 1);
    return m;
  }, [campaigns.data]);
  const rows = [...agents.data].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI agent"
        description="What the voice agent says and knows. The agent itself runs in Sarvam; each configuration here generates the instruction to paste there and holds the IDs campaigns need."
        actions={
          can("manager") && (
            <Button asChild>
              <Link href="/agents/new">
                <Plus aria-hidden /> New configuration
              </Link>
            </Button>
          )
        }
      />

      <Panel flush>
        {agents.loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Bot}
            title="No agent configured yet"
            description="Start from the default reservations script, then build the agent in Sarvam with the instruction it generates."
            action={
              can("manager") && (
                <Button asChild size="sm">
                  <Link href="/agents/new">Create configuration</Link>
                </Button>
              )
            }
          />
        ) : (
          <ul className="divide-y">
            {rows.map((a) => {
              const used = activeUse.get(a.id) ?? 0;
              return (
                <li key={a.id}>
                  <Link
                    href={`/agents/${a.id}`}
                    className="group flex items-center gap-4 px-4 py-4 outline-none hover:bg-muted/50 focus-visible:bg-muted/60 sm:px-5"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
                      <Bot aria-hidden className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{a.label}</span>
                        <AgentReadinessBadge config={a} />
                        {a.demo && <DemoBadge />}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.agentName} · starts in {a.primaryLanguage}
                        {(a.supportedLanguages?.length ?? 0) > 1 ? ` · ${a.supportedLanguages.length} languages` : ""}
                        {a.sarvam?.agentPhoneNumbers?.length ? ` · calls from ${formatPhone(a.sarvam.agentPhoneNumbers[0])}` : ""}
                      </span>
                    </span>
                    <span className="hidden text-right text-xs text-muted-foreground sm:block">
                      <span className="block">{used ? `${used} active campaign${used > 1 ? "s" : ""}` : "Not in use"}</span>
                      <span className="block">edited {fmtRelative(a.updatedAt)}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
