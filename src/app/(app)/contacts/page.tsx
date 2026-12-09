import type { Metadata } from "next";
import { ContactsView } from "./contacts-view";

export const metadata: Metadata = { title: "Contacts" };

export default function Page() {
  return <ContactsView />;
}
