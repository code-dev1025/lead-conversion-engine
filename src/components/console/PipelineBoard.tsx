"use client";

import { treatmentById } from "@/lib/business";
import { fmtSlot } from "@/lib/time";
import { STAGES, type PublicState } from "@/lib/types";
import { Avatar, STAGE_STYLE, money } from "./ui";

export function PipelineBoard({ state, onOpen }: { state: PublicState; onOpen: (id: string) => void }) {
  const showDormant = (l: PublicState["leads"][number]) => !l.dormant || l.tags.includes("reactivation-sent");
  return (
    <div className="scroll-thin flex min-h-0 flex-1 gap-2.5 overflow-x-auto pb-2">
      {STAGES.map((s) => {
        const leads = state.leads.filter((l) => l.stage === s.id && showDormant(l)).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
        const total = leads.reduce((a, l) => a + l.value, 0);
        const color = STAGE_STYLE[s.id].color;
        return (
          <div key={s.id} className="flex w-[218px] shrink-0 flex-col rounded-2xl border border-line bg-panel">
            <div className="border-b border-line px-3 py-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
                  <span className="size-2 rounded-full" style={{ background: color }} />
                  {s.label}
                </span>
                <span className="rounded-full bg-panel-2 px-1.5 font-mono text-[11px] text-dim">{leads.length}</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-dim">{money(total)}</div>
              <div className="mt-0.5 truncate text-[10px] text-dim/70">GHL: {s.ghlName}</div>
            </div>
            <div className="scroll-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
              {leads.map((l) => (
                <button key={l.id} onClick={() => onOpen(l.id)} className="animate-fade-up w-full rounded-xl border border-line bg-panel-2 p-2.5 text-left transition hover:border-line-2">
                  <div className="flex items-center gap-2">
                    <Avatar lead={l} size={24} />
                    <span className="truncate text-[12.5px] font-medium text-white">
                      {l.firstName} {l.lastName}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="truncate text-dim">{treatmentById(l.fields.treatment)?.name}</span>
                    <span className="font-mono text-soft">{l.score}</span>
                  </div>
                  {l.appointment && <div className="mt-1 truncate text-[10.5px] text-emerald-300/90">📅 {fmtSlot(l.appointment.start)}</div>}
                  {l.thinking && <div className="shimmer mt-1.5 h-1 rounded-full" />}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
