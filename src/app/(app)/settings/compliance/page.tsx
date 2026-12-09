import type { Metadata } from "next";
import { ComplianceSettings } from "./compliance-settings";

export const metadata: Metadata = { title: "Compliance" };

export default function Page() {
  return <ComplianceSettings />;
}
