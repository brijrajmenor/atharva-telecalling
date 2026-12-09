/**
 * Seeds the LOCAL FIREBASE EMULATORS with clearly labelled demo data so the UI can be
 * explored without Sarvam credentials. Every record carries `demo: true` and the UI
 * shows a "Demo" marker on it. Nothing here is sent to Sarvam or dials anyone.
 *
 *   npm run emulators        (terminal 1)
 *   npm run seed             (terminal 2)
 *
 * Refuses to run unless FIREBASE_DATABASE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST are set.
 */
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { DEFAULT_AGENT_CONTENT } from "../src/config/agent/hotel-agent-prompt";
import { computeEligibility } from "../src/lib/compliance";
import type {
  AgentConfiguration,
  CallOutcome,
  CallRecord,
  Campaign,
  Contact,
  ContactSource,
  FollowUp,
  Hotel,
  HotelMember,
  Lead,
  LeadStatus,
  Role,
  SarvamLanguage,
  SuppressionEntry,
  TranscriptTurn,
} from "../src/lib/domain/types";
import { maskPhone, phoneKey } from "../src/lib/phone";

/* Demo sign-in details for the emulator only. Printed at the end of the run. */
const DEMO_PASSWORD = "concierge-demo-2026";
const DEMO_USERS: { email: string; name: string; role: Role; platformAdmin?: boolean }[] = [
  { email: "admin@demo.hotel", name: "Meera Kapoor", role: "admin", platformAdmin: true },
  { email: "manager@demo.hotel", name: "Arjun Rao", role: "manager" },
  { email: "staff@demo.hotel", name: "Priya Nair", role: "staff" },
];

if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error("Refusing to seed: FIREBASE_DATABASE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST must point at the local emulators.");
  process.exit(1);
}

const projectId = process.env.FIREBASE_PROJECT_ID ?? "demo-hotel-outbound";
const databaseURL = process.env.FIREBASE_DATABASE_URL ?? `https://${projectId}-default-rtdb.firebaseio.com`;
const app = initializeApp({ projectId, databaseURL });
const auth = getAuth(app);
const db = getDatabase(app);

