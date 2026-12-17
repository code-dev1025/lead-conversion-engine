"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";
import { Brain, CalendarCheck, CalendarX, Check, CircleHelp, Clock, FastForward, ListChecks, Pause, Play, RotateCcw, Sparkles, Timer, X, Zap } from "lucide-react";
import { treatmentById } from "@/lib/business";
import { eligibility } from "@/lib/scoring";
import { fmtSlot } from "@/lib/time";
import type { Lead, LeadEvent, PublicState, ScheduledJob } from "@/lib/types";
import { Avatar, Chip, EVENT_ICON, Panel, QUAL_STYLE, StageChip, WfChip, fmtClock, fmtDuration, money } from "./ui";
import { post } from "./useDemoState";

export function LeadDetail({ state, lead, now }: { state: PublicState; lead: Lead; now: number }) {
  const events = useMemo(() => state.events.filter((e) => e.leadId === lead.id).sort((a, b) => a.at - b.at), [state.events, lead.id]);
  const jobs = useMemo(
    () => state.jobs.filter((j) => j.leadId === lead.id && j.kind !== "persona_reply").sort((a, b) => a.dueAt - b.dueAt),
    [state.jobs, lead.id],
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <LeadHeader lead={lead} now={now} />
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-2">
        <div className="scroll-thin flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto">
          <Insights lead={lead} />
          <Jobs jobs={jobs} now={now} manual={state.settings.timeWarp === "manual"} />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col">
          <Timeline events={events} lead={lead} />
        </div>
      </div>
    </div>
  );
}

function LeadHeader({ lead, now }: { lead: Lead; now: number }) {
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (action: string) => {
    setBusy(action);
    try {
      await post(`/api/leads/${lead.id}/action`, { action });
    } finally {
      setBusy(null);
    }
  };
  const t = treatmentById(lead.fields.treatment);
  const apptActive = lead.appointment && ["booked", "confirmed"].includes(lead.appointment.status);
  const pendingFirst = !lead.firstResponseAt && !lead.dormant;
  const stl = lead.speedToLeadMs ?? (pendingFirst ? now - lead.createdAt : undefined);

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-panel px-4 py-3">
      <Avatar lead={lead} size={44} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-white">
            {lead.firstName} {lead.lastName}
          </h2>
          <StageChip stage={lead.stage} />
          <Chip color={QUAL_STYLE[lead.qualification].color}>{QUAL_STYLE[lead.qualification].label}</Chip>
          {lead.origin === "live" ? <Chip color="#34d399">GHL live</Chip> : lead.scenario ? <Chip color="#8a96aa">Scenario: {lead.scenario.replace("_", " ")}</Chip> : null}
          {lead.aiPaused && <Chip color="#fbbf24">AI paused · staff owns</Chip>}
          {lead.optedOut && <Chip color="#fb7185">Opted out</Chip>}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-dim">
          <span>{t?.name}</span>
          <span>{lead.source}</span>
          <span className="font-mono">{lead.phone}</span>
          {lead.value > 0 && <span>Value {money(lead.value)}</span>}
          {lead.appointment && (
            <span className="text-soft">
              📅 {fmtSlot(lead.appointment.start)} · {lead.appointment.status}
            </span>
          )}
        </div>
      </div>

      {stl !== undefined && (
        <div
          className={clsx(
            "rounded-xl border px-3 py-1.5 text-right",
            pendingFirst ? "border-amber-300/30 bg-amber-300/[0.06]" : "border-emerald-400/30 bg-emerald-400/[0.07]",
          )}
        >
          <div className="flex items-center justify-end gap-1 text-[10px] font-medium tracking-wider text-dim uppercase">
            {pendingFirst ? <Timer className="size-3 text-amber-300" /> : <Zap className="size-3 text-emerald-300" />}
            {pendingFirst ? "Waiting for first touch" : "Speed to lead"}
          </div>
          <div className={clsx("font-mono text-xl font-semibold tabular-nums", pendingFirst ? "text-amber-200" : "text-emerald-300")}>{fmtDuration(stl)}</div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {apptActive && (
          <>
            <ActionBtn onClick={() => act("showed")} busy={busy === "showed"} icon={CalendarCheck}>
              Showed
            </ActionBtn>
            <ActionBtn onClick={() => act("noshow")} busy={busy === "noshow"} icon={CalendarX} tone="bad">
              No-show
            </ActionBtn>
          </>
        )}
        <ActionBtn onClick={() => act(lead.aiPaused ? "resume" : "pause")} busy={busy === "pause" || busy === "resume"} icon={lead.aiPaused ? Play : Pause}>
          {lead.aiPaused ? "Resume AI" : "Pause AI"}
        </ActionBtn>
        {(lead.stage === "nurture" || lead.dormant) && !lead.optedOut && (
          <ActionBtn onClick={() => act("reactivate")} busy={busy === "reactivate"} icon={RotateCcw} tone="gold">
            Reactivate
          </ActionBtn>
        )}
      </div>
    </div>
  );
}

function ActionBtn({ children, onClick, icon: Icon, busy, tone }: { children: React.ReactNode; onClick: () => void; icon: React.ComponentType<{ className?: string }>; busy?: boolean; tone?: "bad" | "gold" }) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={clsx(
        "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition disabled:opacity-50",
        tone === "bad"
          ? "border-rose-400/30 text-rose-300 hover:bg-rose-400/10"
          : tone === "gold"
            ? "border-gold/40 text-gold hover:bg-gold/10"
            : "border-line-2 text-soft hover:bg-panel-2",
      )}
    >
      <Icon className="size-3.5" />
      {children}
    </button>
  );
}

