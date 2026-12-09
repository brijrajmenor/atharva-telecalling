import type { CallOutcome, CallRecord, Campaign, FollowUp, Lead, LeadStatus } from "@/lib/domain/types";
import { CALL_OUTCOMES, LEAD_STATUSES, OPEN_LEAD_STATUSES } from "@/lib/domain/types";
import { billableMinutes } from "@/config/billing";
import { fmtDuration, fmtNumber, pluralize } from "@/lib/format";

/**
 * Dashboard metrics, computed only from records in the database. No figure here is
 * estimated or hardcoded; an empty database yields zeros and empty series.
 */

const DAY_MS = 86_400_000;
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const dayLabelFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

export function istDayKey(ts: number): string {
  return dayKeyFmt.format(new Date(ts));
}

/** Midnight IST at the start of a window of `days` calendar days ending today. */
export function rangeStart(days: number, now: number): number {
  return Date.parse(`${istDayKey(now - (days - 1) * DAY_MS)}T00:00:00+05:30`);
}

export interface DailyPoint {
  day: string;
  label: string;
  connected: number;
  notConnected: number;
  total: number;
  /** Answered calls whose outcome was "interested". */
  interested: number;
  /** Leads created that day that reached qualified or beyond. */
  qualified: number;
  /** Bookings your team confirmed that day. */
  bookings: number;
  /** Talk time of answered calls that day, and how many of them had a duration. */
  talkSec: number;
  talkCalls: number;
  /** Billable minutes of that day's calls, each rounded up to the whole minute. */
  billableMin: number;
}

const COUNT_KEYS = ["connected", "notConnected", "total", "interested", "qualified", "bookings", "talkSec", "talkCalls", "billableMin"] as const;

function emptyPoint(day: string, label: string): DailyPoint {
  return { day, label, connected: 0, notConnected: 0, total: 0, interested: 0, qualified: 0, bookings: 0, talkSec: 0, talkCalls: 0, billableMin: 0 };
}

const QUALIFIED_STATUSES: LeadStatus[] = ["qualified", "booking_pending", "booking_confirmed"];

export interface DashboardMetrics {
  callsPlaced: number;
  callsCompleted: number;
  callsAwaiting: number;
  connected: number;
  connectRate: number | null;
  interested: number;
  callbacks: number;
  optOuts: number;
  avgTalkSec: number | null;
  /** Billable minutes across the period's calls (each call rounded up; see config/billing). */
  totalBillableMinutes: number;
  leadsCreated: number;
  qualifiedLeads: number;
  bookingsConfirmed: number;
  openLeads: number;
  activeCampaigns: number;
  followUpsDue: number;
  followUpsOverdue: number;
  daily: DailyPoint[];
  outcomes: { outcome: CallOutcome; count: number }[];
  pipeline: { status: LeadStatus; count: number }[];
}

