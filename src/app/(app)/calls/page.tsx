import type { Metadata } from "next";
import { CallsView } from "./calls-view";

export const metadata: Metadata = { title: "Call history" };

export default function Page() {
  return <CallsView />;
}
