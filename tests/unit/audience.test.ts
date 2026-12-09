import { describe, expect, it } from "vitest";
import { selectContacts } from "@/lib/audience";
import type { Contact } from "@/lib/domain/types";

const contact = (id: string, over: Partial<Contact> = {}): Contact =>
  ({
    id,
    fullName: id,
    phone: "+919876543210",
    source: "website_enquiry",
    preferredLanguage: "Hindi",
    consent: { status: "granted" },
    dndStatus: "clear",
    eligible: true,
    createdAt: 0,
    updatedAt: 0,
    createdBy: "x",
    ...over,
  }) as Contact;

const contacts = [
  contact("a"),
  contact("b", { source: "ota", preferredLanguage: "English" }),
  contact("c", { eligible: false }),
  contact("d", { preferredLanguage: undefined }),
];

describe("selectContacts", () => {
  it("all_eligible includes only eligible contacts and counts the rest", () => {
    const r = selectContacts({ contactSelection: { mode: "all_eligible" } }, contacts);
    expect(r.included.map((c) => c.id)).toEqual(["a", "b", "d"]);
    expect(r.excluded).toBe(1);
  });

  it("filters by source and language; unknown language doesn't match a language filter", () => {
    const r = selectContacts({ contactSelection: { mode: "filtered", sources: ["website_enquiry"], languages: ["Hindi"] } }, contacts);
    expect(r.included.map((c) => c.id)).toEqual(["a"]);
    expect(r.excluded).toBe(1);
  });

  it("selected mode still drops ineligible contacts", () => {
    const r = selectContacts({ contactSelection: { mode: "selected", contactIds: { b: true, c: true } } }, contacts);
    expect(r.included.map((c) => c.id)).toEqual(["b"]);
    expect(r.excluded).toBe(1);
  });
});
