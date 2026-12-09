import type { Metadata } from "next";
import { AgentDetail } from "./agent-detail";

export const metadata: Metadata = { title: "AI agent" };

export default function Page() {
  return <AgentDetail />;
}
