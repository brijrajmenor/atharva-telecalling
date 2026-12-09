"use client";

import { PageHeader } from "@/components/app/page-header";
import { AgentEditor } from "../agent-editor";

export function NewAgent() {
  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/agents", label: "AI agent" }}
        title="New agent configuration"
        description="Pre-filled from the default hotel reservations script. Adjust it, save, then copy the generated instruction into Sarvam."
      />
      <AgentEditor />
    </div>
  );
}
