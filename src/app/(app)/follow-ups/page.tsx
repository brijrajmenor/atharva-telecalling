import type { Metadata } from "next";
import { FollowUpsView } from "./follow-ups-view";

export const metadata: Metadata = { title: "Follow-ups" };

export default function Page() {
  return <FollowUpsView />;
}
