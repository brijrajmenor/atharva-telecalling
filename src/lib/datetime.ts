/**
 * Campaign schedules are entered and shown in India time regardless of the browser's zone.
 * IST has no daylight saving, so a fixed +05:30 offset is exact.
 */
export const IST_OFFSET = "+05:30";
const IST_OFFSET_MS = 330 * 60_000;

/** ISO timestamp → value for <input type="datetime-local"> in IST ("YYYY-MM-DDTHH:MM"). */
export function toIstInput(value: string | number | undefined | null): string {
  if (value === undefined || value === null || value === "") return "";
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (Number.isNaN(ms)) return "";
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value read as IST → ISO string with offset, or null. */
export function fromIstInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const iso = `${value}:00${IST_OFFSET}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

/** A sensible default start: the next whole hour in IST, at least 30 minutes away. */
export function defaultCampaignWindow(now = Date.now()): { startAt: string; endAt: string } {
  // Round in IST, not UTC: IST is UTC+05:30, so UTC whole hours fall on IST half hours.
  const start = Math.ceil((now + 30 * 60_000 + IST_OFFSET_MS) / 3_600_000) * 3_600_000 - IST_OFFSET_MS;
  const end = start + 7 * 24 * 3_600_000;
  return { startAt: fromIstInput(toIstInput(start))!, endAt: fromIstInput(toIstInput(end))! };
}
