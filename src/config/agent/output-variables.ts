/**
 * Output variables the Sarvam agent must define (Agent → Variables → Output variables).
 *
 * Sarvam extracts these with an LLM after each call ends and returns them in the
 * campaign webhook as `output_agent_variables` / `final_agent_variables`. This app
 * reads them by name, so the names here must match the Sarvam agent exactly.
 *
 * Edit this file to change what is collected; then update the agent in Sarvam to match.
 */

export interface OutputVariableSpec {
  name: string;
  type: "String" | "Enum";
  values?: string[];
  extractionPrompt: string;
}

export const CALL_OUTCOME_VALUES = [
  "interested",
  "callback_requested",
  "human_requested",
  "not_interested",
  "opted_out",
  "wrong_number",
  "no_conversation",
] as const;

export const OUTPUT_VARIABLES: OutputVariableSpec[] = [
  {
    name: "call_outcome",
    type: "Enum",
    values: [...CALL_OUTCOME_VALUES],
    extractionPrompt:
      "Classify the call. interested: the customer is planning or considering a stay. callback_requested: they asked to be called back later. human_requested: they asked to speak with a person at the hotel. not_interested: they declined. opted_out: they asked not to be called again or to remove their number. wrong_number: the person is not the intended customer. no_conversation: voicemail, silence or the call ended before a real conversation. If more than one applies, prefer opted_out, then wrong_number.",
  },
  {
    name: "check_in_date",
    type: "String",
    extractionPrompt:
      "Check-in date the customer mentioned, as YYYY-MM-DD if a full date is clear, otherwise the customer's own words (e.g. 'second week of March'). Empty if not discussed.",
  },
  {
    name: "check_out_date",
    type: "String",
    extractionPrompt:
      "Check-out date, as YYYY-MM-DD if clear, otherwise the customer's words. If only the number of nights was given, write e.g. '3 nights'. Empty if not discussed.",
  },
  {
    name: "adults",
    type: "String",
    extractionPrompt: "Number of adults staying, digits only. Empty if not discussed.",
  },
  {
    name: "children",
    type: "String",
    extractionPrompt: "Number of children staying, digits only. 0 if the customer said no children. Empty if not discussed.",
  },
  {
    name: "rooms",
    type: "String",
    extractionPrompt: "Number of rooms required, digits only. Empty if not discussed.",
  },
  {
    name: "room_preference",
    type: "String",
    extractionPrompt: "Preferred room category or features (e.g. 'deluxe, twin beds, high floor'). Empty if none.",
  },
  {
    name: "budget_per_night",
    type: "String",
    extractionPrompt: "Budget per night in the customer's words, including currency if said (e.g. '₹5,000–6,000'). Empty if not discussed.",
  },
  {
    name: "purpose_of_visit",
    type: "String",
    extractionPrompt: "Purpose of the stay: business, leisure, wedding, event, medical, or the customer's own description. Empty if not discussed.",
  },
  {
    name: "special_requirements",
    type: "String",
    extractionPrompt: "Any special requests (accessibility, early check-in, airport pickup, dietary, celebrations). Empty if none.",
  },
  {
    name: "preferred_language",
    type: "String",
    extractionPrompt: "Language the customer preferred to speak in (e.g. Hindi, English). Empty if unclear.",
  },
  {
    name: "callback_time",
    type: "String",
    extractionPrompt: "When the customer asked to be called back, in their words or ISO date-time. Empty if not requested.",
  },
  {
    name: "customer_comments",
    type: "String",
    extractionPrompt:
      "One or two sentences summarising anything else staff should know: questions the agent could not answer (prices, availability, discounts), objections, or context. Do not invent details.",
  },
];

/** Input variables passed per contact from this app via the campaign cohort (`app_variables`). */
export const INPUT_VARIABLES = [
  { name: "customer_name", description: "Customer's full name as stored in the contact list." },
  { name: "hotel_name", description: "Hotel name from the agent configuration." },
  { name: "agent_name", description: "Name the agent introduces itself with." },
  { name: "previous_enquiry", description: "Short note about the customer's earlier enquiry (may be empty)." },
  { name: "campaign_offer", description: "Approved offer for this campaign, set on the campaign in this app (empty when there is none)." },
] as const;
