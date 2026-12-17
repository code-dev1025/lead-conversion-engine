"use client";

import { useMemo } from "react";
import { CalendarCheck, CalendarClock, CircleDollarSign, Gauge, MessagesSquare, RotateCcw, ShieldCheck, Users, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PublicState } from "@/lib/types";
import { fmtDuration, money } from "./ui";

export function computeKpis(s: PublicState) {
  const inbound = s.leads.filter((l) => !l.dormant);
  const timed = inbound.filter((l) => l.speedToLeadMs !== undefined);
  const avgStl = timed.length ? timed.reduce((a, l) => a + l.speedToLeadMs!, 0) / timed.length : null;
  const under60 = timed.length ? timed.filter((l) => l.speedToLeadMs! < 60_000).length / timed.length : null;
  const contacted = s.leads.filter((l) => l.firstResponseAt || l.tags.includes("reactivation-sent"));
  const replied = contacted.filter((l) => l.repliedAt);
  const qualified = s.leads.filter((l) => l.qualification === "qualified");
  const allAppts = s.leads.flatMap((l) => [...l.pastAppointments, ...(l.appointment ? [l.appointment] : [])]);
  const bookedLeads = s.leads.filter((l) => l.appointment || l.pastAppointments.length);
  const showed = allAppts.filter((a) => a.status === "showed").length;
  const noshow = allAppts.filter((a) => a.status === "noshow").length;
  const recovered = s.leads.filter((l) => l.recoveredNoShow).length;
  const reactivated = s.leads.filter((l) => l.reactivated);
  const pipelineStages = new Set(["booked", "confirmed", "showed", "won"]);
  const pipeline = s.leads.filter((l) => pipelineStages.has(l.stage)).reduce((a, l) => a + l.value, 0);
  const won = s.leads.filter((l) => l.stage === "won").reduce((a, l) => a + l.value, 0);
  return {
    leads: inbound.length,
    avgStl,
    under60,
    replyRate: contacted.length ? replied.length / contacted.length : null,
    qualified: qualified.length,
    booked: bookedLeads.length,
    showRate: showed + noshow ? showed / (showed + noshow) : null,
    noshow,
    recovered,
    reactivated: reactivated.length,
    reactivatedValue: reactivated.reduce((a, l) => a + l.value, 0),
    pipeline,
    won,
  };
}

const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

export function KpiStrip({ state }: { state: PublicState }) {
  const k = useMemo(() => computeKpis(state), [state]);
  const tiles: { icon: LucideIcon; label: string; value: string; sub: string; accent?: string; hero?: boolean }[] = [
    {
      icon: Zap,
      label: "Speed-to-lead",
      value: k.avgStl === null ? "–" : fmtDuration(k.avgStl),
      sub: k.under60 === null ? "target < 60s" : `${pct(k.under60)} under 60s`,
      accent: "#34d399",
      hero: true,
    },
    { icon: Users, label: "New leads", value: String(k.leads), sub: "web · ads · chat" },
    { icon: MessagesSquare, label: "Reply rate", value: pct(k.replyRate), sub: "leads who engaged" },
    { icon: ShieldCheck, label: "Qualified", value: String(k.qualified), sub: "passed AI screening" },
    { icon: CalendarCheck, label: "Booked", value: String(k.booked), sub: "consultations" },
    { icon: Gauge, label: "Show rate", value: pct(k.showRate), sub: `${k.noshow} no-show${k.noshow === 1 ? "" : "s"}` },
    { icon: CalendarClock, label: "Recovered", value: String(k.recovered), sub: "no-shows rebooked", accent: "#fb7185" },
    { icon: RotateCcw, label: "Reactivated", value: String(k.reactivated), sub: `${money(k.reactivatedValue)} revived`, accent: "#fbbf24" },
    { icon: CircleDollarSign, label: "Pipeline", value: money(k.pipeline), sub: `${money(k.won)} won`, accent: "#d9b779" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2.5 md:grid-cols-5 xl:grid-cols-9">
      {tiles.map((t) => (
        <div
          key={t.label}
          className={`relative overflow-hidden rounded-xl border px-3.5 py-3 ${t.hero ? "border-emerald-400/30 bg-emerald-400/[0.06]" : "border-line bg-panel"}`}
        >
          <div className="flex items-center gap-1.5 truncate text-[10.5px] font-medium tracking-[0.06em] whitespace-nowrap text-dim uppercase">
            <t.icon className="size-3.5" style={{ color: t.accent ?? "#8a96aa" }} />
            {t.label}
          </div>
          <div className="mt-1 font-mono text-[22px] leading-tight font-semibold text-white tabular-nums">{t.value}</div>
          <div className="truncate text-[11px] text-dim">{t.sub}</div>
        </div>
      ))}
    </div>
  );
}
