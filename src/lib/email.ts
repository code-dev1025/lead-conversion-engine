/**
 * Real email delivery for the demo (simulation mode), over SMTP.
 *
 * When SMTP_USER and SMTP_PASS are set, emails the automation sends to a lead who filled
 * in the form themselves really arrive in their inbox. Scenario characters and dormant
 * demo leads have made-up addresses and never get real email. A daily cap keeps a public
 * demo from being used to send spam.
 *
 * Gmail: turn on 2-Step Verification, create an app password at
 * https://myaccount.google.com/apppasswords and use it as SMTP_PASS.
 * In live mode GoHighLevel sends the emails instead.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { BUSINESS } from "./business";
import type { Lead } from "./types";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const emailConfig = {
  get user() {
    return env("SMTP_USER");
  },
  get enabled() {
    return Boolean(env("SMTP_USER") && env("SMTP_PASS"));
  },
  get dailyLimit() {
    const n = Number(env("EMAIL_DAILY_LIMIT"));
    return Number.isFinite(n) && n > 0 ? n : 40;
  },
};

const g = globalThis as unknown as { __mailer?: Transporter; __mailCount?: { day: string; n: number } };

function transporter(): Transporter {
  if (!g.__mailer) {
    const port = Number(env("SMTP_PORT") ?? 465);
    g.__mailer = nodemailer.createTransport({
      host: env("SMTP_HOST") ?? "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS")?.replace(/\s+/g, "") },
    });
  }
  return g.__mailer;
}

/** Only real people who used the form get real email; demo characters never do. */
export function wantsRealEmail(lead: Lead): boolean {
  return emailConfig.enabled && lead.origin === "simulation" && !lead.scenario && !lead.dormant && /\S+@\S+\.\S+/.test(lead.email);
}

function underDailyLimit(): boolean {
  const day = new Date().toISOString().slice(0, 10);
  if (g.__mailCount?.day !== day) g.__mailCount = { day, n: 0 };
  if (g.__mailCount.n >= emailConfig.dailyLimit) return false;
  g.__mailCount.n++;
  return true;
}

const DEMO_NOTE = `This is a demo of an automated lead follow-up system. ${BUSINESS.name} is a fictional business.`;

function html(body: string): string {
  const esc = body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paragraphs = esc
    .split("\n\n")
    .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br/>")}</p>`)
    .join("");
  return `<div style="background:#f7f3ef;padding:28px 12px;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #eadfd6">
    <div style="padding:20px 28px;border-bottom:1px solid #eadfd6">
      <div style="font-family:Georgia,serif;font-size:22px;color:#3b2a2f">${BUSINESS.name}</div>
      <div style="font-size:12px;color:#8c6f76;margin-top:2px">${BUSINESS.tagline}</div>
    </div>
    <div style="padding:24px 28px;font-size:15px;line-height:1.6;color:#2b2024">${paragraphs}</div>
    <div style="padding:14px 28px;background:#faf7f4;font-size:11px;color:#9a8a8f">${BUSINESS.address}<br/>${DEMO_NOTE}</div>
  </div>
</div>`;
}

export interface CalendarInvite {
  start: number;
  end: number;
  title: string;
  /** Stable id so a rescheduled booking updates the same calendar entry. */
  uid: string;
}

const icsDate = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** An iCalendar invite (opens as "Add to calendar" in Gmail, Outlook and Apple Mail). */
function ics(lead: Lead, invite: CalendarInvite, organizer: string): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lead Engine Demo//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${invite.uid}@lead-engine-demo`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(invite.start)}`,
    `DTEND:${icsDate(invite.end)}`,
    `SUMMARY:${icsText(invite.title)}`,
    `LOCATION:${icsText(BUSINESS.address)}`,
    `DESCRIPTION:${icsText(`${BUSINESS.offer} at ${BUSINESS.name}. ${DEMO_NOTE}`)}`,
    `ORGANIZER;CN=${icsText(BUSINESS.name)}:mailto:${organizer}`,
    `ATTENDEE;CN=${icsText(`${lead.firstName} ${lead.lastName}`.trim())};ROLE=REQ-PARTICIPANT;RSVP=FALSE:mailto:${lead.email}`,
    "STATUS:CONFIRMED",
    "SEQUENCE:0",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(invite.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** Send one email. Resolves to a short status line for the activity log. */
export async function deliverEmail(
  lead: Lead,
  mail: { subject: string; body: string; invite?: CalendarInvite },
): Promise<{ ok: boolean; note: string }> {
  if (!underDailyLimit()) return { ok: false, note: `Daily email limit (${emailConfig.dailyLimit}) reached` };
  try {
    await transporter().sendMail({
      from: { name: env("EMAIL_FROM_NAME") ?? BUSINESS.name, address: emailConfig.user! },
      to: lead.firstName ? { name: `${lead.firstName} ${lead.lastName}`.trim(), address: lead.email } : lead.email,
      subject: mail.subject,
      text: `${mail.body}\n\n--\n${BUSINESS.name} · ${BUSINESS.address}\n${DEMO_NOTE}`,
      html: html(mail.body),
      ...(mail.invite ? { icalEvent: { filename: "consultation.ics", method: "REQUEST", content: ics(lead, mail.invite, emailConfig.user!) } } : {}),
    });
    return { ok: true, note: `Delivered to ${lead.email}${mail.invite ? " (with calendar invite)" : ""}` };
  } catch (err) {
    return { ok: false, note: err instanceof Error ? err.message : String(err) };
  }
}
