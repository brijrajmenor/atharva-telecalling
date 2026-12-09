import type { Metadata } from "next";
import { TeamSettings } from "./team-settings";

export const metadata: Metadata = { title: "Team" };

export default function Page() {
  return <TeamSettings />;
}
