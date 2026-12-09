import type { Metadata } from "next";
import { EditCampaign } from "./edit-campaign";

export const metadata: Metadata = { title: "Edit campaign" };

export default function EditCampaignPage() {
  return <EditCampaign />;
}
