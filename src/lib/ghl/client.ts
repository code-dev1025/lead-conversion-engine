/**
 * Minimal, typed GoHighLevel (LeadConnector) API v2 client for a sub-account
 * Private Integration Token. Endpoint shapes follow the official docs at
 * marketplace.gohighlevel.com/docs (checked Dec 2026).
 *
 * Required PIT scopes: contacts.readonly, contacts.write, locations/customFields.readonly,
 * locations/customFields.write, locations/tags.readonly, locations/tags.write,
 * conversations.readonly, conversations/message.readonly, conversations/message.write,
 * calendars.readonly, calendars/events.readonly, calendars/events.write,
 * opportunities.readonly, opportunities.write
 */
import { config } from "../config";
import { BUSINESS } from "../business";
import { fmtSlot, slotId } from "../time";
import { FIELDS, type FieldId } from "./fields";
import type { SlotRef } from "../types";

// Conversations and calendars historically accept only 2021-04-15; everything else 2021-07-28.
const VERSION_DEFAULT = process.env.GHL_VERSION ?? "2021-07-28";
const VERSION_LEGACY = process.env.GHL_VERSION_CONVERSATIONS ?? "2021-04-15";

export class GhlError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
  }
}

function versionFor(path: string) {
  return path.startsWith("/conversations") || path.startsWith("/calendars") ? VERSION_LEGACY : VERSION_DEFAULT;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request<T>(method: string, path: string, opts: { query?: Record<string, string | number | undefined>; body?: unknown } = {}, attempt = 0): Promise<T> {
  const token = config.ghl.token;
  if (!token) throw new GhlError(0, "GHL_PRIVATE_TOKEN is not set");
  const url = new URL(config.ghl.baseUrl + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Version: versionFor(path),
      Accept: "application/json",
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });

  if (res.status === 429 && attempt < 2) {
    // No Retry-After header: wait out the 10-second burst window (or the daily reset if exhausted).
    const dailyLeft = Number(res.headers.get("X-RateLimit-Daily-Remaining") ?? "1");
    const wait = dailyLeft === 0 ? Number(res.headers.get("X-RateLimit-Daily-Reset") ?? "10000") : 10_000;
    if (wait <= 15_000) {
      await sleep(wait);
      return request<T>(method, path, opts, attempt + 1);
    }
  }
  if (res.status >= 500 && attempt < 1) {
    await sleep(800);
    return request<T>(method, path, opts, attempt + 1);
  }

  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const msg = (json as { message?: string | string[] })?.message;
    throw new GhlError(res.status, `GHL ${method} ${path} → ${res.status}: ${Array.isArray(msg) ? msg.join("; ") : (msg ?? text.slice(0, 200))}`, json);
  }
  return json as T;
}

// ---------------------------------------------------------------------------
// Custom field id resolution (cached per process)
// ---------------------------------------------------------------------------
interface GhlCustomField {
  id: string;
  name: string;
  fieldKey: string;
  dataType: string;
  model?: string;
}

const g = globalThis as unknown as { __ghlFieldCache?: Map<string, string> };

async function fieldIds(): Promise<Map<string, string>> {
  if (g.__ghlFieldCache) return g.__ghlFieldCache;
  const fields = await ghl.listCustomFields();
  const byName = new Map(fields.map((f) => [f.name.trim().toLowerCase(), f.id]));
  const map = new Map<string, string>();
  for (const [id, def] of Object.entries(FIELDS)) {
    const fid = byName.get(def.name.toLowerCase());
    if (fid) map.set(id, fid);
  }
  g.__ghlFieldCache = map;
  return map;
}

export function clearFieldCache() {
  g.__ghlFieldCache = undefined;
}

