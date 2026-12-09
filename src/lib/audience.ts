import type { Contact, ContactSelection } from "@/lib/domain/types";

/**
 * Contacts a campaign targets, split into those eligible to be called now and the rest.
 * Shared by the campaign wizard (live count) and the server launch, so both agree.
 */
export function selectContacts(
  campaign: { contactSelection: ContactSelection },
  contacts: Contact[],
): { included: Contact[]; excluded: number } {
  const sel = campaign.contactSelection;
  const pool = contacts.filter((c) => {
    if (sel.mode === "selected") return !!sel.contactIds?.[c.id];
    if (sel.mode === "filtered") {
      if (sel.sources?.length && !sel.sources.includes(c.source)) return false;
      if (sel.languages?.length && (!c.preferredLanguage || !sel.languages.includes(c.preferredLanguage))) return false;
    }
    return true;
  });
  const included = pool.filter((c) => c.eligible === true);
  return { included, excluded: pool.length - included.length };
}
