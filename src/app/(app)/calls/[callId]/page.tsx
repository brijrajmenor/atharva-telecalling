import type { Metadata } from "next";
import { CallDetail } from "./call-detail";

export const metadata: Metadata = { title: "Call" };

export default function Page() {
  return <CallDetail />;
}