export function computeDashboard(input: {
  calls: CallRecord[];
  leads: Lead[];
  campaigns: Campaign[];
  followUps: FollowUp[];
  since: number;
  now: number;
  includeTestCalls?: boolean;
}): DashboardMetrics {
  const { since, now } = input;
  const calls = input.calls.filter((c) => c.initiatedAt >= since && c.initiatedAt <= now && (input.includeTestCalls || c.source !== "test"));

  const completed = calls.filter((c) => c.status !== "dialing");
  const connectedCalls = completed.filter((c) => c.status === "connected");
  const talk = connectedCalls.map((c) => c.durationSec ?? 0).filter((s) => s > 0);

  const outcomeCounts = new Map<CallOutcome, number>();
  for (const c of connectedCalls) outcomeCounts.set(c.outcome, (outcomeCounts.get(c.outcome) ?? 0) + 1);

  // Daily buckets (IST), oldest first, including days with no calls.
  // IST has no daylight saving, so 24-hour steps visit each calendar day exactly once.
  const buckets = new Map<string, DailyPoint>();
  const lastKey = istDayKey(now);
  for (let t = since; t <= now + DAY_MS; t += DAY_MS) {
    const at = Math.min(t, now);
    const key = istDayKey(at);
    if (!buckets.has(key)) buckets.set(key, emptyPoint(key, dayLabelFmt.format(new Date(at))));
    if (key === lastKey) break;
  }
  for (const c of completed) {
    const p = buckets.get(istDayKey(c.initiatedAt));
    if (!p) continue;
    if (c.status === "connected") p.connected += 1;
    else p.notConnected += 1;
    if (c.status === "connected" && c.outcome === "interested") p.interested += 1;
    if (c.status === "connected" && (c.durationSec ?? 0) > 0) {
      p.talkSec += c.durationSec!;
      p.talkCalls += 1;
    }
    p.total += 1;
  }
  // Every call in the period with a duration is billed, whatever its status.
  let totalBillableMinutes = 0;
  for (const c of calls) {
    const min = billableMinutes(c.durationSec);
    if (!min) continue;
    totalBillableMinutes += min;
    const p = buckets.get(istDayKey(c.initiatedAt));
    if (p) p.billableMin += min;
  }

  const leadsInRange = input.leads.filter((l) => l.createdAt >= since && l.createdAt <= now);
  const qualifiedInRange = leadsInRange.filter((l) => QUALIFIED_STATUSES.includes(l.status));
  for (const l of qualifiedInRange) {
    const p = buckets.get(istDayKey(l.createdAt));
    if (p) p.qualified += 1;
  }
  const bookedAt = input.leads
    .filter((l) => l.status === "booking_confirmed")
    .map((l) => l.bookingConfirmation?.confirmedAt ?? l.updatedAt)
    .filter((at) => at >= since && at <= now);
  for (const at of bookedAt) {
    const p = buckets.get(istDayKey(at));
    if (p) p.bookings += 1;
  }
  const daily = [...buckets.values()].sort((a, b) => a.day.localeCompare(b.day));
  const pipelineCounts = new Map<LeadStatus, number>();
  for (const l of input.leads) pipelineCounts.set(l.status, (pipelineCounts.get(l.status) ?? 0) + 1);

  const openFollowUps = input.followUps.filter((f) => f.status === "open");
  const endOfToday = Date.parse(`${istDayKey(now)}T23:59:59.999+05:30`);

  return {
    callsPlaced: calls.length,
    callsCompleted: completed.length,
    callsAwaiting: calls.length - completed.length,
    connected: connectedCalls.length,
    connectRate: completed.length ? connectedCalls.length / completed.length : null,
    interested: outcomeCounts.get("interested") ?? 0,
    callbacks: outcomeCounts.get("callback_requested") ?? 0,
    optOuts: outcomeCounts.get("opted_out") ?? 0,
    avgTalkSec: talk.length ? talk.reduce((a, b) => a + b, 0) / talk.length : null,
    totalBillableMinutes,
    leadsCreated: leadsInRange.length,
    qualifiedLeads: qualifiedInRange.length,
    bookingsConfirmed: bookedAt.length,
    openLeads: input.leads.filter((l) => OPEN_LEAD_STATUSES.includes(l.status)).length,
    activeCampaigns: input.campaigns.filter((c) => c.status === "running" || c.status === "scheduled" || c.status === "launching").length,
    followUpsDue: openFollowUps.filter((f) => f.dueAt <= endOfToday && f.dueAt >= now).length,
    followUpsOverdue: openFollowUps.filter((f) => f.dueAt < now).length,
    daily,
    outcomes: CALL_OUTCOMES.map((outcome) => ({ outcome, count: outcomeCounts.get(outcome) ?? 0 })).filter((o) => o.count > 0),
    pipeline: LEAD_STATUSES.map((status) => ({ status, count: pipelineCounts.get(status) ?? 0 })),
  };
}

