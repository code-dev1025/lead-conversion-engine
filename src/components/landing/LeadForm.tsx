"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, MessageCircle, Send, Sparkles } from "lucide-react";
import { BUSINESS, TREATMENTS, type TreatmentId } from "@/lib/business";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "error"; message: string } | { kind: "sent"; leadId: string; firstName: string; at: number; emailed?: boolean };

export function LeadForm({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [mode, setMode] = useState<"simulation" | "live" | null>(null);
  const [realEmail, setRealEmail] = useState(false);
  const [telegramBot, setTelegramBot] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => {
        setMode(h.mode);
        setRealEmail(Boolean(h.realEmail));
        setTelegramBot(h.telegramBot ?? null);
      })
      .catch(() => setMode(null));
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firstName: fd.get("firstName"),
          lastName: fd.get("lastName"),
          phone: fd.get("phone"),
          email: fd.get("email"),
          treatment: fd.get("treatment") as TreatmentId,
          message: fd.get("message") || undefined,
          consent: fd.get("consent") === "on",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      setStatus({ kind: "sent", leadId: data.leadId, firstName: data.firstName, at: Date.now(), emailed: realEmail && Boolean(String(fd.get("email") ?? "").trim()) });
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong" });
    }
  }

  if (status.kind === "sent") return <Sent firstName={status.firstName} leadId={status.leadId} since={status.at} mode={mode} emailed={status.emailed} telegramBot={telegramBot} onReset={() => setStatus({ kind: "idle" })} />;

  const field =
    "w-full rounded-xl border border-espresso/10 bg-white/80 px-4 py-3 text-[15px] text-espresso placeholder:text-mauve/60 outline-none transition focus:border-champagne focus:bg-white focus:ring-4 focus:ring-champagne/15";

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <label className="sr-only" htmlFor="firstName">First name</label>
        <input id="firstName" name="firstName" required autoComplete="given-name" placeholder="First name" className={field} />
        <label className="sr-only" htmlFor="lastName">Last name</label>
        <input id="lastName" name="lastName" autoComplete="family-name" placeholder="Last name" className={field} />
      </div>
      <label className="sr-only" htmlFor="phone">Mobile number</label>
      <input id="phone" name="phone" required type="tel" autoComplete="tel" placeholder="Mobile number" className={field} />
      <label className="sr-only" htmlFor="email">Email</label>
      <input id="email" name="email" type="email" autoComplete="email" placeholder="Email (optional)" className={field} />
      <label className="sr-only" htmlFor="treatment">Treatment</label>
      <select id="treatment" name="treatment" required defaultValue="" className={`${field} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%238c6f76%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_1rem_center] bg-no-repeat`}>
        <option value="" disabled>
          What are you interested in?
        </option>
        {TREATMENTS.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {!compact && (
        <>
          <label className="sr-only" htmlFor="message">Message</label>
          <textarea id="message" name="message" rows={2} placeholder="Anything we should know? (optional)" className={`${field} resize-none`} />
        </>
      )}
      <label className="flex items-start gap-2.5 pt-1 text-[12px] leading-snug text-mauve">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-[#a8865a]" />
        <span>
          I agree to receive texts and emails from {BUSINESS.name} about my inquiry, including automated messages. Msg &amp; data rates may apply. Reply STOP
          to opt out.
        </span>
      </label>
      {status.kind === "error" && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{status.message}</p>}
      <button
        type="submit"
        disabled={status.kind === "sending"}
        className="group flex w-full items-center justify-center gap-2 rounded-xl bg-espresso px-5 py-3.5 text-[15px] font-medium text-ivory shadow-lg shadow-espresso/20 transition hover:bg-[#3a2b30] disabled:opacity-70"
      >
        {status.kind === "sending" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-champagne" />}
        Book my free consultation
        <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
      </button>
      <p className="text-center text-[12px] text-mauve/80">We reply in under 60 seconds, 7 days a week.</p>
    </form>
  );
}

function Sent({ firstName, leadId, since, mode, emailed, telegramBot, onReset }: { firstName: string; leadId: string; since: number; mode: "simulation" | "live" | null; emailed?: boolean; telegramBot?: string | null; onReset: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  const [responded, setResponded] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    timer.current = setInterval(() => setElapsed(Date.now() - since), 100);
    const poll = setInterval(async () => {
      try {
        const s = await (await fetch(`/api/state?lead=${leadId}`)).json();
        const lead = s.leads?.find((l: { id: string }) => l.id === leadId);
        if (lead?.speedToLeadMs) {
          setResponded(lead.speedToLeadMs);
          clearInterval(poll);
          if (timer.current) clearInterval(timer.current);
        }
      } catch {}
    }, 700);
    return () => {
      if (timer.current) clearInterval(timer.current);
      clearInterval(poll);
    };
  }, [leadId, since]);

  const shown = responded ?? elapsed;
  return (
    <div className="animate-fade-up space-y-5 py-2 text-center">
      <div className={`mx-auto flex size-14 items-center justify-center rounded-full ${responded ? "bg-emerald-50 text-emerald-600" : "bg-champagne/15 text-champagne-deep"}`}>
        {responded ? <Check className="size-7" /> : <MessageCircle className="size-7" />}
      </div>
      <div>
        <h3 className="font-display text-3xl text-espresso">Thank you, {firstName}!</h3>
        <p className="mt-1 text-[15px] text-mauve">
          {responded ? `${BUSINESS.assistantName} just texted you.` : `${BUSINESS.assistantName} is texting you now…`}
        </p>
      </div>
      <div className="mx-auto w-fit rounded-2xl border border-espresso/10 bg-white px-6 py-3">
        <div className="text-[11px] font-medium tracking-[0.18em] text-mauve uppercase">{responded ? "Responded in" : "Response timer"}</div>
        <div className={`font-mono text-3xl tabular-nums ${responded ? "text-emerald-600" : "text-espresso"}`}>{(shown / 1000).toFixed(1)}s</div>
      </div>
      <p className="text-[13px] text-mauve">
        {mode === "live"
          ? "Check your phone and email."
          : telegramBot
            ? `Tap the Telegram button to get ${BUSINESS.assistantName}'s texts on your phone and chat with her.${emailed ? " Your emails are on their way to your inbox." : ""}`
            : emailed
            ? "Check your email inbox. In this demo the text messages appear in the Control Room's phone view."
            : "Demo mode: the text appears in the Control Room's phone view."}
      </p>
      {telegramBot && mode !== "live" && (
        <a
          href={`https://t.me/${telegramBot}?start=${leadId}`}
          target="_blank"
          rel="noreferrer"
          className="mx-auto flex w-fit items-center gap-2 rounded-xl bg-[#229ED9] px-5 py-3 text-sm font-medium text-white hover:bg-[#1c8cc2]"
        >
          <Send className="size-4" /> Get my messages on Telegram
        </a>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        <a href={`/console?lead=${leadId}`} target="_blank" rel="noreferrer" className="rounded-xl bg-espresso px-4 py-2.5 text-sm font-medium text-ivory hover:bg-[#3a2b30]">
          Watch it in the Control Room ↗
        </a>
        <a href={`/book?lead=${leadId}`} className="rounded-xl border border-espresso/15 px-4 py-2.5 text-sm text-espresso hover:bg-white">
          Pick a time now
        </a>
        <button onClick={onReset} className="rounded-xl border border-espresso/15 px-4 py-2.5 text-sm text-espresso hover:bg-white">
          Submit another
        </button>
      </div>
    </div>
  );
}
