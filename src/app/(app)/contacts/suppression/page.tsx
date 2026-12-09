import type { Metadata } from "next";
import { SuppressionView } from "./suppression-view";

export const metadata: Metadata = { title: "Do-not-call list" };

export default function Page() {
  return <SuppressionView />;
}
