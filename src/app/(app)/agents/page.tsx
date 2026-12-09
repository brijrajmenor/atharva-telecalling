import type { Metadata } from "next";
import { AgentsView } from "./agents-view";

export const metadata: Metadata = { title: "AI agent" };

export default function Page() {
  return <AgentsView />;
}
