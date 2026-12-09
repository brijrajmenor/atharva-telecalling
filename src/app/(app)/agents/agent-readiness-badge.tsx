import { CircleAlert, CircleCheck, RefreshCcw } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import type { AgentConfiguration } from "@/lib/domain/types";
import { checkAgentReadiness } from "@/lib/integrations/sarvam/agents";

/** Ready = Sarvam IDs filled in and confirmed to match the latest edits. */
export function AgentReadinessBadge({ config }: { config: AgentConfiguration }) {
  if (!checkAgentReadiness(config).ready) return <StatusBadge meta={{ label: "Setup incomplete", tone: "warning", icon: CircleAlert }} />;
  if (!config.sarvam.syncedAt || config.sarvam.syncedAt < config.updatedAt) {
    return <StatusBadge meta={{ label: "Update Sarvam", tone: "brass", icon: RefreshCcw }} />;
  }
  return <StatusBadge meta={{ label: "Ready", tone: "success", icon: CircleCheck }} />;
}
