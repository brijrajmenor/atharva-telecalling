"use client";

import Link from "next/link";
import { normalizeAgentConfig } from "@/lib/domain/agent-config";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRtdbValue } from "@/hooks/use-rtdb";
import { api } from "@/lib/api-client";
import type { AgentConfiguration } from "@/lib/domain/types";
import { checkAgentReadiness } from "@/lib/integrations/sarvam/agents";
import { fmtRelative } from "@/lib/format";
import { AgentEditor } from "../agent-editor";
import { AgentReadinessBadge } from "../agent-readiness-badge";
import { SarvamSetup } from "../sarvam-setup";
import { TestCallDialog } from "../test-call-dialog";

type Tab = "setup" | "config";

export function AgentDetail() {
  const { configId } = useParams<{ configId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const { hotelId, apiBase, can } = useHotel();
  const agent = useRtdbValue<AgentConfiguration>(hotelId ? `agentConfigurations/${hotelId}/${configId}` : null);
  const c = agent.data ? normalizeAgentConfig(agent.data) : null;
  const tab: Tab = params.get("tab") === "setup" ? "setup" : "config";

  if (agent.loading) {
    return (
      <div className="space-y-4" aria-busy aria-label="Loading agent">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (!c) {
    return (
      <EmptyState
        title="Agent configuration not found"
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/agents">Back to AI agent</Link>
          </Button>
        }
      />
    );
  }

  const ready = checkAgentReadiness(c).ready;

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/agents", label: "AI agent" }}
        title={c.label}
        meta={
          <>
            <AgentReadinessBadge config={c} />
            <span className="text-xs text-muted-foreground">
              {c.agentName} · {c.primaryLanguage} · edited {fmtRelative(c.updatedAt)}
            </span>
          </>
        }
        actions={
          can("manager") && (
            <>
              <TestCallDialog config={c} disabled={!ready} />
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" size="icon" aria-label="Delete configuration" className="text-muted-foreground">
                    <Trash2 aria-hidden />
                  </Button>
                }
                title={`Delete “${c.label}”?`}
                description={
                  <p>
                    This removes the configuration from this app only. The agent in Sarvam is not touched. Configurations used by an active campaign can&apos;t be
                    deleted.
                  </p>
                }
                confirmLabel="Delete configuration"
                destructive
                onConfirm={async () => {
                  await api(`${apiBase}/agent-configs/${c.id}`, { method: "DELETE" });
                  toast.success("Configuration deleted.");
                  router.push("/agents");
                }}
              />
            </>
          )
        }
      />

      <Tabs value={tab} onValueChange={(v) => router.replace(v === "setup" ? `/agents/${c.id}?tab=setup` : `/agents/${c.id}`, { scroll: false })}>
        <TabsList>
          <TabsTrigger value="config">Configuration</TabsTrigger>
          <TabsTrigger value="setup">Sarvam setup</TabsTrigger>
        </TabsList>
        <TabsContent value="config" className="mt-6">
          <AgentEditor key={c.updatedAt} config={c} />
        </TabsContent>
        <TabsContent value="setup" className="mt-6">
          <SarvamSetup config={c} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
