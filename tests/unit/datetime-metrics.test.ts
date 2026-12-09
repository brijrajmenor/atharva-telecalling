import { describe, expect, it } from "vitest";
import { defaultCampaignWindow, fromIstInput, toIstInput } from "@/lib/datetime";
import type { CallRecord, FollowUp, Lead } from "@/lib/domain/types";
import { campaignProgress, computeDashboard, countDelta, dialledSummary, istDayKey, pointsDelta, rangeStart, secondsDelta, trendPoints } from "@/lib/metrics";

describe("IST date inputs", () => {
  it("round-trips datetime-local values in India time", () => {
    const ms = Date.parse("2026-12-09T04:30:00Z"); // 10:00 IST
    expect(toIstInput(ms)).toBe("2026-12-09T10:00");
    expect(fromIstInput("2026-12-09T10:00")).toBe("2026-12-09T10:00:00+05:30");
    expect(Date.parse(fromIstInput(toIstInput(ms))!)).toBe(ms);
  });

  it("rejects malformed input", () => {
    expect(fromIstInput("2026-12-09")).toBeNull();
    expect(toIstInput("not a date")).toBe("");
  });

  it("defaults campaigns to a whole hour at least 30 minutes away, for a week", () => {
    const now = Date.parse("2026-12-09T04:45:00Z"); // 10:15 IST
    const { startAt, endAt } = defaultCampaignWindow(now);
    expect(startAt).toBe("2026-12-09T11:00:00+05:30");
    expect(Date.parse(endAt) - Date.parse(startAt)).toBe(7 * 86_400_000);
  });
});