function ScoreRing({ score, color }: { score: number; color: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-[76px] shrink-0">
      <svg viewBox="0 0 76 76" className="size-full -rotate-90">
        <circle cx="38" cy="38" r={r} fill="none" stroke="#1e2635" strokeWidth="7" />
        <circle cx="38" cy="38" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-xl font-semibold text-white tabular-nums">{score}</span>
        <span className="-mt-1 text-[9px] tracking-wider text-dim uppercase">score</span>
      </div>
    </div>
  );
}

const FACT_LABELS: [keyof Lead["fields"], string][] = [
  ["timeline", "Timeline"],
  ["budgetFit", "Budget"],
  ["priorTreatment", "Had before"],
  ["local", "Local"],
];

function fmtFact(v: unknown): string {
  if (v === null || v === undefined || v === "unknown") return "–";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v).replace(/_/g, " ");
}

function Insights({ lead }: { lead: Lead }) {
  const checks = eligibility(lead.fields);
  const q = QUAL_STYLE[lead.qualification];
  return (
    <Panel
      title="AI qualification"
      icon={Brain}
      right={lead.thinking ? <span className="flex items-center gap-1.5 text-[11px] text-ai"><Sparkles className="size-3.5 animate-pulse" /> analyzing…</span> : null}
      className="shrink-0"
      bodyClass="p-4"
    >
      <div className={clsx("flex gap-4", lead.thinking && "opacity-70")}>
        <ScoreRing score={lead.score} color={q.color} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold" style={{ color: q.color }}>
              {q.label}
            </span>
            {lead.intent && <Chip color="#a78bfa">intent: {lead.intent.replace(/_/g, " ")}</Chip>}
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-soft">{lead.aiSummary ?? "Waiting for the lead's first reply…"}</p>
          {lead.nextBestAction && (
            <p className="mt-1.5 text-[11.5px] text-dim">
              <span className="text-gold">Next best action:</span> {lead.nextBestAction}
            </p>
          )}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-y-1.5">
        {checks.map((c) => (
          <div key={c.id} className="flex min-w-0 items-center gap-2 text-[12px]" title={c.detail}>
            {c.state === "pass" ? (
              <Check className="size-3.5 text-emerald-400" />
            ) : c.state === "fail" ? (
              <X className="size-3.5 text-rose-400" />
            ) : c.state === "review" ? (
              <CircleHelp className="size-3.5 text-amber-300" />
            ) : (
              <span className="size-3.5 rounded-full border border-dashed border-line-2" />
            )}
            <span className={clsx("shrink-0", c.state === "unknown" ? "text-dim" : "text-soft")}>{c.label}</span>
            {c.detail && <span className="ml-auto truncate pl-2 text-right text-[11px] text-dim">{c.detail}</span>}
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 border-t border-line pt-3">
        {FACT_LABELS.map(([k, label]) => (
          <div key={k} className="min-w-0">
            <div className="truncate text-[10px] tracking-wider text-dim uppercase">{label}</div>
            <div className="truncate text-[12.5px] text-white capitalize">{fmtFact(lead.fields[k])}</div>
          </div>
        ))}
      </div>
      {lead.scoreReasons.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {lead.scoreReasons.map((r) => (
            <span key={r} className={clsx("rounded px-1.5 py-0.5 font-mono text-[10px]", r.startsWith("-") ? "bg-rose-400/10 text-rose-300" : "bg-emerald-400/10 text-emerald-300")}>
              {r}
            </span>
          ))}
        </div>
      )}
      {lead.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {lead.tags.map((t) => (
            <span key={t} className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-dim ring-1 ring-line">
              #{t}
            </span>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Jobs({ jobs, now, manual }: { jobs: ScheduledJob[]; now: number; manual: boolean }) {
  return (
    <Panel title="Upcoming automation steps" icon={ListChecks} right={<span className="text-[11px] text-dim">{manual ? "time-warp: manual" : "time-warp: auto"}</span>} className="shrink-0" bodyClass="p-2">
      {jobs.length === 0 ? (
        <p className="px-2 py-3 text-[12px] text-dim">Nothing scheduled. The workflows are idle for this lead.</p>
      ) : (
        <ul className="space-y-1">
          {jobs.map((j) => {
            const left = Math.max(0, j.dueAt - now);
            return (
              <li key={j.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-panel-2">
                <Clock className="size-3.5 shrink-0 text-dim" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 font-mono text-[11px] text-gold">{j.label}</span>
                    <span className="min-w-0 truncate text-[12.5px] text-soft">{j.title}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <WfChip wf={j.workflow} />
                    <span className="font-mono text-[10.5px] text-dim">{manual ? "waiting for Run" : `runs in ${(left / 1000).toFixed(0)}s (simulated wait)`}</span>
                  </div>
                </div>
                <button
                  onClick={() => post(`/api/jobs/${j.id}/run`)}
                  title="Run this step now"
                  className="flex shrink-0 items-center gap-1 rounded-md border border-line-2 px-2 py-1 text-[11px] text-soft hover:border-gold/50 hover:text-gold"
                >
                  <FastForward className="size-3" /> Run
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Timeline({ events, lead }: { events: LeadEvent[]; lead: Lead }) {
  const base = lead.dormant ? (events[0]?.at ?? lead.createdAt) : lead.createdAt;
  const rel = (at: number) => {
    const d = at - base;
    return d < 0 || d > 86_400_000 ? fmtClock(at) : `+${fmtDuration(d)}`;
  };
  return (
    <Panel title="Automation timeline" icon={Timer} right={<span className="text-[11px] text-dim">{events.length} events</span>} className="min-h-[320px] flex-1" bodyClass="scroll-thin overflow-y-auto">
      <ol className="relative px-4 py-3">
        <span aria-hidden className="absolute top-4 bottom-4 left-[29px] w-px bg-line" />
        {events.map((e) => {
          const Icon = EVENT_ICON[e.kind];
          const tone =
            e.kind === "warning" ? "#fbbf24" : e.kind === "noshow" || e.kind === "optout" ? "#fb7185" : e.kind === "ai" || e.kind === "score" ? "#a78bfa" : e.kind === "won" || e.kind === "booking" ? "#34d399" : "#8a96aa";
          return (
            <li key={e.id} className="animate-fade-up relative flex gap-3 py-1.5">
              <span className="relative z-10 mt-0.5 flex size-[26px] shrink-0 items-center justify-center rounded-full border bg-panel" style={{ borderColor: `${tone}55` }}>
                <Icon className="size-3.5" style={{ color: tone }} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-[12.5px] text-white">{e.title}</span>
                  <WfChip wf={e.workflow} />
                </div>
                {e.detail && <p className="mt-0.5 text-[11.5px] leading-relaxed whitespace-pre-line text-dim">{e.detail}</p>}
              </div>
              <span className="shrink-0 pt-0.5 font-mono text-[10.5px] text-dim tabular-nums">{rel(e.at)}</span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
