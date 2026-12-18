import type { TreatmentId } from "./business";

/** Pipeline stages. These map 1:1 to the GHL pipeline "Patient Acquisition". */
export type Stage =
  | "new"
  | "contacted"
  | "engaged"
  | "qualified"
  | "booked"
  | "confirmed"
  | "showed"
  | "won"
  | "no_show"
  | "not_eligible"
  | "nurture";

export const STAGES: { id: Stage; label: string; ghlName: string }[] = [
  { id: "new", label: "New Lead", ghlName: "New Lead" },
  { id: "contacted", label: "Contacted", ghlName: "Contacted" },
  { id: "engaged", label: "Engaged", ghlName: "Engaged" },
  { id: "qualified", label: "Qualified", ghlName: "Qualified" },
  { id: "booked", label: "Booked", ghlName: "Booked" },
  { id: "confirmed", label: "Confirmed", ghlName: "Confirmed" },
  { id: "showed", label: "Showed", ghlName: "Showed" },
  { id: "won", label: "Won", ghlName: "Won – Treatment Sold" },
  { id: "no_show", label: "No-Show", ghlName: "No-Show" },
  { id: "not_eligible", label: "Not Eligible", ghlName: "Not Eligible" },
  { id: "nurture", label: "Nurture", ghlName: "Nurture / Dormant" },
];

export type QualStatus = "pending" | "qualified" | "not_eligible" | "needs_review";
export type Timeline = "asap" | "two_weeks" | "month" | "quarter" | "researching";
export type BudgetFit = "aligned" | "flexible" | "below" | "unknown";

/** Answers the AI extracts from the conversation. Mirrors GHL custom fields. */
export interface QualFields {
  treatment: TreatmentId | null;
  treatmentArea: string | null;
  timeline: Timeline | null;
  budgetFit: BudgetFit;
  priorTreatment: boolean | null;
  pregnantOrNursing: boolean | null;
  isAdult: boolean | null;
  local: boolean | null;
  medicalFlags: string[];
  preferredTimes: string | null;
  objections: string[];
}

export const EMPTY_FIELDS: QualFields = {
  treatment: null,
  treatmentArea: null,
  timeline: null,
  budgetFit: "unknown",
  priorTreatment: null,
  pregnantOrNursing: null,
  isAdult: null,
  local: null,
  medicalFlags: [],
  preferredTimes: null,
  objections: [],
};

export interface SlotRef {
  id: string; // stable, derived from the start time: "MMDD-HHMM"
  start: number;
  end: number;
  label: string;
}

export type ApptStatus = "booked" | "confirmed" | "showed" | "noshow" | "cancelled";

export interface Appointment {
  id: string;
  ghlEventId?: string;
  start: number;
  end: number;
  status: ApptStatus;
  title: string;
  rescheduledFrom?: string;
}

export type Channel = "sms" | "email" | "chat" | "internal";
export type GhlChannel = "SMS" | "Live_Chat" | "Email" | "WhatsApp" | "FB" | "IG";

export function ghlChannelFrom(type: unknown): GhlChannel {
  const t = String(type ?? "").toLowerCase();
  if (t.includes("chat")) return "Live_Chat";
  if (t.includes("email")) return "Email";
  if (t.includes("whatsapp")) return "WhatsApp";
  if (t.includes("instagram") || t === "ig" || t.includes("type_instagram")) return "IG";
  if (t.includes("facebook") || t === "fb" || t.includes("type_facebook")) return "FB";
  return "SMS";
}

export function channelOf(c: GhlChannel | undefined): Channel {
  return c === "Email" ? "email" : c && c !== "SMS" ? "chat" : "sms";
}
export type Sender = "lead" | "ai" | "automation" | "staff";

export interface Message {
  id: string;
  leadId: string;
  ghlMessageId?: string;
  direction: "in" | "out";
  channel: Channel;
  sender: Sender;
  body: string;
  subject?: string;
  at: number;
  workflow?: WorkflowId;
}

export type WorkflowId = "WF1" | "WF2" | "WF3" | "WF4" | "WF5" | "WF6" | "WF7" | "WF8";

