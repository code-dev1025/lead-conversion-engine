import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config";
import type {
  DemoState,
  Lead,
  LeadEvent,
  Message,
  ScheduledJob,
  WorkflowId,
  EventKind,
  Channel,
  Sender,
} from "./types";

const WORKFLOWS: WorkflowId[] = ["WF1", "WF2", "WF3", "WF4", "WF5", "WF6", "WF7", "WF8"];

function emptyState(): DemoState {
  return {
    leads: [],
    messages: [],
    events: [],
    jobs: [],
    settings: { timeWarp: "auto" },
    workflowRuns: Object.fromEntries(WORKFLOWS.map((w) => [w, { count: 0 }])) as DemoState["workflowRuns"],
    version: 0,
  };
}

class Store {
  state: DemoState;
  readonly bus = new EventEmitter();
  private saveTimer: NodeJS.Timeout | null = null;
  /** Called after each save; the shared-storage layer (lib/shared.ts) hooks in here. */
  onSaved?: (state: DemoState) => void;
  private emitTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.bus.setMaxListeners(100);
    this.state = this.load();
  }

  private load(): DemoState {
    try {
      if (existsSync(config.dataFile)) {
        const parsed = JSON.parse(readFileSync(config.dataFile, "utf8")) as DemoState;
        const base = emptyState();
        const state = { ...base, ...parsed, settings: { ...base.settings, ...parsed.settings } };
        // Anything "in flight" when the server stopped is no longer in flight.
        state.leads.forEach((l) => (l.thinking = false));
        return state;
      }
    } catch (err) {
      console.error("[store] could not read state file, starting fresh:", err);
    }
    return emptyState();
  }

  /** Mark state as changed: bump version, persist (debounced) and notify SSE clients (debounced). */
  touch() {
    this.state.version++;
    if (!this.emitTimer) {
      this.emitTimer = setTimeout(() => {
        this.emitTimer = null;
        this.bus.emit("change", this.state.version);
      }, 60);
    }
    if (!this.saveTimer) {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null;
        this.persist();
      }, 400);
    }
  }

  private persist() {
    try {
      mkdirSync(dirname(config.dataFile), { recursive: true });
      const tmp = `${config.dataFile}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.state));
      renameSync(tmp, config.dataFile);
    } catch (err) {
      console.error("[store] persist failed:", err);
    }
    this.onSaved?.(this.state);
  }

  /** Swap in a newer state saved by another server instance. */
  replaceState(next: DemoState) {
    const base = emptyState();
    this.state = {
      ...base,
      ...next,
      settings: { ...base.settings, ...next.settings },
      version: Math.max(next.version ?? 0, this.state.version + 1),
    };
    this.bus.emit("change", this.state.version);
  }

  reset() {
    const settings = this.state.settings;
    this.state = { ...emptyState(), settings, version: this.state.version + 1 };
    this.touch();
  }

  // ---- leads -------------------------------------------------------------

  lead(id: string): Lead | undefined {
    return this.state.leads.find((l) => l.id === id);
  }

  leadByGhlContact(contactId: string): Lead | undefined {
    return this.state.leads.find((l) => l.ghlContactId === contactId);
  }

  leadByPhoneOrEmail(phone?: string, email?: string): Lead | undefined {
    const p = phone ? normalizePhone(phone) : undefined;
    return this.state.leads.find(
      (l) => (p && normalizePhone(l.phone) === p) || (email && l.email.toLowerCase() === email.toLowerCase()),
    );
  }

  addLead(lead: Lead) {
    this.state.leads.unshift(lead);
    this.touch();
    return lead;
  }

  updateLead(id: string, patch: Partial<Lead> | ((l: Lead) => void)) {
    const lead = this.lead(id);
    if (!lead) return undefined;
    if (typeof patch === "function") patch(lead);
    else Object.assign(lead, patch);
    lead.updatedAt = Date.now();
    this.touch();
    return lead;
  }

  // ---- messages & events -------------------------------------------------

  addMessage(m: {
    leadId: string;
    direction: "in" | "out";
    channel: Channel;
    sender: Sender;
    body: string;
    subject?: string;
    workflow?: WorkflowId;
    ghlMessageId?: string;
    at?: number;
  }): Message {
    const msg: Message = { id: randomUUID(), ...m, at: m.at ?? Date.now() };
    this.state.messages.push(msg);
    const lead = this.lead(m.leadId);
    if (lead) lead.lastActivityAt = msg.at;
    this.touch();
    return msg;
  }

  messagesFor(leadId: string): Message[] {
    return this.state.messages.filter((m) => m.leadId === leadId).sort((a, b) => a.at - b.at);
  }

  log(leadId: string, kind: EventKind, title: string, opts: { detail?: string; workflow?: WorkflowId; at?: number } = {}) {
    const ev: LeadEvent = { id: randomUUID(), leadId, kind, title, at: opts.at ?? Date.now(), detail: opts.detail, workflow: opts.workflow };
    this.state.events.push(ev);
    if (opts.workflow) {
      const run = this.state.workflowRuns[opts.workflow];
      run.count++;
      run.lastAt = ev.at;
    }
    // Keep the payload sent to browsers bounded during long sessions.
    if (this.state.events.length > 4000) this.state.events.splice(0, this.state.events.length - 4000);
    this.touch();
    return ev;
  }

  // ---- jobs --------------------------------------------------------------

  addJob(job: ScheduledJob) {
    this.state.jobs.push(job);
    this.touch();
  }

  removeJob(id: string) {
    const i = this.state.jobs.findIndex((j) => j.id === id);
    if (i >= 0) {
      this.state.jobs.splice(i, 1);
      this.touch();
    }
  }

  jobsFor(leadId: string) {
    return this.state.jobs.filter((j) => j.leadId === leadId).sort((a, b) => a.dueAt - b.dueAt);
  }
}

export function normalizePhone(p: string): string {
  const digits = p.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  const only = digits.replace(/\D/g, "");
  if (only.length === 10) return `+1${only}`;
  if (only.length === 11 && only.startsWith("1")) return `+${only}`;
  return only ? `+${only}` : "";
}

// Survive Next.js dev-server hot reloads: one store per process.
const g = globalThis as unknown as { __leadEngineStore?: Store };
export const store: Store = g.__leadEngineStore ?? (g.__leadEngineStore = new Store());

export const uid = () => randomUUID();
