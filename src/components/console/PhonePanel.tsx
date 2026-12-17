"use client";

import clsx from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { BellRing, Mail, MessageSquare, RefreshCw, Send, Smartphone } from "lucide-react";
import { BUSINESS } from "@/lib/business";
import type { Lead, Message, PublicState } from "@/lib/types";
import { WfChip, fmtClock } from "./ui";
import { post } from "./useDemoState";

type Tab = "sms" | "email" | "team";

const QUICK_REPLIES = [
  "Yes, first time!",
  "How much does it cost?",
  "Within the next 2 weeks",
  "I'm 32 and not pregnant",
  "That price works",
  "Afternoons are best",
  "The first one works",
  "C",
  "I need to reschedule",
  "Can I talk to a real person?",
  "STOP",
];

export function PhonePanel({ state, lead }: { state: PublicState; lead: Lead }) {
  const [tab, setTab] = useState<Tab>("sms");
  const msgs = useMemo(() => state.messages.filter((m) => m.leadId === lead.id).sort((a, b) => a.at - b.at), [state.messages, lead.id]);
  const texts = msgs.filter((m) => m.channel === "sms" || m.channel === "chat");
  const emails = msgs.filter((m) => m.channel === "email");
  const team = msgs.filter((m) => m.channel === "internal" || m.sender === "staff");
  const leadTyping = state.jobs.some((j) => j.leadId === lead.id && j.kind === "persona_reply");

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-panel">
      <div className="flex items-center gap-1 border-b border-line p-2">
        {(
          [
            ["sms", MessageSquare, lead.replyChannel && lead.replyChannel !== "SMS" ? "Chat" : "SMS", texts.length],
            ["email", Mail, "Email", emails.length],
            ["team", BellRing, "Team", team.length],
          ] as const
        ).map(([id, Icon, label, n]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={clsx(
              "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium transition",
              tab === id ? "bg-panel-2 text-white ring-1 ring-line-2" : "text-dim hover:text-soft",
            )}
          >
            <Icon className="size-3.5" /> {label}
            <span className="text-dim">{n}</span>
          </button>
        ))}
      </div>
      {tab === "sms" && <Phone lead={lead} texts={texts} aiTyping={lead.thinking} leadTyping={leadTyping} />}
      {tab === "email" && <EmailList emails={emails} />}
      {tab === "team" && <TeamFeed lead={lead} team={team} />}
    </div>
  );
}

