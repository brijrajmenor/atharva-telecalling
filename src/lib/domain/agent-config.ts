import type { AgentConfiguration } from "./types";

/**
 * The Realtime Database does not store empty arrays: a configuration saved with no FAQs comes
 * back without a `faqs` key at all. Every read of an agent configuration goes through this so
 * code can rely on the list fields the type promises.
 */
export function normalizeAgentConfig<T extends AgentConfiguration>(config: T): T {
  return {
    ...config,
    supportedLanguages: config.supportedLanguages ?? [],
    questions: config.questions ?? [],
    facilities: config.facilities ?? [],
    roomCategories: config.roomCategories ?? [],
    faqs: config.faqs ?? [],
  };
}
