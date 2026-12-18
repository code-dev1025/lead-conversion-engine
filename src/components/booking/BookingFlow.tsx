"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarCheck2, CalendarPlus, Check, Clock3, Loader2, MapPin, Send, Sparkles } from "lucide-react";
import { BUSINESS, TREATMENTS, type TreatmentId } from "@/lib/business";
import { fmtDay, fmtSlot, fmtTime } from "@/lib/time";

interface Slot {
  start: number;
  end: number;
  label: string;
}
interface LeadView {
  firstName: string;
  treatment: TreatmentId | null;
  appointment: { start: number; end: number; status: "booked" | "confirmed"; label: string } | null;
}
type Step =
  | { kind: "loading" }
  | { kind: "manage" } // returning visitor with a booking
  | { kind: "pick" }
  | { kind: "details"; slot: Slot }
  | { kind: "done"; slot: Slot; firstName: string; moved: boolean };

const field =
  "w-full rounded-xl border border-espresso/10 bg-white/80 px-4 py-3 text-[15px] text-espresso placeholder:text-mauve/60 outline-none transition focus:border-champagne focus:bg-white focus:ring-4 focus:ring-champagne/15";

interface BookingData {
  live: boolean;
  slots: Slot[];
  lead: LeadView | null;
}
async function fetchBooking(id: string | null): Promise<BookingData> {
  const r = await fetch(`/api/booking${id ? `?lead=${encodeURIComponent(id)}` : ""}`, { cache: "no-store" });
  return r.json();
}

