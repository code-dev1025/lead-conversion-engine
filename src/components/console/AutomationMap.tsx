"use client";

import { ArrowRight, Brain, Globe, Megaphone, MessageCircle, Server, Workflow } from "lucide-react";
import { WORKFLOWS, WORKFLOW_IDS } from "@/lib/workflows";
import type { PublicState } from "@/lib/types";
import { timeAgo } from "./ui";

export function AutomationMap({ state, now }: { state: PublicState; now: number }) {
  return (
    <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
      <Architecture mode={state.meta.mode} aiEngine={state.meta.aiEngine} replyMode={state.meta.aiReplyMode} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {WORKFLOW_IDS.map((id) => {
          const w = WORKFLOWS[id];
          const run = state.workflowRuns[id];
          const hot = run.lastAt && now - run.lastAt < 3500;
          return (
            <article
              key={id}
              className={`relative overflow-hidden rounded-2xl border bg-panel p-4 transition ${hot ? "animate-pulse-ring" : ""}`}
              style={{ borderColor: hot ? w.color : "#1e2635" }}
            >
              <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: w.color }} />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px]" style={{ color: w.color }}>
                    {id}
                  </div>
                  <h3 className="text-[14.5px] font-semibold text-white">{w.name}</h3>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-semibold text-white tabular-nums">{run.count}</div>
                  <div className="text-[10px] text-dim">{run.lastAt ? timeAgo(run.lastAt, now) : "not run yet"}</div>
                </div>
              </div>
              <p className="mt-2 rounded-lg bg-panel-2 px-2.5 py-1.5 text-[11.5px] text-soft">
                <span className="text-dim">Trigger · </span>
                {w.trigger}
              </p>
              <ol className="mt-2.5 space-y-1">
                {w.steps.map((s, i) => (
                  <li key={s} className="flex gap-2 text-[12px] text-dim">
                    <span className="font-mono text-[10.5px]" style={{ color: w.color }}>
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
              <p className="mt-3 border-t border-line pt-2 text-[10.5px] text-dim/80">Covers: {w.scope}</p>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function Box({ icon: Icon, title, lines, accent }: { icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; title: string; lines: string[]; accent: string }) {
  return (
    <div className="min-w-0 flex-1 rounded-2xl border border-line bg-panel p-4">
      <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
        <Icon className="size-4" style={{ color: accent }} />
        {title}
      </div>
      <ul className="mt-2 space-y-0.5">
        {lines.map((l) => (
          <li key={l} className="text-[11.5px] text-dim">
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Arrow() {
  return <ArrowRight className="hidden size-5 shrink-0 self-center text-line-2 lg:block" />;
}

function Architecture({ mode, aiEngine, replyMode }: { mode: string; aiEngine: string; replyMode: string }) {
  return (
    <div className="rounded-2xl border border-line bg-panel-2/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[12px] font-semibold tracking-[0.08em] text-soft uppercase">System architecture</h3>
        <span className="text-[11px] text-dim">
          Mode: <span className="text-white">{mode}</span> · AI replies: <span className="text-white">{replyMode === "native" ? "GHL Conversation AI" : "custom middleware"}</span>
        </span>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row">
        <Box icon={Megaphone} title="Lead sources" accent="#38bdf8" lines={["Website form (this demo)", "Facebook / Instagram lead ads", "GHL chat widget · inbound SMS", "Old database (reactivation)"]} />
        <Arrow />
        <Box icon={Workflow} title="GoHighLevel" accent="#34d399" lines={["CRM contacts · tags · custom fields", "Pipeline: Patient Acquisition", "Workflows WF1–WF8 · Calendar", "Conversations: SMS · email · chat"]} />
        <Arrow />
        <Box icon={Brain} title="AI middleware" accent="#a78bfa" lines={[aiEngine, "Extract answers → score 0–100", "Eligibility rules (safety)", "Reply · offer slots · book via API"]} />
        <Arrow />
        <Box icon={Server} title="Back into GHL" accent="#d9b779" lines={["Custom fields + ai-* tags", "Tags trigger routing workflows", "Appointments → reminders", "Everything visible to staff"]} />
      </div>
      <p className="mt-3 flex items-center gap-2 text-[11px] text-dim">
        <Globe className="size-3.5" /> Webhooks: GHL → <span className="font-mono text-soft">/api/ghl/webhook</span>
        <MessageCircle className="ml-3 size-3.5" /> GHL API v2 (Private Integration Token)
      </p>
    </div>
  );
}