async function toCustomFields(values: Partial<Record<FieldId, string | number | null | undefined>>) {
  const ids = await fieldIds();
  return Object.entries(values)
    .filter(([k, v]) => v !== undefined && v !== null && ids.has(k))
    .map(([k, v]) => ({ id: ids.get(k)!, fieldValue: v as string | number }));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export interface GhlMessage {
  id: string;
  direction: "inbound" | "outbound";
  body: string;
  messageType: string;
  dateAdded: string;
  source?: string;
  meta?: { email?: { subject?: string } };
}

export const ghl = {
  get locationId(): string {
    const id = config.ghl.locationId;
    if (!id) throw new GhlError(0, "GHL_LOCATION_ID is not set");
    return id;
  },

  // ---- location / setup ----------------------------------------------------
  async listCustomFields(): Promise<GhlCustomField[]> {
    const r = await request<{ customFields: GhlCustomField[] }>("GET", `/locations/${this.locationId}/customFields`, { query: { model: "contact" } });
    return r.customFields ?? [];
  },

  async createCustomField(name: string, dataType: string) {
    return request<{ customField: GhlCustomField }>("POST", `/locations/${this.locationId}/customFields`, {
      body: { name, dataType, model: "contact" },
    });
  },

  async listTags(): Promise<{ id: string; name: string }[]> {
    const r = await request<{ tags: { id: string; name: string }[] }>("GET", `/locations/${this.locationId}/tags`);
    return r.tags ?? [];
  },

  async createTag(name: string) {
    return request<{ tag: { id: string; name: string } }>("POST", `/locations/${this.locationId}/tags`, { body: { name } });
  },

  async listPipelines() {
    const r = await request<{ pipelines: { id: string; name: string; stages: { id: string; name: string; position?: number }[] }[] }>(
      "GET",
      `/opportunities/pipelines`,
      { query: { locationId: this.locationId } },
    );
    return r.pipelines ?? [];
  },

  // ---- contacts ------------------------------------------------------------
  /**
   * Create or update a contact. Tags are NOT sent here, because upsert replaces the
   * whole tag list of an existing contact; use addTags() afterwards.
   */
  async upsertContact(c: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    source: string;
    fields?: Partial<Record<FieldId, string | number | null>>;
  }): Promise<{ contactId: string; isNew: boolean }> {
    const r = await request<{ new?: boolean; contact: { id: string } }>("POST", "/contacts/upsert", {
      body: {
        locationId: this.locationId,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email || undefined,
        phone: c.phone || undefined,
        source: c.source,
        timezone: BUSINESS.timezone,
        customFields: c.fields ? await toCustomFields(c.fields) : undefined,
      },
    });
    return { contactId: r.contact.id, isNew: Boolean(r.new) };
  },

  async getContact(contactId: string) {
    const r = await request<{ contact: { id: string; firstName?: string; lastName?: string; email?: string; phone?: string; tags?: string[]; source?: string } }>(
      "GET",
      `/contacts/${contactId}`,
    );
    return r.contact;
  },

  async updateFields(contactId: string, fields: Partial<Record<FieldId, string | number | null>>) {
    const customFields = await toCustomFields(fields);
    if (!customFields.length) return;
    await request("PUT", `/contacts/${contactId}`, { body: { customFields } });
  },

  async addTags(contactId: string, tags: string[]) {
    if (!tags.length) return;
    await request("POST", `/contacts/${contactId}/tags`, { body: { tags } });
  },

  async removeTags(contactId: string, tags: string[]) {
    if (!tags.length) return;
    await request("DELETE", `/contacts/${contactId}/tags`, { body: { tags } });
  },

  // ---- conversations -------------------------------------------------------
  /** Send a text on SMS or a chat channel (Live_Chat, WhatsApp, FB, IG). */
  async sendText(contactId: string, message: string, type: string = "SMS"): Promise<{ messageId?: string; conversationId?: string }> {
    return request("POST", "/conversations/messages", { body: { type, contactId, message } });
  },

  async sendEmail(contactId: string, subject: string, html: string) {
    return request<{ messageId?: string; conversationId?: string }>("POST", "/conversations/messages", {
      body: { type: "Email", contactId, subject, html },
    });
  },

  async findConversationId(contactId: string): Promise<string | undefined> {
    const r = await request<{ conversations: { id: string }[] }>("GET", "/conversations/search", {
      query: { locationId: this.locationId, contactId, limit: 1 },
    });
    return r.conversations?.[0]?.id;
  },

  /** Full text of the newest inbound message (the webhook's {{message.body}} can be truncated). */
  async latestInbound(contactId: string, conversationId?: string): Promise<{ conversationId?: string; message?: GhlMessage }> {
    const convId = conversationId ?? (await this.findConversationId(contactId));
    if (!convId) return {};
    const msgs = await this.getMessages(convId, 10);
    const inbound = msgs.filter((m) => m.direction === "inbound").sort((a, b) => Date.parse(b.dateAdded) - Date.parse(a.dateAdded));
    return { conversationId: convId, message: inbound[0] };
  },

  async getMessages(conversationId: string, limit = 50): Promise<GhlMessage[]> {
    // The response is documented both nested ({messages:{messages:[]}}) and flat; accept both.
    const r = await request<{ messages: GhlMessage[] | { messages: GhlMessage[] } }>("GET", `/conversations/${conversationId}/messages`, {
      query: { limit },
    });
    const page = Array.isArray(r.messages) ? r.messages : (r.messages?.messages ?? []);
    return page;
  },

  // ---- calendars -----------------------------------------------------------
  async freeSlots(fromMs: number, toMs: number, count = 8): Promise<SlotRef[]> {
    const calendarId = config.ghl.calendarId;
    if (!calendarId) throw new GhlError(0, "GHL_CALENDAR_ID is not set");
    const r = await request<Record<string, { slots?: string[] }>>("GET", `/calendars/${calendarId}/free-slots`, {
      query: { startDate: fromMs, endDate: Math.min(toMs, fromMs + 30 * 86_400_000), timezone: BUSINESS.timezone },
    });
    const starts = Object.entries(r)
      .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v?.slots))
      .flatMap(([, v]) => v.slots!.map((s) => Date.parse(s)))
      .filter((ms) => Number.isFinite(ms) && ms > Date.now())
      .sort((a, b) => a - b);
    // Spread offers across days instead of returning eight slots from the same morning.
    const picked: number[] = [];
    const perDay = new Map<string, number>();
    for (const ms of starts) {
      const day = new Date(ms).toISOString().slice(0, 10);
      const n = perDay.get(day) ?? 0;
      const hourBucket = picked.some((p) => Math.abs(p - ms) < 2.5 * 3_600_000);
      if (n >= 2 || hourBucket) continue;
      perDay.set(day, n + 1);
      picked.push(ms);
      if (picked.length >= count) break;
    }
    return picked.map((start) => ({
      id: slotId(start),
      start,
      end: start + BUSINESS.consultLengthMin * 60_000,
      label: fmtSlot(start),
    }));
  },

  async createAppointment(a: { contactId: string; startIso: string; endIso: string; title: string }) {
    const calendarId = config.ghl.calendarId;
    if (!calendarId) throw new GhlError(0, "GHL_CALENDAR_ID is not set");
    return request<{ id: string; appointmentStatus?: string }>("POST", "/calendars/events/appointments", {
      body: {
        calendarId,
        locationId: this.locationId,
        contactId: a.contactId,
        startTime: a.startIso,
        endTime: a.endIso,
        title: a.title,
        // "new" (= Unconfirmed): WF4/WF5 trigger on it, and "Reply C" later flips it to Confirmed.
        appointmentStatus: "new",
        toNotify: true, // let GHL workflows (WF4/WF5) fire on this booking
      },
    });
  },

  async setAppointmentStatus(eventId: string, status: "new" | "confirmed" | "cancelled" | "showed" | "noshow") {
    return request("PUT", `/calendars/events/appointments/${eventId}`, { body: { appointmentStatus: status } });
  },
};