/** Google Calendar "add event" link (the confirmation email also carries an .ics invite). */
function googleCalendarUrl(slot: Slot) {
  const d = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `Consultation at ${BUSINESS.name}`,
    dates: `${d(slot.start)}/${d(slot.end)}`,
    location: BUSINESS.address,
    details: `${BUSINESS.offer} at ${BUSINESS.name}.`,
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function BookingFlow() {
  const [leadId, setLeadId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("lead"),
  );
  const [lead, setLead] = useState<LeadView | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [live, setLive] = useState(false);
  const [realEmail, setRealEmail] = useState(false);
  const [telegramBot, setTelegramBot] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  function apply(data: BookingData) {
    setLive(data.live);
    setSlots(data.slots);
    setLead(data.lead);
    return data;
  }
  const load = async (id: string | null) => apply(await fetchBooking(id));

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("lead");
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => {
        setRealEmail(Boolean(h.realEmail));
        setTelegramBot(h.telegramBot ?? null);
      })
      .catch(() => {});
    fetchBooking(id)
      .then(apply)
      .then((d) => setStep(d.lead?.appointment ? { kind: "manage" } : { kind: "pick" }))
      .catch(() => setStep({ kind: "pick" }));
  }, []);

  const days = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const s of slots) {
      const k = fmtDay(s.start);
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return [...map.entries()];
  }, [slots]);
  const activeDay = day ?? days[0]?.[0] ?? null;
  const daySlots = days.find(([k]) => k === activeDay)?.[1] ?? [];
  const known = Boolean(leadId && lead);

  async function book(slot: Slot, contact?: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ start: slot.start, ...(known ? { leadId } : { contact }) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        if (res.status === 409) await load(leadId);
        return;
      }
      const moved = Boolean(lead?.appointment);
      const firstName = known ? lead!.firstName : String(contact?.firstName ?? "");
      if (!known) {
        setLeadId(data.leadId);
        window.history.replaceState(null, "", `/book?lead=${data.leadId}`);
      }
      setStep({ kind: "done", slot, firstName, moved });
      void load(known ? leadId : data.leadId);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!leadId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/booking/confirm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ leadId }) });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Something went wrong");
      else {
        setConfirmed(true);
        await load(leadId);
      }
    } finally {
      setBusy(false);
    }
  }

  function onDetails(e: React.FormEvent<HTMLFormElement>, slot: Slot) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    void book(slot, {
      firstName: fd.get("firstName"),
      lastName: fd.get("lastName"),
      phone: fd.get("phone"),
      email: fd.get("email"),
      treatment: fd.get("treatment"),
      consent: fd.get("consent") === "on",
    });
  }

  if (step.kind === "loading")
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-mauve">
        <Loader2 className="size-5 animate-spin" /> Loading available times…
      </div>
    );

  if (live)
    return <p className="py-16 text-center text-mauve">Online booking runs through our GoHighLevel calendar. Please use the form on the home page.</p>;

  // ---- Thank you -----------------------------------------------------------
  if (step.kind === "done") {
    return (
      <div className="animate-fade-up mx-auto max-w-lg space-y-6 py-4 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <Check className="size-8" />
        </div>
        <div>
          <h2 className="font-display text-4xl font-medium">Thank you for booking{step.firstName ? `, ${step.firstName}` : ""}!</h2>
          <p className="mt-2 text-mauve">{step.moved ? "Your consultation has been moved." : "Your complimentary consultation is booked."}</p>
        </div>
        <div className="space-y-3 rounded-2xl border border-espresso/10 bg-white p-6 text-left">
          <p className="flex items-center gap-3 text-[15px]">
            <CalendarCheck2 className="size-5 shrink-0 text-champagne-deep" />
            <span className="font-medium">{fmtSlot(step.slot.start)}</span>
          </p>
          <p className="flex items-center gap-3 text-[15px] text-mauve">
            <Clock3 className="size-5 shrink-0 text-champagne-deep" /> {BUSINESS.consultLengthMin} minutes · Arizona time
          </p>
          <p className="flex items-center gap-3 text-[15px] text-mauve">
            <MapPin className="size-5 shrink-0 text-champagne-deep" /> {BUSINESS.address}
          </p>
        </div>
        <p className="text-[14px] text-mauve">
          {realEmail
            ? "We've emailed your confirmation with a calendar invite. Reminders will follow by text and email."
            : "Your confirmation and reminders are on their way by text and email."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {telegramBot && !live && leadId && (
            <a
              href={`https://t.me/${telegramBot}?start=${leadId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#229ED9] px-5 py-3 text-sm font-medium text-white hover:bg-[#1c8cc2]"
            >
              <Send className="size-4" /> Get my texts on Telegram
            </a>
          )}
          <a
            href={googleCalendarUrl(step.slot)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-espresso px-5 py-3 text-sm font-medium text-ivory hover:bg-[#3a2b30]"
          >
            <CalendarPlus className="size-4 text-champagne" /> Add to Google Calendar
          </a>
          <Link href="/" className="rounded-xl border border-espresso/15 px-5 py-3 text-sm text-espresso hover:bg-white">
            Back to the home page
          </Link>
        </div>
      </div>
    );
  }

  // ---- Returning visitor: confirm or move -----------------------------------
  if (step.kind === "manage" && lead?.appointment) {
    const a = lead.appointment;
    const isConfirmed = a.status === "confirmed";
    return (
      <div className="mx-auto max-w-lg space-y-6 py-4 text-center">
        <div>
          <h2 className="font-display text-4xl font-medium">Hi {lead.firstName}, here&apos;s your booking</h2>
          <p className="mt-2 text-mauve">{isConfirmed ? "You're confirmed. We look forward to seeing you!" : "Please let us know you're coming."}</p>
        </div>
        <div className="space-y-3 rounded-2xl border border-espresso/10 bg-white p-6 text-left">
          <p className="flex items-center gap-3 text-[15px]">
            <CalendarCheck2 className="size-5 shrink-0 text-champagne-deep" />
            <span className="font-medium">{a.label}</span>
            <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${isConfirmed ? "bg-emerald-50 text-emerald-700" : "bg-champagne/15 text-champagne-deep"}`}>
              {isConfirmed ? "Confirmed" : "Booked"}
            </span>
          </p>
          <p className="flex items-center gap-3 text-[15px] text-mauve">
            <MapPin className="size-5 shrink-0 text-champagne-deep" /> {BUSINESS.address}
          </p>
        </div>
        {confirmed && <p className="text-[14px] text-emerald-700">Thank you! Your visit is confirmed.</p>}
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="flex flex-wrap justify-center gap-3">
          {!isConfirmed && (
            <button
              onClick={confirm}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-espresso px-5 py-3 text-sm font-medium text-ivory hover:bg-[#3a2b30] disabled:opacity-70"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4 text-champagne" />} Yes, I&apos;ll be there
            </button>
          )}
          <button onClick={() => setStep({ kind: "pick" })} className="rounded-xl border border-espresso/15 px-5 py-3 text-sm text-espresso hover:bg-white">
            Choose a different time
          </button>
          <a
            href={googleCalendarUrl(a)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-espresso/15 px-5 py-3 text-sm text-espresso hover:bg-white"
          >
            <CalendarPlus className="size-4" /> Add to calendar
          </a>
        </div>
      </div>
    );
  }

  // ---- Your details ---------------------------------------------------------
  if (step.kind === "details") {
    const slot = step.slot;
    return (
      <div className="mx-auto max-w-lg">
        <button onClick={() => setStep({ kind: "pick" })} className="mb-4 inline-flex items-center gap-1.5 text-sm text-mauve hover:text-espresso">
          <ArrowLeft className="size-4" /> Change time
        </button>
        <div className="mb-5 flex items-center gap-3 rounded-2xl border border-champagne/40 bg-white px-5 py-4">
          <CalendarCheck2 className="size-5 text-champagne-deep" />
          <span className="font-medium">{fmtSlot(slot.start)}</span>
          <span className="ml-auto text-sm text-mauve">{BUSINESS.consultLengthMin} min</span>
        </div>
        {known && lead ? (
          <div className="space-y-3">
            <p className="text-[15px] text-mauve">Booking for {lead.firstName}. We&apos;ll send your confirmation by text and email.</p>
            {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <button
              onClick={() => void book(slot)}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-espresso px-5 py-3.5 text-[15px] font-medium text-ivory shadow-lg shadow-espresso/20 hover:bg-[#3a2b30] disabled:opacity-70"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-champagne" />} Confirm my booking
            </button>
          </div>
        ) : (
        <form onSubmit={(e) => onDetails(e, slot)} className="space-y-3" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <input name="firstName" required autoComplete="given-name" placeholder="First name" aria-label="First name" className={field} />
            <input name="lastName" autoComplete="family-name" placeholder="Last name" aria-label="Last name" className={field} />
          </div>
          <input name="phone" required type="tel" autoComplete="tel" placeholder="Mobile number" aria-label="Mobile number" className={field} />
          <input name="email" required type="email" autoComplete="email" placeholder="Email (for your confirmation)" aria-label="Email" className={field} />
          <select name="treatment" required defaultValue="" aria-label="Treatment" className={field}>
            <option value="" disabled>
              What are you interested in?
            </option>
            {TREATMENTS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <label className="flex items-start gap-2.5 pt-1 text-[12px] leading-snug text-mauve">
            <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-[#a8865a]" />
            <span>
              I agree to receive appointment confirmations and reminders from {BUSINESS.name} by text and email, including automated messages. Reply STOP to
              opt out.
            </span>
          </label>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-espresso px-5 py-3.5 text-[15px] font-medium text-ivory shadow-lg shadow-espresso/20 hover:bg-[#3a2b30] disabled:opacity-70"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-champagne" />} Confirm my booking
          </button>
        </form>
        )}
      </div>
    );
  }

  // ---- Pick a day and time --------------------------------------------------
  return (
    <div>
      {known && lead && (
        <p className="mb-5 text-center text-mauve">
          {lead.appointment ? `Pick a new time for your consultation, ${lead.firstName}.` : `Welcome back, ${lead.firstName}! Pick a time that suits you.`}
        </p>
      )}
      {days.length === 0 ? (
        <p className="py-10 text-center text-mauve">No openings right now. Please call us at {BUSINESS.phoneDisplay}.</p>
      ) : (
        <>
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Day">
            {days.map(([k, s]) => {
              const [wd, ...rest] = k.split(", ");
              const on = k === activeDay;
              return (
                <button
                  key={k}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setDay(k)}
                  className={`flex min-w-[78px] shrink-0 flex-col items-center rounded-2xl border px-3 py-2.5 transition ${
                    on ? "border-espresso bg-espresso text-ivory" : "border-espresso/10 bg-white text-espresso hover:border-champagne"
                  }`}
                >
                  <span className={`text-[11px] font-medium tracking-wider uppercase ${on ? "text-champagne" : "text-mauve"}`}>{wd}</span>
                  <span className="text-[15px] font-medium">{rest.join(", ")}</span>
                  <span className={`text-[11px] ${on ? "text-ivory/70" : "text-mauve"}`}>{s.length} open</span>
                </button>
              );
            })}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {daySlots.map((s) => (
              <button
                key={s.start}
                onClick={() => setStep({ kind: "details", slot: s })}
                disabled={busy}
                className="group flex items-center justify-center gap-1.5 rounded-xl border border-espresso/10 bg-white px-3 py-3 text-[15px] font-medium transition hover:border-champagne hover:bg-champagne/10 disabled:opacity-60"
              >
                {fmtTime(s.start)}
                <ArrowRight className="size-3.5 text-champagne-deep opacity-0 transition group-hover:opacity-100" />
              </button>
            ))}
          </div>
          <p className="mt-4 text-center text-[13px] text-mauve">Times are in Arizona time (MST). Each consultation is {BUSINESS.consultLengthMin} minutes.</p>
          {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-center text-sm text-rose-700">{error}</p>}
        </>
      )}
    </div>
  );
}
