"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";
import { Zap } from "lucide-react";
import { treatmentById } from "@/lib/business";
import type { Lead, Message, PublicState } from "@/lib/types";
import { Avatar, StageChip, fmtDuration, timeAgo } from "./ui";

type Filter = "active" | "booked" | "database" | "all";

export function LeadList({ state, selectedId, onSelect, now }: { state: PublicState; selectedId?: string; onSelect: (id: string) => void; now: number }) {
  const [filter, setFilter] = useState<Filter>("active");
  const lastMsg = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of state.messages) if (m.channel !== "internal" && m.channel !== "email") map.set(m.leadId, m);
    return map;
  }, [state.messages]);

  const leads = useMemo(() => {
    const isDb = (l: Lead) => l.dormant && !l.tags.includes("reactivation-sent");
    const list = state.leads.filter((l) => {
      if (filter === "database") return l.dormant;
      if (filter === "booked") return Boolean(l.appointment);
      if (filter === "active") return !isDb(l);
      return true;
    });
    return list.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  }, [state.leads, filter]);

  const counts = {
    active: state.leads.filter((l) => !(l.dormant && !l.tags.includes("reactivation-sent"))).length,
    booked: state.leads.filter((l) => l.appointment).length,
    database: state.leads.filter((l) => l.dormant).length,
    all: state.leads.length,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1 border-b border-line px-3 py-2">
        {(["active", "booked", "database", "all"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={clsx(
              "rounded-md px-2 py-1 text-[11.5px] font-medium capitalize transition",
              filter === f ? "bg-panel-2 text-white ring-1 ring-line-2" : "text-dim hover:text-soft",
            )}
          >
            {f} <span className="text-dim">{counts[f]}</span>
          </button>
        ))}
      </div>
      <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {leads.length === 0 && (
          <li className="px-3 py-10 text-center text-[13px] text-dim">
            No leads yet. Launch a scenario above or submit the lead form.
          </li>
        )}
        {leads.map((l) => {
          const m = lastMsg.get(l.id);
          const waiting = !l.firstResponseAt && !l.dormant && l.origin !== "live";
          return (
            <li key={l.id}>
              <button
                onClick={() => onSelect(l.id)}
                className={clsx(
                  "w-full rounded-xl px-3 py-2.5 text-left transition",
                  selectedId === l.id ? "bg-panel-2 ring-1 ring-gold/40" : "hover:bg-panel-2/60",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Avatar lead={l} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-medium text-white">
                        {l.firstName} {l.lastName}
                      </span>
                      <span className="shrink-0 text-[10.5px] text-dim">{timeAgo(l.lastActivityAt, now)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <StageChip stage={l.stage} />
                      <span className="truncate text-[11px] text-dim">{treatmentById(l.fields.treatment)?.name}</span>
                      {l.speedToLeadMs !== undefined && (
                        <span className="ml-auto flex shrink-0 items-center gap-0.5 font-mono text-[10.5px] text-emerald-300">
                          <Zap className="size-3" />
                          {fmtDuration(l.speedToLeadMs)}
                        </span>
                      )}
                      {waiting && <span className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-amber-300" />}
                    </div>
                  </div>
                </div>
                {m && (
                  <p className="mt-1.5 truncate pl-[42px] text-[11.5px] text-dim">
                    {m.direction === "in" ? "↩ " : ""}
                    {m.body}
                  </p>
                )}
                {l.thinking && <div className="shimmer mt-1.5 ml-[42px] h-1 rounded-full" />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
