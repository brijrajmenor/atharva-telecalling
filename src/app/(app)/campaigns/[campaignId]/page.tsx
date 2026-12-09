import type { Metadata } from "next";
import { CampaignDetail } from "./campaign-detail";

export const metadata: Metadata = { title: "Campaign" };

export default function CampaignPage() {
  return <CampaignDetail />;
}