describe("metrics", () => {
  const now = Date.parse("2026-12-09T12:00:00+05:30");
  const call = (over: Partial<CallRecord>): CallRecord =>
    ({ id: Math.random().toString(36), source: "campaign", phoneMasked: "x", status: "connected", outcome: "interested", initiatedAt: now - 3_600_000, sarvam: {}, createdAt: 0, updatedAt: 0, ...over }) as CallRecord;

  it("buckets days in IST", () => {
    expect(istDayKey(Date.parse("2026-12-08T19:00:00Z"))).toBe("2026-12-09"); // 00:30 IST
    expect(rangeStart(1, now)).toBe(Date.parse("2026-12-09T00:00:00+05:30"));
    expect(rangeStart(7, now)).toBe(Date.parse("2026-12-03T00:00:00+05:30"));
  });

  it("computes figures only from records, never inventing data", () => {
    const empty = computeDashboard({ calls: [], leads: [], campaigns: [], followUps: [], since: rangeStart(7, now), now });
    expect(empty).toMatchObject({ callsPlaced: 0, connectRate: null, avgTalkSec: null, leadsCreated: 0 });
    expect(empty.daily).toHaveLength(7);
    expect(empty.daily.every((d) => d.total === 0)).toBe(true);
  });

  it("counts connects, outcomes, awaiting calls and excludes test calls by default", () => {
    const calls = [
      call({ durationSec: 120 }),
      call({ outcome: "opted_out", durationSec: 60 }),
      call({ status: "no_answer", outcome: "no_conversation" }),
      call({ status: "dialing" }),
      call({ source: "test" }),
    ];
    const followUps = [
      { status: "open", dueAt: now - 1000 },
      { status: "open", dueAt: now + 3_600_000 },
      { status: "done", dueAt: now - 1000 },
    ] as FollowUp[];
    const leads = [{ status: "booking_confirmed", createdAt: now - 1000, updatedAt: now, bookingConfirmation: { confirmedAt: now } }] as Lead[];
    const m = computeDashboard({ calls, leads, campaigns: [], followUps, since: rangeStart(7, now), now });
    expect(m.callsPlaced).toBe(4);
    expect(m.callsAwaiting).toBe(1);
    expect(m.connected).toBe(2);
    expect(m.connectRate).toBeCloseTo(2 / 3);
    expect(m.optOuts).toBe(1);
    expect(m.avgTalkSec).toBe(90);
    expect(m.followUpsOverdue).toBe(1);
    expect(m.followUpsDue).toBe(1);
    expect(m.bookingsConfirmed).toBe(1);
  });

  it("totals billable minutes per call, rounded up, over the same calls it counts", () => {
    const yesterday = now - 86_400_000;
    const calls = [
      call({ durationSec: 61 }), // 2 min
      call({ durationSec: 30, outcome: "not_interested" }), // 1 min
      call({ status: "no_answer", outcome: "no_conversation", durationSec: 5 }), // 1 min: any duration bills
      call({ status: "failed", outcome: "no_conversation" }), // no duration: 0
      call({ durationSec: 120, initiatedAt: yesterday }), // 2 min, yesterday
      call({ source: "test", durationSec: 600 }), // test calls are left out by default
      call({ durationSec: 600, initiatedAt: rangeStart(7, now) - 1 }), // before the period
    ];
    const m = computeDashboard({ calls, leads: [], campaigns: [], followUps: [], since: rangeStart(7, now), now });
    expect(m.totalBillableMinutes).toBe(6);
    expect(m.daily.at(-1)?.billableMin).toBe(4);
    expect(m.daily.at(-2)?.billableMin).toBe(2);
    expect(m.daily.reduce((sum, d) => sum + d.billableMin, 0)).toBe(m.totalBillableMinutes);
    expect(trendPoints(m.daily, (p) => p.billableMin).map((p) => p.value)).toEqual([0, 0, 0, 0, 0, 2, 4]);

    const withTests = computeDashboard({ calls, leads: [], campaigns: [], followUps: [], since: rangeStart(7, now), now, includeTestCalls: true });
    expect(withTests.totalBillableMinutes).toBe(16);

    const empty = computeDashboard({ calls: [], leads: [], campaigns: [], followUps: [], since: rangeStart(7, now), now });
    expect(empty.totalBillableMinutes).toBe(0);
  });

  it("sums billable minutes into weekly trend points for long ranges", () => {
    const m = computeDashboard({ calls: [call({ durationSec: 90 }), call({ durationSec: 1 })], leads: [], campaigns: [], followUps: [], since: rangeStart(90, now), now });
    const weekly = trendPoints(m.daily, (p) => p.billableMin);
    expect(weekly).toHaveLength(13);
    expect(weekly.at(-1)?.value).toBe(3);
    expect(countDelta(m.totalBillableMinutes, 1, null)).toEqual({ direction: "up", text: "+2", tone: "neutral" });
  });

  it("reports campaign progress from server stats", () => {
    const p = campaignProgress({ stats: { contactsQueued: 10, attempts: 4, connected: 2, totalDurationSec: 300 } } as never);
    expect(p).toMatchObject({ queued: 10, attempts: 4, connected: 2, connectRate: 0.5, avgTalkSec: 150 });
  });

  it("measures progress by distinct guests, never by calls that include retries", () => {
    // 29 guests queued, all dialled, 39 calls because ten guests were retried.
    const p = campaignProgress({ stats: { contactsQueued: 29, attempts: 39, guestsDialled: 29 } } as never);
    expect(p.dialledPct).toBe(100);
    expect(dialledSummary(p)).toBe("29 of 29 guests dialled · 39 calls");
  });

  it("shows calls only for campaigns recorded before guests were counted", () => {
    const p = campaignProgress({ stats: { contactsQueued: 29, attempts: 39 } } as never);
    expect(p.dialled).toBeNull();
    expect(p.dialledPct).toBeNull();
    expect(dialledSummary(p)).toBe("39 calls");
  });

  it("tracks interested calls and qualified leads per day for trend lines", () => {
    const lead = (over: Partial<Lead>): Lead => ({ id: "l", status: "qualified", createdAt: now - 3_600_000, updatedAt: now, ...over }) as Lead;
    const m = computeDashboard({
      calls: [call({}), call({ outcome: "not_interested" }), call({ status: "no_answer", outcome: "unknown" })],
      leads: [lead({}), lead({ id: "l2", status: "new" })],
      campaigns: [],
      followUps: [],
      since: rangeStart(7, now),
      now,
    });
    const today = m.daily[m.daily.length - 1];
    expect(today).toMatchObject({ total: 3, connected: 2, interested: 1, qualified: 1 });
  });

  it("counts bookings only inside the period, so the previous period can be compared", () => {
    const booked = { id: "b", status: "booking_confirmed", createdAt: now - 10 * 86_400_000, updatedAt: now, bookingConfirmation: { confirmedAt: now - 3_600_000 } } as Lead;
    const since = rangeStart(7, now);
    const previous = computeDashboard({ calls: [], leads: [booked], campaigns: [], followUps: [], since: rangeStart(14, now), now: since - 1 });
    const current = computeDashboard({ calls: [], leads: [booked], campaigns: [], followUps: [], since, now });
    expect(previous.bookingsConfirmed).toBe(0);
    expect(current.bookingsConfirmed).toBe(1);
  });

  it("keeps short ranges daily and sums long ranges into weeks ending today", () => {
    const m90 = computeDashboard({ calls: [call({})], leads: [], campaigns: [], followUps: [], since: rangeStart(90, now), now });
    const weekly = trendPoints(m90.daily, (p) => p.total);
    expect(m90.daily).toHaveLength(90);
    expect(weekly).toHaveLength(13);
    expect(weekly.at(-1)).toEqual({ label: expect.stringContaining("9 Dec"), value: 1 });
    const m7 = computeDashboard({ calls: [call({})], leads: [], campaigns: [], followUps: [], since: rangeStart(7, now), now });
    expect(trendPoints(m7.daily, (p) => (p.total ? p.connected / p.total : null)).map((p) => p.value)).toEqual([null, null, null, null, null, null, 1]);
  });

  it("describes changes with a sign and says whether they are good news", () => {
    expect(countDelta(12, 7, true)).toEqual({ direction: "up", text: "+5", tone: "positive" });
    expect(countDelta(3, 7, true)).toEqual({ direction: "down", text: "−4", tone: "negative" });
    expect(countDelta(7, 7, true)).toEqual({ direction: "flat", text: "0", tone: "neutral" });
    expect(countDelta(90, 80, null).tone).toBe("neutral");
    expect(pointsDelta(0.61, 0.55, true)).toEqual({ direction: "up", text: "+6 pts", tone: "positive" });
    expect(pointsDelta(0.61, null, true)).toBeNull();
    expect(secondsDelta(104, 90, null)).toEqual({ direction: "up", text: "+14s", tone: "neutral" });
    expect(secondsDelta(90, 164, null)?.text).toBe("−1m 14s");
  });
});