export type EventKind =
  | "form"
  | "crm"
  | "sms"
  | "email"
  | "notify"
  | "reply"
  | "ai"
  | "score"
  | "stage"
  | "booking"
  | "reminder"
  | "noshow"
  | "reactivation"
  | "goal"
  | "warning"
  | "handoff"
  | "optout"
  | "won";

export interface LeadEvent {
  id: string;
  leadId: string;
  at: number;
  kind: EventKind;
  title: string;
  detail?: string;
  workflow?: WorkflowId;
}

export interface ScheduledJob {
  id: string;
  leadId: string;
  workflow: WorkflowId;
  kind: JobKind;
  label: string; // e.g. "+5 min"
  title: string; // e.g. "Follow-up SMS #2"
  nominalMs: number; // the real-world delay this step represents
  dueAt: number; // when the simulation will run it
  createdAt: number;
  payload?: Record<string, unknown>;
}

export type JobKind =
  | "nudge"
  | "reminder_24h"
  | "reminder_2h"
  | "appointment_outcome"
  | "noshow_followup"
  | "review_request"
  | "mark_won"
  | "nurture_checkin"
  | "persona_reply"
  | "ghl_first_touch_watchdog";

export type ScenarioId = "ideal" | "price_shopper" | "not_eligible" | "ghost" | "no_show" | "medical_review";

export interface Lead {
  id: string;
  ghlContactId?: string;
  ghlOpportunityId?: string;
  ghlConversationId?: string;
  /** GHL message type the lead last wrote on (SMS, Live_Chat, Email, ...). Replies go back on it. */
  replyChannel?: GhlChannel;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  source: string;
  message?: string;
  createdAt: number;
  updatedAt: number;
  lastActivityAt: number;
  stage: Stage;
  qualification: QualStatus;
  score: number;
  scoreReasons: string[];
  fields: QualFields;
  aiSummary?: string;
  nextBestAction?: string;
  intent?: string;
  sentiment?: "positive" | "neutral" | "negative";
  firstResponseAt?: number;
  speedToLeadMs?: number;
  repliedAt?: number;
  replyCount: number;
  appointment?: Appointment;
  pastAppointments: Appointment[];
  tags: string[];
  aiPaused: boolean;
  optedOut: boolean;
  thinking: boolean;
  scenario?: ScenarioId;
  autoplay: boolean;
  /** Demo-only: a simulated contact that answers the reactivation text with STOP. */
  personaOverride?: "stop";
  dormant: boolean;
  dormantSince?: number;
  reactivated: boolean;
  recoveredNoShow: boolean;
  value: number;
  /** Times most recently offered by text, so "the second one" can be resolved. */
  lastOfferedSlots?: SlotRef[];
  /** Mode the lead was created in (a live GHL lead vs a simulated one). */
  origin: "simulation" | "live";
  /** Demo: Telegram chat the person connected, so their texts also arrive there. */
  telegramChatId?: number;
}

export type AiProvider = "claude" | "compat" | "scripted";

/** Which AI writes the replies, as picked in the console (falls back to the env defaults). */
export interface AiChoice {
  provider: AiProvider;
  model: string;
}

export interface AiOption extends AiChoice {
  label: string;
  group: string;
  /** false when the key for this provider isn't configured. */
  available: boolean;
}

export interface DemoSettings {
  timeWarp: "auto" | "manual";
  ai?: AiChoice;
}

export interface DemoState {
  leads: Lead[];
  messages: Message[];
  events: LeadEvent[];
  jobs: ScheduledJob[];
  settings: DemoSettings;
  workflowRuns: Record<WorkflowId, { count: number; lastAt?: number }>;
  version: number;
}

/** Shape sent to the browser. */
export interface PublicState extends DemoState {
  meta: {
    mode: "simulation" | "live";
    aiEngine: string;
    aiChoice: AiChoice;
    aiOptions: AiOption[];
    aiReplyMode: "custom" | "native";
    business: string;
    serverTime: number;
    ghlLocationId?: string;
  };
}