/* Deterministic pseudo-random numbers so every seed produces the same data. */
let seed = 20261209;
function rand(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const chance = (p: number) => rand() < p;
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;

const NOW = Date.now();
const DAY = 86_400_000;
const HOTEL_ID = "demo-banyan-udaipur";
let idCounter = 0;
const id = (prefix: string) => `${prefix}${(++idCounter).toString(36).padStart(5, "0")}${Math.floor(rand() * 1e6).toString(36)}`;

const FIRST = ["Aarav", "Vihaan", "Ananya", "Diya", "Kabir", "Ishaan", "Saanvi", "Rohan", "Neha", "Aditi", "Rahul", "Sneha", "Vikram", "Pooja", "Karan", "Riya", "Siddharth", "Kavya", "Manish", "Tanvi", "Harsh", "Meghna", "Nikhil", "Shreya", "Aakash", "Ira", "Dev", "Nandini", "Yash", "Zoya"];
const LAST = ["Sharma", "Verma", "Iyer", "Menon", "Patel", "Shah", "Reddy", "Gupta", "Mehta", "Bose", "Chatterjee", "Khanna", "Malhotra", "Desai", "Joshi", "Kulkarni", "Pillai", "Banerjee", "Agarwal", "Singh"];
const LANGS: SarvamLanguage[] = ["English", "English", "Hindi", "Hindi", "Hindi", "Gujarati", "Marathi", "Tamil"];
const SOURCES: ContactSource[] = ["website_enquiry", "website_enquiry", "phone_enquiry", "ota", "past_guest", "walk_in", "event", "referral"];
const ENQUIRIES = [
  "Asked about weekend availability for a family of four.",
  "Enquired about lake-view rooms for an anniversary.",
  "Looking for a venue for a small wedding function.",
  "Corporate offsite for 12 people in February.",
  "Stayed with us last Diwali; asked about winter offers.",
  "Wanted to know about airport pickup and breakfast.",
  "",
];

function phoneFor(i: number): string {
  // Demo-only numbers in a fixed block; the demo hotel can never dial (calling is disabled).
  return `+9198700${(10000 + i * 37).toString().slice(-5)}`;
}

async function resetEmulator() {
  await db.ref().set(null);
  const { users } = await auth.listUsers(1000);
  if (users.length) await auth.deleteUsers(users.map((u) => u.uid));
}

async function main() {
  console.log(`Seeding emulator project "${projectId}"…`);
  await resetEmulator();
  const updates: Record<string, unknown> = {};

  /* ---------------- Users & hotel ---------------- */
  const uids: Record<Role, string> = { admin: "", manager: "", staff: "" };
  for (const u of DEMO_USERS) {
    const created = await auth.createUser({ email: u.email, password: DEMO_PASSWORD, displayName: u.name, emailVerified: true });
    uids[u.role] = created.uid;
    updates[`users/${created.uid}`] = {
      email: u.email,
      displayName: u.name,
      hotels: { [HOTEL_ID]: true },
      defaultHotelId: HOTEL_ID,
      ...(u.platformAdmin ? { platformAdmin: true } : {}),
      createdAt: NOW,
      updatedAt: NOW,
    };
    const member: HotelMember = { uid: created.uid, email: u.email, displayName: u.name, role: u.role, addedAt: NOW - 40 * DAY, addedBy: "seed" };
    updates[`hotelMembers/${HOTEL_ID}/${created.uid}`] = member;
  }

  const hotel: Hotel = {
    id: HOTEL_ID,
    name: "The Banyan Retreat",
    city: "Udaipur",
    timezone: "Asia/Kolkata",
    contactPhone: "+912942000000",
    demo: true,
    createdAt: NOW - 60 * DAY,
    updatedAt: NOW,
  };
  updates[`hotels/${HOTEL_ID}`] = hotel;
  updates[`settings/${HOTEL_ID}`] = {
    callingHours: { start: "10:00", end: "19:00" },
    recording: { accessEnabled: false, retentionNote: "Recordings are kept for 30 days in Sarvam (data retention settings)." },
    vobiz: { status: "not_configured" },
    compliance: {
      dltRegistered: true,
      numberEligibilityVerified: false,
      consentPolicyConfirmed: true,
      ndncProcessConfirmed: true,
      aiAndRecordingDisclosureConfirmed: true,
      providerPoliciesReviewed: false,
      notes: "Waiting for Vobiz to confirm the 160-series number allocation.",
    },
    updatedAt: NOW,
  };

  /* ---------------- Agent configuration ---------------- */
  const agentId = "demo-agent-reservations";
  const agent: AgentConfiguration = {
    id: agentId,
    label: "Reservations — English & Hindi",
    agentName: DEFAULT_AGENT_CONTENT.agentName,
    hotelName: hotel.name,
    hotelIntroduction:
      "A 48-room heritage retreat on the banks of Lake Pichola, ten minutes from the City Palace. Known for rooftop dining, a courtyard pool and curated old-city walks.",
    primaryLanguage: "English",
    supportedLanguages: ["English", "Hindi", "Gujarati", "Marathi"],
    voice: "Configured in Sarvam",
    speakingStyle: DEFAULT_AGENT_CONTENT.speakingStyle,
    greeting: DEFAULT_AGENT_CONTENT.greeting,
    conversationInstructions: DEFAULT_AGENT_CONTENT.conversationInstructions,
    questions: [...DEFAULT_AGENT_CONTENT.questions],
    facilities: ["Courtyard swimming pool", "Rooftop restaurant with lake view", "Spa (by appointment)", "Airport transfers on request", "Free Wi-Fi"],
    roomCategories: [
      { name: "Heritage Room", description: "Courtyard-facing, 28 m², king or twin beds." },
      { name: "Lake View Room", description: "Balcony overlooking Lake Pichola, 32 m²." },
      { name: "Haveli Suite", description: "Separate living area, lake view, up to 3 adults." },
    ],
    pricingInformation: "Do not quote rates. The reservations team shares the exact rate for the guest's dates, including taxes and any applicable offers.",
    faqs: [
      { question: "What are the check-in and check-out times?", answer: "Check-in is from 2 pm and check-out is until 11 am." },
      { question: "Is breakfast included?", answer: "Breakfast inclusion depends on the rate plan; the team will confirm when they share the rate." },
    ],
    escalationInstructions: DEFAULT_AGENT_CONTENT.escalationInstructions,
    sarvam: {},
    createdAt: NOW - 30 * DAY,
    updatedAt: NOW - 2 * DAY,
    updatedBy: uids.manager,
  };
  updates[`agentConfigurations/${HOTEL_ID}/${agentId}`] = agent;

  /* ---------------- Contacts ---------------- */
  const contacts: Contact[] = [];
  const suppressedKeys = new Set<string>();
  for (let i = 0; i < 72; i++) {
    const phone = phoneFor(i);
    const consentStatus = i % 17 === 5 ? "pending" : i % 23 === 7 ? "unknown" : i % 29 === 11 ? "revoked" : "granted";
    const dndStatus = i % 19 === 3 ? "registered" : i % 4 === 0 ? "not_checked" : "clear";
    const suppressed = i === 9 || i === 40;
    if (suppressed) suppressedKeys.add(phoneKey(phone));
    const elig = computeEligibility({ phone, consentStatus, dndStatus, suppressed });
    const createdAt = NOW - int(12, 70) * DAY;
    const c: Contact = {
      id: `demo-contact-${i.toString().padStart(3, "0")}`,
      fullName: `${pick(FIRST)} ${pick(LAST)}`,
      phone,
      preferredLanguage: pick(LANGS),
      previousEnquiry: pick(ENQUIRIES) || undefined,
      source: pick(SOURCES),
      consent: {
        status: consentStatus,
        method: consentStatus === "granted" ? pick(["Website enquiry form checkbox", "Verbal consent on enquiry call", "Booking form opt-in"]) : undefined,
        capturedAt: consentStatus === "granted" ? createdAt : undefined,
        recordedBy: uids.manager,
        recordedAt: createdAt,
      },
      dndStatus,
      eligible: elig.eligible,
      ineligibleReasons: elig.reasons.length ? elig.reasons : undefined,
      demo: true,
      createdAt,
      updatedAt: createdAt,
      createdBy: uids.manager,
    };
    if (i % 6 === 0) c.email = `${c.fullName.split(" ")[0].toLowerCase()}.${i}@example.com`;
    contacts.push(JSON.parse(JSON.stringify(c)));
  }

  /* ---------------- Campaigns ---------------- */
  const campaignDefs = [
    { id: "demo-campaign-diwali", name: "Diwali weekend enquiries", status: "completed" as const, startDaysAgo: 28, endDaysAgo: 14, share: 0.45 },
    { id: "demo-campaign-winter", name: "Winter getaway follow-ups", status: "running" as const, startDaysAgo: 9, endDaysAgo: -12, share: 0.55 },
    { id: "demo-campaign-wedding", name: "Wedding season venue leads", status: "draft" as const, startDaysAgo: -3, endDaysAgo: -20, share: 0 },
  ];
  const campaigns: Campaign[] = campaignDefs.map((d) => ({
    id: d.id,
    name: d.name,
    description:
      d.status === "draft"
        ? "Guests who enquired about wedding and event packages."
        : "Guests who enquired on the website or by phone and agreed to a call back.",
    agentConfigId: agentId,
    contactSelection: { mode: "all_eligible" },
    language: "contact_preference",
    schedule: {
      startAt: new Date(NOW - d.startDaysAgo * DAY).toISOString(),
      endAt: new Date(NOW - d.endDaysAgo * DAY).toISOString(),
      timezone: "Asia/Kolkata",
      allowedStartTime: "10:00",
      allowedEndTime: "19:00",
      allowedDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    },
    attemptsPerSecond: 0.5,
    maxRetries: 2,
    retryIntervalMinutes: 120,
    retryOn: { noAnswer: true, busy: true, failed: false },
    status: d.status,
    stats: {},
    history: {
      h1: { at: NOW - (d.startDaysAgo + 2) * DAY, by: "Arjun Rao", action: "Created" },
      ...(d.status !== "draft" ? { h2: { at: NOW - d.startDaysAgo * DAY, by: "Meera Kapoor", action: "Launched" } } : {}),
      ...(d.status === "completed" ? { h3: { at: NOW - d.endDaysAgo * DAY, by: "Sarvam", action: "Completed" } } : {}),
    },
    demo: true,
    launchedAt: d.status !== "draft" ? NOW - d.startDaysAgo * DAY : undefined,
    createdAt: NOW - (d.startDaysAgo + 2) * DAY,
    updatedAt: NOW - Math.max(0, d.endDaysAgo) * DAY,
    createdBy: uids.manager,
  }));

  /* ---------------- Calls, leads, follow-ups ---------------- */
  const eligible = contacts.filter((c) => c.eligible);
  const calls: CallRecord[] = [];
  const leads: Lead[] = [];
  const followUps: FollowUp[] = [];
  const leadByContact = new Map<string, Lead>();

  const outcomeWeights: [CallOutcome, number][] = [
    ["interested", 0.34],
    ["callback_requested", 0.16],
    ["not_interested", 0.24],
    ["human_requested", 0.06],
    ["wrong_number", 0.04],
    ["opted_out", 0.04],
    ["unknown", 0.04],
    ["no_conversation", 0.08],
  ];
  function weightedOutcome(): CallOutcome {
    let r = rand();
    for (const [o, w] of outcomeWeights) {
      if ((r -= w) <= 0) return o;
    }
    return "not_interested";
  }

  function transcriptFor(c: Contact, outcome: CallOutcome, checkIn?: string, checkOut?: string, adults?: number): TranscriptTurn[] {
    const first = c.fullName.split(" ")[0];
    const t: TranscriptTurn[] = [
      { role: "agent", text: `Hello! Am I speaking with ${first}? My name is Aisha, an AI assistant calling on behalf of The Banyan Retreat. This call may be recorded for quality. We're reaching out about your interest in staying with us — are you planning a hotel booking?` },
    ];
    switch (outcome) {
      case "interested":
        t.push(
          { role: "user", text: "Yes, we were thinking of coming over for a few days." },
          { role: "agent", text: "Lovely. Which dates are you planning to stay?" },
          { role: "user", text: `Check-in ${checkIn} and we'd leave on ${checkOut}.` },
          { role: "agent", text: "Got it. How many adults and children will be staying?" },
          { role: "user", text: `${adults} adults, no children.` },
          { role: "agent", text: "Do you have a preferred room category, or a budget per night in mind?" },
          { role: "user", text: "A lake view room if possible, around eight thousand a night." },
          { role: "agent", text: `Thank you. So that's ${checkIn} to ${checkOut} for ${adults} adults, a lake view room, around eight thousand rupees a night. Our reservations team will call you to confirm availability and the final rate. Thank you for your time!` },
        );
        break;
      case "callback_requested":
        t.push(
          { role: "user", text: "I'm driving right now, can you call me tomorrow evening?" },
          { role: "agent", text: "Of course. Would around 6 pm tomorrow work?" },
          { role: "user", text: "Yes, six is fine." },
          { role: "agent", text: "Noted — we'll call you tomorrow around 6 pm. Drive safe!" },
        );
        break;
      case "not_interested":
        t.push({ role: "user", text: "No, we've already made other plans, thanks." }, { role: "agent", text: "Understood, thank you for letting me know. Have a lovely day!" });
        break;
      case "human_requested":
        t.push(
          { role: "user", text: "Can I speak to someone at the hotel about a group booking?" },
          { role: "agent", text: "Certainly. A member of our reservations team will call you back. When is a good time?" },
          { role: "user", text: "Anytime after 4 pm today." },
        );
        break;
      case "wrong_number":
        t.push({ role: "user", text: `There's no ${first} here, you have the wrong number.` }, { role: "agent", text: "I'm sorry for the disturbance. Have a good day." });
        break;
      case "opted_out":
        t.push({ role: "user", text: "Please don't call this number again." }, { role: "agent", text: "I'm sorry for the disturbance. I'll make sure you aren't called again. Goodbye." });
        break;
      case "unknown":
        t.push({ role: "user", text: "Hmm, maybe, I'm not sure… let me think." }, { role: "agent", text: "No problem at all. Our team can share more details whenever you're ready." });
        break;
      default:
        break;
    }
    return t;
  }

  const fmtISODate = (ts: number) => new Date(ts).toISOString().slice(0, 10);

  for (const camp of campaigns.filter((c) => c.status !== "draft")) {
    const def = campaignDefs.find((d) => d.id === camp.id)!;
    const roster = eligible.filter((_, i) => (def.id === "demo-campaign-diwali" ? i % 2 === 0 : true)).slice(0, def.id === "demo-campaign-diwali" ? 30 : 40);
    const stats = { contactsQueued: roster.length, contactsExcluded: contacts.length - roster.length, attempts: 0, guestsDialled: 0, connected: 0, notConnected: 0, interested: 0, qualified: 0, callbacks: 0, optOuts: 0, totalDurationSec: 0, lastEventAt: 0 };
    const windowStart = NOW - def.startDaysAgo * DAY;
    const windowEnd = Math.min(NOW - 2 * 3600_000, NOW - Math.max(0, def.endDaysAgo) * DAY);
    const attemptedShare = def.id === "demo-campaign-winter" ? 0.7 : 1;

    roster.forEach((contact, idx) => {
      if (idx / roster.length > attemptedShare) return;
      const attemptsForContact = chance(0.3) ? 2 : 1;
      stats.guestsDialled += 1;
      updates[`campaignDialled/${HOTEL_ID}/${camp.id}/${contact.id}`] = windowStart;
      for (let a = 0; a < attemptsForContact; a++) {
        const initiatedAt = Math.floor(windowStart + rand() * (windowEnd - windowStart));
        const connectivity = a === 0 && attemptsForContact === 2 ? pick(["no_answer", "busy"] as const) : chance(0.8) ? "connected" : pick(["no_answer", "busy", "failed"] as const);
        const connected = connectivity === "connected";
        let outcome: CallOutcome = connected ? weightedOutcome() : "no_conversation";
        if (connected && outcome === "no_conversation") outcome = "not_interested";
        const checkInTs = NOW + int(5, 70) * DAY;
        const nights = int(1, 4);
        const checkIn = fmtISODate(checkInTs);
        const checkOut = fmtISODate(checkInTs + nights * DAY);
        const adults = int(1, 4);
        const durationSec = connected ? (outcome === "interested" ? int(110, 260) : int(25, 95)) : undefined;
        const callId = id("demo-call-");
        const call: CallRecord = {
          id: callId,
          source: "campaign",
          campaignId: camp.id,
          contactId: contact.id,
          contactName: contact.fullName,
          phoneMasked: maskPhone(contact.phone),
          status: connected ? "connected" : connectivity,
          outcome,
          extractionSource: connected ? (outcome === "unknown" ? "none" : "sarvam_output_variables") : "none",
          durationSec,
          startedAt: connected ? initiatedAt + 8000 : undefined,
          endedAt: connected ? initiatedAt + 8000 + (durationSec ?? 0) * 1000 : undefined,
          initiatedAt,
          retryAttempt: a,
          language: contact.preferredLanguage,
          transcript: connected ? transcriptFor(contact, outcome, checkIn, checkOut, adults) : undefined,
          extracted:
            connected && outcome === "interested"
              ? { checkInDate: checkIn, checkOutDate: checkOut, adults, children: 0, rooms: 1, roomPreference: "Lake View Room", budgetPerNight: "₹8,000", purposeOfVisit: pick(["Leisure", "Anniversary", "Family holiday", "Business"]), preferredLanguage: contact.preferredLanguage }
              : connected && (outcome === "callback_requested" || outcome === "human_requested")
                ? { callbackTime: outcome === "callback_requested" ? "Tomorrow around 6 pm" : "Today after 4 pm", preferredLanguage: contact.preferredLanguage }
                : undefined,
          sarvam: {
            appId: "demo-app",
            appVersion: 3,
            completionStatus: "completed",
            connectivityStatus: connectivity,
            failureReason: connectivity === "failed" ? "Network error from carrier" : undefined,
          },
          demo: true,
          createdAt: initiatedAt,
          updatedAt: initiatedAt,
        };
        calls.push(JSON.parse(JSON.stringify(call)));

        stats.attempts += 1;
        stats.lastEventAt = Math.max(stats.lastEventAt, initiatedAt);
        if (connected) {
          stats.connected += 1;
          stats.totalDurationSec += durationSec ?? 0;
        } else stats.notConnected += 1;
        if (outcome === "interested") stats.interested += 1;
        if (outcome === "callback_requested") stats.callbacks += 1;
        if (outcome === "opted_out") {
          stats.optOuts += 1;
          suppressedKeys.add(phoneKey(contact.phone));
          updates[`suppressionList/${HOTEL_ID}/${phoneKey(contact.phone)}`] = {
            phone: contact.phone,
            reason: "opt_out",
            source: "call",
            callId,
            contactId: contact.id,
            createdAt: initiatedAt,
            createdBy: "system:sarvam-webhook",
          } satisfies SuppressionEntry;
          contact.consent = { ...contact.consent, status: "revoked" };
          contact.eligible = false;
          contact.ineligibleReasons = ["consent_revoked", "suppressed"];
        }

        contact.lastContactedAt = Math.max(contact.lastContactedAt ?? 0, initiatedAt);
        contact.callCount = (contact.callCount ?? 0) + 1;
        contact.lastOutcome = outcome;

        if (connected && ["interested", "callback_requested", "human_requested"].includes(outcome) && !leadByContact.has(contact.id)) {
          const qualified = outcome === "interested";
          let status: LeadStatus = qualified ? "qualified" : "callback_requested";
          const r = rand();
          if (qualified && r < 0.2) status = "booking_pending";
          else if (qualified && r < 0.32) status = "booking_confirmed";
          else if (qualified && r < 0.4) status = "follow_up_required";
          else if (!qualified && r < 0.3) status = "closed";
          if (qualified) stats.qualified += 1;
          const leadId = id("demo-lead-");
          const lead: Lead = {
            id: leadId,
            contactId: contact.id,
            customerName: contact.fullName,
            phone: contact.phone,
            status,
            source: "ai_call",
            campaignId: camp.id,
            callId,
            ...(call.extracted ?? {}),
            assignedTo: chance(0.6) ? uids.staff : chance(0.5) ? uids.manager : undefined,
            notes:
              status === "booking_confirmed"
                ? { n1: { text: "Rate shared on WhatsApp; guest paid the advance.", by: uids.staff, byName: "Priya Nair", at: initiatedAt + 2 * DAY } }
                : undefined,
            bookingConfirmation:
              status === "booking_confirmed" ? { reference: `BNY-${int(41000, 49999)}`, confirmedBy: uids.staff, confirmedAt: Math.min(NOW - 3600_000, initiatedAt + 2 * DAY) } : undefined,
            demo: true,
            createdAt: initiatedAt + 60_000,
            updatedAt: initiatedAt + 60_000,
          };
          const clean = JSON.parse(JSON.stringify(lead)) as Lead;
          leads.push(clean);
          leadByContact.set(contact.id, clean);
          call.leadId = leadId;
          calls[calls.length - 1].leadId = leadId;

          if (["callback_requested", "follow_up_required", "booking_pending", "qualified"].includes(status) && chance(0.75)) {
            const due = NOW + int(-3, 5) * DAY + int(1, 8) * 3600_000;
            const f: FollowUp = {
              id: id("demo-fu-"),
              leadId,
              customerName: clean.customerName,
              dueAt: due,
              assignedTo: clean.assignedTo ?? uids.staff,
              note: status === "callback_requested" ? "Guest asked for a call back." : "Share rate and availability for requested dates.",
              status: "open",
              createdAt: initiatedAt + 120_000,
              createdBy: uids.manager,
            };
            followUps.push(f);
            clean.nextFollowUpAt = due;
          }
        }
      }
    });
    camp.stats = stats;
  }

  // Two test calls: one awaiting a result (shows on Live activity), one completed.
  const testDialing: CallRecord = {
    id: "demo-call-test-live",
    source: "test",
    contactName: "Front desk (test)",
    phoneMasked: "+91 98•••••001",
    status: "dialing",
    outcome: "unknown",
    initiatedAt: NOW - 70_000,
    sarvam: { attemptId: "demo-attempt", appId: "demo-app", appVersion: 3 },
    demo: true,
    createdAt: NOW - 70_000,
    updatedAt: NOW - 70_000,
  };
  calls.push(testDialing);

  // Manual lead from a walk-in.
  const walkIn = contacts.find((c) => c.source === "walk_in" && !leadByContact.has(c.id));
  if (walkIn) {
    const leadId = "demo-lead-manual";
    leads.push({
      id: leadId,
      contactId: walkIn.id,
      customerName: walkIn.fullName,
      phone: walkIn.phone,
      status: "new",
      source: "manual",
      checkInDate: fmtISODate(NOW + 21 * DAY),
      checkOutDate: fmtISODate(NOW + 23 * DAY),
      adults: 2,
      children: 1,
      rooms: 1,
      purposeOfVisit: "Family holiday",
      customerComments: "Walked in to ask about the Haveli Suite.",
      demo: true,
      createdAt: NOW - 5 * 3600_000,
      updatedAt: NOW - 5 * 3600_000,
    });
  }

  // Manual suppression entries.
  for (const i of [9, 40]) {
    const c = contacts[i];
    updates[`suppressionList/${HOTEL_ID}/${phoneKey(c.phone)}`] = {
      phone: c.phone,
      reason: i === 9 ? "dnd_registered" : "complaint",
      source: "manual",
      note: i === 9 ? "Found on NDNC during monthly scrub." : "Complained about repeated calls from another vendor.",
      contactId: c.id,
      createdAt: NOW - 20 * DAY,
      createdBy: uids.admin,
    } satisfies SuppressionEntry;
  }

  for (const c of contacts) {
    updates[`contacts/${HOTEL_ID}/${c.id}`] = c;
    updates[`contactPhoneIndex/${HOTEL_ID}/${phoneKey(c.phone)}`] = c.id;
  }
  for (const c of campaigns) updates[`campaigns/${HOTEL_ID}/${c.id}`] = JSON.parse(JSON.stringify(c));
  for (const c of calls) updates[`calls/${HOTEL_ID}/${c.id}`] = c;
  for (const l of leads) {
    updates[`leads/${HOTEL_ID}/${l.id}`] = l;
    if (l.contactId) updates[`leadByContact/${HOTEL_ID}/${l.contactId}`] = l.id;
  }
  for (const f of followUps) updates[`followUps/${HOTEL_ID}/${f.id}`] = f;

  await db.ref().update(updates);

  console.log(
    `\nSeeded: 1 hotel, ${contacts.length} contacts, ${campaigns.length} campaigns, ${calls.length} calls, ${leads.length} leads, ${followUps.length} follow-ups.`,
  );
  console.log("\nDemo sign-in (emulator only):");
  for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
  console.log(`  password ${DEMO_PASSWORD}\n`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
