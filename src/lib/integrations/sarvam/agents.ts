import { INSTRUCTION_TEMPLATE } from "@/config/agent/hotel-agent-prompt";
import { normalizeAgentConfig } from "@/lib/domain/agent-config";
import { INPUT_VARIABLES, OUTPUT_VARIABLES } from "@/config/agent/output-variables";
import type { AgentConfiguration, CampaignLanguageMode, Contact } from "@/lib/domain/types";
import type { SarvamCohortUserRecord } from "./types";

/**
 * Agent configuration support.
 *
 * Sarvam's public API (verified Dec 2026) does not expose endpoints to create or edit
 * an agent's instruction, voice or variables — those are authored in the Sarvam dashboard
 * (Build → Agent). This module therefore:
 *   1. renders the instruction text and variable spec for the admin to paste into Sarvam, and
 *   2. maps the Sarvam identifiers (app_id, app_version, connection, numbers) that campaigns need.
 */

function bulletList(items: string[]): string {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  return clean.length ? clean.map((s) => `- ${s}`).join("\n") : "- (none provided — say the team will confirm)";
}

export function renderInstruction(raw: AgentConfiguration): string {
  const config = normalizeAgentConfig(raw);
  const rooms = config.roomCategories.length
    ? config.roomCategories
        .map((r) => `- ${r.name}${r.description ? `: ${r.description}` : ""}${r.rateGuidance ? ` (rate guidance: ${r.rateGuidance})` : ""}`)
        .join("\n")
    : "- (no room categories provided — say the team will share options)";
  const faqs = config.faqs.length
    ? config.faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n")
    : "(none)";

  const values: Record<string, string> = {
    agentName: config.agentName,
    hotelName: config.hotelName,
    speakingStyle: config.speakingStyle,
    hotelIntroduction: config.hotelIntroduction || "(not provided)",
    facilities: bulletList(config.facilities),
    roomCategories: rooms,
    pricingInformation:
      config.pricingInformation.trim() || "No pricing is shared on calls. The reservations team will quote rates.",
    faqs,
    primaryLanguage: config.primaryLanguage,
    supportedLanguages: config.supportedLanguages.join(", "),
    conversationInstructions: config.conversationInstructions,
    questions: bulletList(config.questions),
    escalationInstructions: config.escalationInstructions,
  };

  return INSTRUCTION_TEMPLATE.replace(/\[\[(\w+)\]\]/g, (_, key: string) => values[key] ?? "");
}

export function renderVariableSpec(): string {
  const inputs = INPUT_VARIABLES.map((v) => `- ${v.name} — ${v.description}`).join("\n");
  const outputs = OUTPUT_VARIABLES.map(
    (v) => `- ${v.name} (${v.type}${v.values ? `: ${v.values.join(" | ")}` : ""})\n  Extraction prompt: ${v.extractionPrompt}`,
  ).join("\n");
  return `INPUT VARIABLES (Agent → Variables → Input)\n${inputs}\n\nOUTPUT VARIABLES (Agent → Variables → Output)\n${outputs}\n\nCALL GOAL (Successful when)\n- call_outcome = interested`;
}

export type AgentReadiness = { ready: true } | { ready: false; missing: string[] };

export function checkAgentReadiness(config: AgentConfiguration | null | undefined): AgentReadiness {
  if (!config) return { ready: false, missing: ["agent configuration"] };
  const missing: string[] = [];
  if (!config.sarvam?.appId) missing.push("Sarvam agent ID");
  if (!config.sarvam?.appVersion) missing.push("committed agent version");
  if (!config.sarvam?.connectionId) missing.push("Vobiz connection ID");
  if (!config.sarvam?.agentPhoneNumbers?.length) missing.push("agent phone number");
  return missing.length ? { ready: false, missing } : { ready: true };
}

/** Builds the per-contact cohort record. Values must be strings (Sarvam `app_variables`). */
export function toCohortUser(
  contact: Pick<Contact, "id" | "fullName" | "phone" | "previousEnquiry" | "preferredLanguage">,
  config: Pick<AgentConfiguration, "hotelName" | "agentName" | "primaryLanguage">,
  language: CampaignLanguageMode,
  offer?: string,
): SarvamCohortUserRecord {
  const initialLanguage = language === "contact_preference" ? contact.preferredLanguage ?? config.primaryLanguage : language;
  return {
    user_phone_number: contact.phone,
    user_identifier: contact.id,
    app_variables: {
      customer_name: contact.fullName,
      hotel_name: config.hotelName,
      agent_name: config.agentName,
      previous_enquiry: (contact.previousEnquiry ?? "").slice(0, 300),
      // Always sent (empty when the campaign has no offer) so the agent variable is never unset.
      campaign_offer: (offer ?? "").slice(0, 300),
    },
    app_overrides: { initial_language_name: initialLanguage },
  };
}