/** Per-campaign progress from its server-maintained stats. */
export function campaignProgress(c: Campaign) {
  const s = c.stats ?? {};
  const queued = s.contactsQueued ?? 0;
  const attempts = s.attempts ?? 0;
  const connected = s.connected ?? 0;
  // Campaigns created before guestsDialled existed have no distinct count: show calls only.
  const dialled = s.guestsDialled ?? null;
  return {
    queued,
    attempts,
    /** Distinct guests dialled at least once, or null when not recorded. */
    dialled,
    /** Share of queued guests dialled at least once (0–100), or null when unknown. */
    dialledPct: dialled !== null && queued ? Math.min(100, (dialled / queued) * 100) : null,
    connected,
    connectRate: attempts ? connected / attempts : null,
    interested: s.interested ?? 0,
    qualified: s.qualified ?? 0,
    callbacks: s.callbacks ?? 0,
    optOuts: s.optOuts ?? 0,
    avgTalkSec: connected && s.totalDurationSec ? s.totalDurationSec / connected : null,
  };
}

/**
 * "29 of 40 guests dialled · 39 calls". Calls include retries, so they are never compared with
 * the number of guests. Campaigns without a distinct-guest count show calls only.
 */
export function dialledSummary(p: Pick<ReturnType<typeof campaignProgress>, "queued" | "attempts" | "dialled">): string {
  const calls = pluralize(p.attempts, "call");
  if (p.dialled === null) return calls;
  return `${fmtNumber(p.dialled)} of ${fmtNumber(p.queued)} guests dialled · ${calls}`;
}

/* ── KPI trends and period comparison ─────────────────────────────────────── */

export interface TrendPoint {
  label: string;
  value: number | null;
}

/**
 * A sparkline series from daily points. Up to 31 days stay daily; longer ranges are summed
 * into 7-day buckets ending today, so a 90-day trend has 13 readable points, not 90.
 */
export function trendPoints(daily: DailyPoint[], pick: (p: DailyPoint) => number | null): TrendPoint[] {
  const size = daily.length > 31 ? 7 : 1;
  const groups: DailyPoint[][] = [];
  for (let end = daily.length; end > 0; end -= size) groups.unshift(daily.slice(Math.max(0, end - size), end));
  return groups.map((g) => {
    const sum = emptyPoint(g[g.length - 1].day, g.length === 1 ? g[0].label : `${g[0].label} – ${g[g.length - 1].label}`);
    for (const p of g) for (const k of COUNT_KEYS) sum[k] += p[k];
    return { label: sum.label, value: pick(sum) };
  });
}

export interface KpiDelta {
  direction: "up" | "down" | "flat";
  /** Signed, short: "+12", "−3 pts", "+14s". */
  text: string;
  /** Whether the change is good news; "neutral" when up is neither good nor bad. */
  tone: "positive" | "negative" | "neutral";
}

const MINUS = "−";

function toDelta(diff: number, text: string, upIsGood: boolean | null): KpiDelta {
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
  const tone = direction === "flat" || upIsGood === null ? "neutral" : (direction === "up") === upIsGood ? "positive" : "negative";
  return { direction, text, tone };
}

function signed(diff: number, abs: string): string {
  return diff > 0 ? `+${abs}` : diff < 0 ? `${MINUS}${abs}` : abs;
}

/** Change in a count. `upIsGood: null` for counts where more is neither better nor worse. */
export function countDelta(current: number, previous: number, upIsGood: boolean | null): KpiDelta {
  const diff = current - previous;
  return toDelta(diff, signed(diff, fmtNumber(Math.abs(diff))), upIsGood);
}

/** Change in a rate (0–1), in whole percentage points. Null when either period has no rate. */
export function pointsDelta(current: number | null, previous: number | null, upIsGood: boolean | null): KpiDelta | null {
  if (current === null || previous === null) return null;
  const diff = Math.round((current - previous) * 100);
  return toDelta(diff, `${signed(diff, String(Math.abs(diff)))} pts`, upIsGood);
}

/** Change in a duration in seconds. Null when either period has no value. */
export function secondsDelta(current: number | null, previous: number | null, upIsGood: boolean | null): KpiDelta | null {
  if (current === null || previous === null) return null;
  const diff = Math.round(current - previous);
  return toDelta(diff, diff === 0 ? "0s" : signed(diff, fmtDuration(Math.abs(diff))), upIsGood);
}
