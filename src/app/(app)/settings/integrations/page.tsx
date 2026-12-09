import type { Metadata } from "next";
import { IntegrationSettings } from "./integration-settings";

export const metadata: Metadata = { title: "Sarvam & Vobiz" };

export default function Page() {
  return <IntegrationSettings />;
}
