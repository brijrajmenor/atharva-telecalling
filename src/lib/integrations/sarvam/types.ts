/**
 * Types for the Sarvam Voice Agents (Samvaad) REST API.
 *
 * Source of truth: the official OpenAPI spec at https://docs.sarvam.ai/openapi/voice-agents.json
 * and the Voice Agents API reference (verified December 2026). Only fields we use are typed;
 * do not add endpoints or fields here that are not in the official documentation.
 */

export type SarvamLanguageName =
  | "Bengali"
  | "Gujarati"
  | "Kannada"
  | "Malayalam"
  | "Tamil"
  | "Telugu"
  | "Punjabi"
  | "Sanskrit"
  | "Odia"
  | "Marathi"
  | "Hindi"
  | "English"
  | "Assamese";

export type SarvamDayOfWeek =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday"
  | "Sunday";

/** Campaign lifecycle: scheduled → active → ended; paused/cancelled at any point. */
export type SarvamCampaignStatus = "scheduled" | "active" | "paused" | "ended" | "cancelled";
export type SarvamCampaignAction = "pause" | "resume" | "cancel";

/**
 * Note on `connection_configs`: the published schema lists `{connection_id, agent_phone_number}`,
 * while every worked example in the docs (Create Campaign, phone rotation) sends
 * `{connection_id, phone_numbers: [...], weight}`. We follow the worked examples; if Sarvam
 * rejects the shape with a 422, the error detail is surfaced to the admin verbatim.
 */
export interface SarvamCampaignConnectionConfig {
  connection_id: string;
  phone_numbers: string[];
  weight?: number;
}

export interface SarvamBaseRetryConfig {
  enabled: boolean;
}

export interface SarvamRetryConfig {
  /** 0–20 */
  max_retries: number;
  retry_on?: {
    busy?: SarvamBaseRetryConfig | null;
    failed?: SarvamBaseRetryConfig | null;
    no_answer?: SarvamBaseRetryConfig | null;
    short_duration?: { enabled: boolean; threshold_seconds: number } | null;
  };
  retry_interval_minutes?: number | number[];
}

/** Exactly one of `url` / `webhook_id`. Only `webhook_id` deliveries are HMAC-signed. */
export type SarvamWebhookTarget =
  | { url: string; metadata?: Record<string, unknown> | null }
  | { webhook_id: string; metadata?: Record<string, unknown> | null };

export interface SarvamCampaignAppConfig {
  app_id: string;
  app_version: number;
  app_type?: "agent";
  /** 0.1–500 dials per second, shared with every other dialer in the org. */
  attempts_per_second: number;
  connection_configs: SarvamCampaignConnectionConfig[];
  retry_config: SarvamRetryConfig;
  phone_rotation?: { agent?: boolean };
  webhook_config?: SarvamWebhookTarget | null;
}

export interface SarvamAllowedSchedule {
  timezone?: string;
  /** HH:MM 24h */
  allowed_start_time: string;
  allowed_end_time: string;
  allowed_days: SarvamDayOfWeek[];
}

export interface SarvamCreateCampaignRequest {
  /** Alphanumeric, hyphens, underscores, spaces. Max 50 chars. */
  name: string;
  /** Max 150 chars. */
  description?: string | null;
  app_config: SarvamCampaignAppConfig;
  start_timestamp: string;
  end_timestamp: string;
  allowed_schedule: SarvamAllowedSchedule;
}

export type SarvamUpdateCampaignRequest = Partial<
  Pick<SarvamCreateCampaignRequest, "name" | "description" | "end_timestamp" | "allowed_schedule">
> & { app_config?: SarvamCampaignAppConfig | null };

export interface SarvamCampaign {
  name: string;
  campaign_id: string;
  status: SarvamCampaignStatus;
  description?: string | null;
  app_id: string;
  app_version?: number | null;
  created_at: string;
  updated_at: string;
  start_timestamp?: string;
  end_timestamp?: string;
}

export interface SarvamCohortUserRecord {
  /** E.164; 10-digit Indian numbers are also accepted. */
  user_phone_number: string;
  user_identifier?: string | null;
  /** Keys must match variables configured on the agent. Values must be strings. */
  app_variables?: Record<string, string>;
  /** Supported keys: initial_language_name, initial_state_name, initial_bot_message. */
  app_overrides?: Record<string, string>;
}

export interface SarvamStreamCohortRequest {
  /** 1–50 chars: letters, numbers, spaces, underscores, hyphens. */
  name: string;
  /** 1–1000 users per request. */
  users: SarvamCohortUserRecord[];
}

export interface SarvamCohort {
  name: string;
  cohort_id: string;
  status: "processing" | "completed" | "failed";
  cohort_category: "cohort" | "stop_file";
  result?: { total_records: number; valid_records: number; rejected_records: number } | null;
}

export interface SarvamOutboundRequest {
  app_config: {
    app_id: string;
    app_version: number;
    connection_config: { connection_id: string; agent_phone_number: string };
    agent_variables?: Record<string, unknown> | null;
    app_type?: "agent";
    app_overrides?: {
      initial_bot_message?: string | null;
      initial_state_name?: string | null;
      initial_language_name?: SarvamLanguageName | null;
    } | null;
  };
  user_config: { user_phone_number: string };
  /** Instant outbound accepts an inline URL only (unsigned). */
  webhook_config?: { url: string; metadata?: Record<string, unknown> | null } | null;
}

export interface SarvamOutboundResponse {
  attempt_id: string;
}

export interface SarvamTranscriptEntry {
  role: "agent" | "user";
  text: string;
}

export interface SarvamInteraction {
  interaction_id?: string | null;
  job_id?: string | null;
  user_identifier?: string | null;
  duration_in_seconds?: number | null;
  start_datetime?: string | null;
  end_datetime?: string | null;
  language_name?: string | null;
  campaign_id?: string | null;
  failure_reason?: string | null;
  ended_by?: string | null;
  agent_variables?: Record<string, unknown> | null;
  original_transcript?: SarvamTranscriptEntry[];
  translate_transcript?: SarvamTranscriptEntry[];
  goal_overall_status?: "passed" | "failed" | "not_evaluated" | "no_criteria" | null;
}

export interface SarvamPaginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  next_page_uri?: string | null;
  prev_page_uri?: string | null;
}

export interface SarvamInteractionTranscript {
  interaction_id: string;
  messages: { turn_id: number; role: "assistant" | "user"; content: string; language_name: string }[];
}
