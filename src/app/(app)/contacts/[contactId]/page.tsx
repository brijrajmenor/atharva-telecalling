import type { Metadata } from "next";
import { ContactDetail } from "./contact-detail";

export const metadata: Metadata = { title: "Guest" };

export default function Page() {
  return <ContactDetail />;
}
