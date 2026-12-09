/**
 * Call billing estimate, shown to admins only.
 *
 * Rule: every call with any duration is rounded UP to whole minutes (61 seconds bills as 2
 * minutes); calls with no duration bill nothing. Cost = billable minutes × CALL_RATE_INR_PER_MIN.
 * The app shows this as an estimate; the provider's invoice is the record.
 */
export const CALL_RATE_INR_PER_MIN = 11;

/** Whole minutes billed for one call: ceil(seconds / 60), or 0 when there is no duration. */
export function billableMinutes(durationSec: number | null | undefined): number {
  if (typeof durationSec !== "number" || !Number.isFinite(durationSec) || durationSec <= 0) return 0;
  return Math.ceil(durationSec / 60);
}

/** Estimated cost in rupees for a number of billable minutes. */
export function estimateCostInr(minutes: number): number {
  return minutes * CALL_RATE_INR_PER_MIN;
}
