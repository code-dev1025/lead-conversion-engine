"use client";

import clsx from "clsx";
import {
  AlarmClock,
  Ban,
  BellRing,
  Brain,
  CalendarCheck,
  CalendarX,
  Columns3,
  Database,
  FileText,
  Flag,
  Gauge,
  Hand,
  Mail,
  MessageSquare,
  Reply,
  RotateCcw,
  TriangleAlert,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { WORKFLOWS } from "@/lib/workflows";
import type { EventKind, Lead, QualStatus, Stage, WorkflowId } from "@/lib/types";

export const STAGE_STYLE: Record<Stage, { label: string; color: string }> = {
  new: { label: "New Lead", color: "#94a3b8" },
  contacted: { label: "Contacted", color: "#38bdf8" },
  engaged: { label: "Engaged", color: "#a78bfa" },
  qualified: { label: "Qualified", color: "#818cf8" },
  booked: { label: "Booked", color: "#34d399" },
  confirmed: { label: "Confirmed", color: "#2dd4bf" },
  showed: { label: "Showed", color: "#d9b779" },
  won: { label: "Won", color: "#facc15" },
  no_show: { label: "No-Show", color: "#fb7185" },
  not_eligible: { label: "Not Eligible", color: "#f472b6" },
  nurture: { label: "Nurture", color: "#64748b" },
};

export const QUAL_STYLE: Record<QualStatus, { label: string; color: string }> = {
  pending: { label: "Qualifying", color: "#94a3b8" },
  qualified: { label: "Qualified", color: "#34d399" },
  not_eligible: { label: "Not eligible", color: "#f472b6" },
  needs_review: { label: "Needs review", color: "#fbbf24" },
};

export const EVENT_ICON: Record<EventKind, LucideIcon> = {
  form: FileText,
  crm: Database,
  sms: MessageSquare,
  email: Mail,
  notify: BellRing,
  reply: Reply,
  ai: Brain,
  score: Gauge,
  stage: Columns3,
  booking: CalendarCheck,
  reminder: AlarmClock,
  noshow: CalendarX,
  reactivation: RotateCcw,
  goal: Flag,
  warning: TriangleAlert,
  handoff: Hand,
  optout: Ban,
  won: Trophy,
};

export function Chip({ color, children, className, solid }: { color: string; children: React.ReactNode; className?: string; solid?: boolean }) {
  return (
    <span
      className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", className)}
      style={solid ? { background: color, color: "#0b0f17" } : { background: `${color}1f`, color, boxShadow: `inset 0 0 0 1px ${color}33` }}
    >
      {children}
    </span>
  );
}

export function WfChip({ wf }: { wf?: WorkflowId }) {
  if (!wf) return null;
  const w = WORKFLOWS[wf];
  return (
    <Chip color={w.color} className="font-mono !text-[10px] tracking-tight">
      {wf} · {w.short}
    </Chip>
  );
}

export function StageChip({ stage }: { stage: Stage }) {
  const s = STAGE_STYLE[stage];
  return <Chip color={s.color}>{s.label}</Chip>;
}

export function Panel({ title, icon: Icon, right, children, className, bodyClass }: { title?: React.ReactNode; icon?: LucideIcon; right?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={clsx("flex min-h-0 flex-col rounded-2xl border border-line bg-panel", className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h3 className="flex items-center gap-2 text-[12px] font-semibold tracking-[0.08em] text-soft uppercase">
            {Icon && <Icon className="size-3.5 text-dim" />}
            {title}
          </h3>
          {right}
        </header>
      )}
      <div className={clsx("min-h-0 flex-1", bodyClass)}>{children}</div>
    </section>
  );
}

export function Avatar({ lead, size = 36 }: { lead: Pick<Lead, "firstName" | "lastName" | "stage">; size?: number }) {
  const color = STAGE_STYLE[lead.stage].color;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `${color}22`, color, boxShadow: `inset 0 0 0 1px ${color}44` }}
    >
      {lead.firstName[0]}
      {lead.lastName[0] ?? ""}
    </span>
  );
}

export function fmtDuration(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  if (m < 60) return `${m}m ${String(s).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function timeAgo(ms: number, now: number): string {
  const d = Math.max(0, now - ms);
  if (d < 5_000) return "just now";
  if (d < 60_000) return `${Math.floor(d / 1000)}s ago`;
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  const days = Math.floor(d / 86_400_000);
  return days > 60 ? `${Math.round(days / 30)} mo ago` : `${days}d ago`;
}

export const money = (n: number) => `$${Math.round(n).toLocaleString()}`;