function Phone({ lead, texts, aiTyping, leadTyping }: { lead: Lead; texts: Message[]; aiTyping: boolean; leadTyping: boolean }) {
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const live = lead.origin === "live";

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [texts.length, aiTyping, leadTyping]);

  async function send(text: string) {
    if (!text.trim()) return;
    setErr(null);
    setDraft("");
    try {
      await post(`/api/leads/${lead.id}/reply`, { text });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center p-3">
      <div className="flex min-h-0 w-full max-w-[360px] flex-1 flex-col overflow-hidden rounded-[34px] border-[6px] border-[#1b2230] bg-[#f4f1ec] shadow-2xl shadow-black/40">
        {/* status + header */}
        <div className="flex items-center justify-between bg-[#f4f1ec] px-5 pt-2 text-[10px] font-semibold text-[#2b2024]">
          <span>9:41</span>
          <span className="h-4 w-20 rounded-full bg-[#1b2230]" />
          <span>5G ▮▮▮</span>
        </div>
        <div className="flex flex-col items-center border-b border-black/5 bg-[#f4f1ec]/95 pt-1.5 pb-2">
          <span className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-[#c8a97e] to-[#8c6f76] font-display text-sm font-semibold text-white">S</span>
          <span className="mt-0.5 text-[11.5px] font-medium text-[#2b2024]">{BUSINESS.name}</span>
          <span className="text-[9.5px] text-[#8c6f76]">{live ? `${lead.replyChannel ?? "SMS"} · live via GoHighLevel` : `Text message · to ${lead.firstName}'s phone`}</span>
        </div>
        <div ref={scroller} className="scroll-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
          {texts.length === 0 && <p className="pt-10 text-center text-[11px] text-[#8c6f76]">No messages yet</p>}
          {texts.map((m, i) => {
            const mine = m.direction === "in"; // the lead's own messages, right side
            const prev = texts[i - 1];
            const gap = !prev || m.at - prev.at > 120_000;
            return (
              <div key={m.id} className="animate-fade-up">
                {gap && <div className="py-1 text-center text-[9.5px] text-[#8c6f76]">{fmtClock(m.at)}</div>}
                <div className={clsx("flex", mine ? "justify-end" : "justify-start")}>
                  <div
                    className={clsx(
                      "max-w-[82%] rounded-[18px] px-3 py-2 text-[13px] leading-snug whitespace-pre-line",
                      mine ? "rounded-br-md bg-[#0a84ff] text-white" : m.sender === "staff" ? "rounded-bl-md bg-[#e9dfcf] text-[#2b2024]" : "rounded-bl-md bg-white text-[#2b2024] shadow-sm",
                    )}
                  >
                    {m.body}
                  </div>
                </div>
                {!mine && (
                  <div className="mt-0.5 flex items-center gap-1 pl-1 text-[9px] text-[#8c6f76]">
                    {m.sender === "ai" ? "✦ AI concierge" : m.sender === "staff" ? "Team member" : "Automation"}
                    {m.workflow && <span className="opacity-80">· {m.workflow}</span>}
                  </div>
                )}
              </div>
            );
          })}
          {aiTyping && <Typing side="left" />}
          {leadTyping && !aiTyping && <Typing side="right" />}
        </div>
        <div className="border-t border-black/5 bg-white/70 p-2">
          {live ? (
            <div className="flex items-center justify-between gap-2 px-1 py-1 text-[10.5px] text-[#8c6f76]">
              <span>
                <Smartphone className="mr-1 inline size-3" />
                Live lead: reply from the real phone / chat
              </span>
              <button onClick={() => post(`/api/leads/${lead.id}/action`, { action: "sync" })} className="flex items-center gap-1 rounded-full bg-[#2b2024] px-2 py-1 text-[10px] text-white">
                <RefreshCw className="size-3" /> Sync
              </button>
            </div>
          ) : (
            <>
              <div className="scroll-thin mb-1.5 flex gap-1 overflow-x-auto pb-1">
                {QUICK_REPLIES.map((q) => (
                  <button key={q} onClick={() => send(q)} className="shrink-0 rounded-full border border-[#0a84ff]/30 bg-white px-2 py-0.5 text-[10.5px] text-[#0a84ff] hover:bg-[#0a84ff]/5">
                    {q}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(draft);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Reply as ${lead.firstName}…`}
                  disabled={lead.optedOut}
                  className="min-w-0 flex-1 rounded-full border border-black/10 bg-white px-3 py-1.5 text-[12.5px] text-[#2b2024] outline-none placeholder:text-[#8c6f76]/70 focus:border-[#0a84ff]/50"
                />
                <button type="submit" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#0a84ff] text-white disabled:opacity-40" disabled={!draft.trim()}>
                  <Send className="size-3.5" />
                </button>
              </form>
              {err && <p className="px-2 pt-1 text-[10.5px] text-rose-600">{err}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Typing({ side }: { side: "left" | "right" }) {
  return (
    <div className={clsx("flex", side === "right" ? "justify-end" : "justify-start")}>
      <div className={clsx("flex gap-1 rounded-[18px] px-3 py-2.5", side === "right" ? "bg-[#0a84ff]/80" : "bg-white shadow-sm")}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={clsx("typing-dot size-1.5 rounded-full", side === "right" ? "bg-white" : "bg-[#8c6f76]")} />
        ))}
      </div>
    </div>
  );
}

function EmailList({ emails }: { emails: Message[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!emails.length) return <p className="p-6 text-center text-[12px] text-dim">No emails yet</p>;
  return (
    <ul className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      {[...emails].reverse().map((m) => (
        <li key={m.id} className="rounded-xl border border-line bg-panel-2">
          <button onClick={() => setOpen(open === m.id ? null : m.id)} className="w-full px-3 py-2.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[12.5px] font-medium text-white">{m.subject}</span>
              <WfChip wf={m.workflow} />
            </div>
            <div className="mt-0.5 text-[10.5px] text-dim">
              {BUSINESS.name} · {fmtClock(m.at)}
            </div>
            {open !== m.id && <p className="mt-1 line-clamp-2 text-[11.5px] text-dim">{m.body}</p>}
          </button>
          {open === m.id && <div className="border-t border-line px-3 py-3 text-[12px] leading-relaxed whitespace-pre-line text-soft">{m.body}</div>}
        </li>
      ))}
    </ul>
  );
}

function TeamFeed({ lead, team }: { lead: Lead; team: Message[] }) {
  const [draft, setDraft] = useState("");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {team.length === 0 && <p className="pt-6 text-center text-[12px] text-dim">No staff alerts for this lead</p>}
        {team.map((m) => (
          <li key={m.id} className="rounded-xl border border-line bg-panel-2 px-3 py-2">
            <div className="flex items-center justify-between text-[10.5px] text-dim">
              <span>{m.sender === "staff" ? "Sent by staff to lead" : "Internal notification"}</span>
              <span>{fmtClock(m.at)}</span>
            </div>
            <p className="mt-1 text-[12.5px] text-soft">{m.body}</p>
          </li>
        ))}
      </ul>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          await post(`/api/leads/${lead.id}/action`, { action: "staff_reply", text: draft });
          setDraft("");
        }}
        className="flex gap-1.5 border-t border-line p-2"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Text ${lead.firstName} as a team member…`}
          className="min-w-0 flex-1 rounded-lg border border-line-2 bg-panel-2 px-3 py-1.5 text-[12.5px] text-white outline-none placeholder:text-dim focus:border-gold/50"
        />
        <button className="rounded-lg bg-gold px-3 text-[12px] font-medium text-ink">Send</button>
      </form>
    </div>
  );
}
