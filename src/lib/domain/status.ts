import {
  Ban,
  CalendarCheck,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CircleOff,
  CirclePause,
  CircleX,
  Clock,
  Hourglass,
  LoaderCircle,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  Sparkles,
  Square,
  Star,
  ThumbsDown,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import {
  CALL_OUTCOME_LABELS,
  CALL_STATUS_LABELS,
  CAMPAIGN_STATUS_LABELS,
  LEAD_STATUS_LABELS,
  type CallOutcome,
  type CallStatus,
  type CampaignStatus,
  type LeadStatus,
} from "./types";

/**
 * Status presentation. Every status has a label and an icon so meaning never
 * depends on colour alone.
 */
export type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info" | "brass";

export interface StatusMeta {
  label: string;
  tone: Tone;
  icon: LucideIcon;
  spin?: boolean;
}

export const CAMPAIGN_STATUS_META: Record<CampaignStatus, StatusMeta> = {
  draft: { label: CAMPAIGN_STATUS_LABELS.draft, tone: "neutral", icon: CircleDashed },
  launching: { label: CAMPAIGN_STATUS_LABELS.launching, tone: "info", icon: LoaderCircle, spin: true },
  scheduled: { label: CAMPAIGN_STATUS_LABELS.scheduled, tone: "info", icon: Clock },
  running: { label: CAMPAIGN_STATUS_LABELS.running, tone: "success", icon: CircleDot },
  paused: { label: CAMPAIGN_STATUS_LABELS.paused, tone: "warning", icon: CirclePause },
  completed: { label: CAMPAIGN_STATUS_LABELS.completed, tone: "primary", icon: CircleCheck },
  stopped: { label: CAMPAIGN_STATUS_LABELS.stopped, tone: "neutral", icon: Square },
  failed: { label: CAMPAIGN_STATUS_LABELS.failed, tone: "danger", icon: CircleX },
};

export const CALL_STATUS_META: Record<CallStatus, StatusMeta> = {
  dialing: { label: CALL_STATUS_LABELS.dialing, tone: "info", icon: Hourglass },
  connected: { label: CALL_STATUS_LABELS.connected, tone: "success", icon: PhoneCall },
  no_answer: { label: CALL_STATUS_LABELS.no_answer, tone: "neutral", icon: PhoneMissed },
  busy: { label: CALL_STATUS_LABELS.busy, tone: "warning", icon: PhoneOff },
  failed: { label: CALL_STATUS_LABELS.failed, tone: "danger", icon: CircleX },
};

export const OUTCOME_META: Record<CallOutcome, StatusMeta> = {
  interested: { label: CALL_OUTCOME_LABELS.interested, tone: "success", icon: Sparkles },
  callback_requested: { label: CALL_OUTCOME_LABELS.callback_requested, tone: "info", icon: Clock },
  human_requested: { label: CALL_OUTCOME_LABELS.human_requested, tone: "brass", icon: UserRound },
  not_interested: { label: CALL_OUTCOME_LABELS.not_interested, tone: "neutral", icon: ThumbsDown },
  opted_out: { label: CALL_OUTCOME_LABELS.opted_out, tone: "danger", icon: Ban },
  wrong_number: { label: CALL_OUTCOME_LABELS.wrong_number, tone: "warning", icon: CircleOff },
  no_conversation: { label: CALL_OUTCOME_LABELS.no_conversation, tone: "neutral", icon: PhoneMissed },
  unknown: { label: CALL_OUTCOME_LABELS.unknown, tone: "warning", icon: CircleHelp },
};

export const LEAD_STATUS_META: Record<LeadStatus, StatusMeta> = {
  new: { label: LEAD_STATUS_LABELS.new, tone: "info", icon: CircleDot },
  interested: { label: LEAD_STATUS_LABELS.interested, tone: "success", icon: Sparkles },
  qualified: { label: LEAD_STATUS_LABELS.qualified, tone: "primary", icon: Star },
  callback_requested: { label: LEAD_STATUS_LABELS.callback_requested, tone: "info", icon: Clock },
  follow_up_required: { label: LEAD_STATUS_LABELS.follow_up_required, tone: "warning", icon: TriangleAlert },
  booking_pending: { label: LEAD_STATUS_LABELS.booking_pending, tone: "brass", icon: Hourglass },
  booking_confirmed: { label: LEAD_STATUS_LABELS.booking_confirmed, tone: "success", icon: CalendarCheck },
  not_interested: { label: LEAD_STATUS_LABELS.not_interested, tone: "neutral", icon: ThumbsDown },
  closed: { label: LEAD_STATUS_LABELS.closed, tone: "neutral", icon: CircleCheck },
};
