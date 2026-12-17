/**
 * Normalizes GHL workflow "Webhook" action payloads.
 *
 * GHL's standard webhook POSTs contact fields at the root (first_name, email, phone, ...),
 * plus `message` {type, body} for Customer Replied triggers and `calendar`
 * {appointmentId, startTime, endTime, status} for appointment triggers. Custom Data
 * key/values from the action are merged in (often under `customData`).
 *
 * Configure each webhook action with:
 *   URL:          https://<host>/api/ghl/webhook?event=<event>&wf=<WF#>&secret=<GHL_WEBHOOK_SECRET>
 *   Custom Data:  contact_id = {{contact.id}}   (recommended; the default payload may not include it)
 */
import type { GhlEvent } from "../engine";
import type { WorkflowId } from "../types";
import { zonedTime } from "../time";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined);

function pick(sources: Obj[], ...keys: string[]): string | undefined {
  for (const s of sources) for (const k of keys) {
    const v = str(s[k]);
    if (v) return v;
  }
  return undefined;
}

/** "2026-12-17T14:30:00" (calendar local time) or a full ISO string → epoch ms. */
export function parseGhlTime(v?: string): number | undefined {
  if (!v) return undefined;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v)) {
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : undefined;
  }
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return undefined;
  return zonedTime(+m[1], +m[2], +m[3], +m[4], +m[5]);
}

const STATUS_EVENTS: Record<string, string> = {
  new: "appointment_booked",
  unconfirmed: "appointment_booked",
  booked: "appointment_booked",
  confirmed: "appointment_confirmed",
  cancelled: "appointment_cancelled",
  canceled: "appointment_cancelled",
  showed: "appointment_showed",
  noshow: "appointment_noshow",
  "no-show": "appointment_noshow",
  no_show: "appointment_noshow",
};

export function parseGhlWebhook(body: unknown, params: URLSearchParams): GhlEvent {
  const root: Obj = isObj(body) ? body : {};
  const custom: Obj = isObj(root.customData) ? root.customData : isObj(root.custom_data) ? root.custom_data : {};
  const contactObj: Obj = isObj(root.contact) ? root.contact : {};
  const sources = [custom, root, contactObj];

  const calendar: Obj = isObj(root.calendar) ? root.calendar : isObj(root.appointment) ? root.appointment : {};
  const message: Obj = isObj(root.message) ? root.message : {};

  const status = (pick([calendar], "status", "appoinmentStatus", "appointmentStatus") ?? "").toLowerCase();
  let event = params.get("event") ?? pick([custom, root], "event", "event_type", "type_of_event");
  if (!event && Object.keys(calendar).length && STATUS_EVENTS[status]) event = STATUS_EVENTS[status];
  if (!event && (str(message.body) || str(custom.message))) event = "inbound_message";
  // A single "appointment_status" webhook can serve every status.
  if (event === "appointment_status" && STATUS_EVENTS[status]) event = STATUS_EVENTS[status];

  const wf = (params.get("wf") ?? pick([custom], "wf", "workflow_code"))?.toUpperCase() as WorkflowId | undefined;

  return {
    event: event ?? "unknown",
    wf: wf && /^WF[1-8]$/.test(wf) ? wf : undefined,
    title: params.get("title") ?? pick([custom], "title", "step"),
    contactId: pick([custom, root], "contact_id", "contactId", "contactID") ?? pick([contactObj], "id"),
    contact: {
      firstName: pick(sources, "first_name", "firstName"),
      lastName: pick(sources, "last_name", "lastName"),
      email: pick(sources, "email"),
      phone: pick(sources, "phone"),
      source: pick(sources, "contact_source", "source"),
      treatment: pick(sources, "treatment_interest", "Treatment Interest", "treatment"),
    },
    message: str(custom.message) ?? str(message.body),
    messageType: str(custom.message_type) ?? str(message.type),
    appointment: Object.keys(calendar).length
      ? {
          id: pick([calendar], "appointmentId", "id"),
          start: parseGhlTime(pick([calendar], "startTime", "start_time")),
          end: parseGhlTime(pick([calendar], "endTime", "end_time")),
          status: status || undefined,
        }
      : undefined,
  };
}
