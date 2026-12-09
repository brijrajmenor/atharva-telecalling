import { describe, expect, it } from "vitest";
import { DEFAULT_AGENT_CONTENT } from "@/config/agent/hotel-agent-prompt";
import { INPUT_VARIABLES, OUTPUT_VARIABLES } from "@/config/agent/output-variables";
import type { AgentConfiguration } from "@/lib/domain/types";
import { checkAgentReadiness, renderInstruction, renderVariableSpec, toCohortUser } from "@/lib/integrations/sarvam/agents";

const config: AgentConfiguration = {
  id: "a",
  label: "Reservations",
  agentName: "Aisha",
  hotelName: "The Banyan Retreat",
  hotelIntroduction: "A lakeside hotel.",
  primaryLanguage: "English",
  supportedLanguages: ["English", "Hindi"],
  voice: "",
  speakingStyle: DEFAULT_AGENT_CONTENT.speakingStyle,
  greeting: DEFAULT_AGENT_CONTENT.greeting,
  conversationInstructions: DEFAULT_AGENT_CONTENT.conversationInstructions,
  questions: [...DEFAULT_AGENT_CONTENT.questions],
  facilities: ["Pool"],
  roomCategories: [{ name: "Deluxe", rateGuidance: "From ₹6,500" }],
  pricingInformation: "",
  faqs: [{ question: "Check-in time?", answer: "2 pm" }],
  escalationInstructions: DEFAULT_AGENT_CONTENT.escalationInstructions,
  sarvam: {},
  createdAt: 0,
  updatedAt: 0,
  updatedBy: "x",
};

describe("renderInstruction", () => {
  const text = renderInstruction(config);

  it("fills every [[field]] placeholder", () => {
    expect(text).not.toMatch(/\[\[\w+\]\]/);
    expect(text).toContain("You are Aisha, an AI reservations assistant calling on behalf of The Banyan Retreat.");
    expect(text).toContain("- Deluxe (rate guidance: From ₹6,500)");
  });

  it("keeps Sarvam {{variables}} for per-call values", () => {
    expect(text).toContain("{{customer_name}}");
  });

  it("forbids confirming bookings and requires AI disclosure", () => {
    expect(text).toMatch(/Never say a booking is confirmed/);
    expect(text).toMatch(/identify yourself as an AI assistant/);
  });

  it("falls back to 'the team will quote' when no pricing is given", () => {
    expect(text).toContain("No pricing is shared on calls");
  });
});

describe("variables", () => {
  it("lists every input and output variable by exact name", () => {
    const spec = renderVariableSpec();
    for (const v of [...INPUT_VARIABLES, ...OUTPUT_VARIABLES]) expect(spec).toContain(v.name);
  });

  it("only uses input variables the greeting can reference", () => {
    const names = new Set<string>(INPUT_VARIABLES.map((v) => v.name));
    for (const [, name] of DEFAULT_AGENT_CONTENT.greeting.matchAll(/\{\{(\w+)\}\}/g)) expect(names.has(name)).toBe(true);
  });
});

describe("readiness and cohort records", () => {
  it("lists what's missing before a campaign can run", () => {
    expect(checkAgentReadiness(config)).toEqual({
      ready: false,
      missing: ["Sarvam agent ID", "committed agent version", "Vobiz connection ID", "agent phone number"],
    });
    expect(
      checkAgentReadiness({ ...config, sarvam: { appId: "x", appVersion: 2, connectionId: "c", agentPhoneNumbers: ["+919800000000"] } }),
    ).toEqual({ ready: true });
  });

  it("builds string-only cohort variables and picks the language", () => {
    const contact = { id: "c1", fullName: "Asha", phone: "+919876543210", preferredLanguage: "Hindi" as const, previousEnquiry: "x".repeat(400) };
    const rec = toCohortUser(contact, config, "contact_preference");
    expect(rec.app_overrides?.initial_language_name).toBe("Hindi");
    expect(Object.values(rec.app_variables ?? {}).every((v) => typeof v === "string")).toBe(true);
    expect(String(rec.app_variables?.previous_enquiry)).toHaveLength(300);
    expect(toCohortUser(contact, config, "English").app_overrides?.initial_language_name).toBe("English");
  });

  it("always sends campaign_offer as a string, empty when the campaign has none", () => {
    const contact = { id: "c1", fullName: "Asha", phone: "+919876543210" };
    expect(toCohortUser(contact, config, "English").app_variables?.campaign_offer).toBe("");
    expect(toCohortUser(contact, config, "English", "Free dinner for two").app_variables?.campaign_offer).toBe("Free dinner for two");
    expect(String(toCohortUser(contact, config, "English", "x".repeat(400)).app_variables?.campaign_offer)).toHaveLength(300);
  });
});

describe("configurations read back from the Realtime Database", () => {
  it("renders when empty lists were dropped on save", () => {
    // RTDB stores no empty arrays, so a config saved without rooms or FAQs loses those keys.
    const stored = { ...config } as Partial<AgentConfiguration>;
    delete stored.roomCategories;
    delete stored.faqs;
    delete stored.facilities;
    expect(() => renderInstruction(stored as AgentConfiguration)).not.toThrow();
  });
});
