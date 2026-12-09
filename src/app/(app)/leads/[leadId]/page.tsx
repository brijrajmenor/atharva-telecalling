import type { Metadata } from "next";
import { LeadDetail } from "./lead-detail";

export const metadata: Metadata = { title: "Lead" };

export default function Page() {
  return <LeadDetail />;
}
