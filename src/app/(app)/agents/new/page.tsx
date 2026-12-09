import type { Metadata } from "next";
import { NewAgent } from "./new-agent";

export const metadata: Metadata = { title: "New agent configuration" };

export default function Page() {
  return <NewAgent />;
}
