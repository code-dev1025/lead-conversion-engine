/**
 * Outbound channels. In simulation, messages land in the console's phone/inbox mock.
 * In live mode they are sent through GoHighLevel's Conversations API, so they appear in
 * the GHL inbox and reach the lead's real phone/email.
 */
import { config } from "../config";
import { BUSINESS } from "../business";
import { store } from "../store";
import { ghl } from "../ghl/client";
import { deliverEmail, wantsRealEmail, type CalendarInvite } from "../email";
import { sendTelegram, wantsRealTelegram } from "../telegram";
import { track } from "../background";
import { channelOf, type Lead, type Sender, type WorkflowId } from "../types";

interface SendOpts {
  sender?: Sender;
  workflow?: WorkflowId;
  /** Set false for touches that GHL itself sends in live mode (we only mirror them). */
  liveSend?: boolean;
}

/**
 * Send a conversational text. Simulation: SMS into the phone mock. Live: through GHL on the
 * channel the lead last used (SMS, Live Chat widget, WhatsApp, email...).
 */
export async function sendSms(lead: Lead, body: string, opts: SendOpts = {}) {
  const sender = opts.sender ?? "automation";
  if (!body.trim() || lead.optedOut) return;
  let ghlMessageId: string | undefined;
  const live = config.mode === "live" && lead.origin === "live";
  const channel = live ? channelOf(lead.replyChannel) : "sms";
  if (live && opts.liveSend !== false) {
    if (!lead.ghlContactId) {
      store.log(lead.id, "warning", "Cannot send: lead has no GHL contact id");
      return;
    }
    try {
      const res =
        lead.replyChannel === "Email"
          ? await ghl.sendEmail(lead.ghlContactId, `Re: your ${BUSINESS.shortName} consultation`, textToHtml(body))
          : await ghl.sendText(lead.ghlContactId, body, lead.replyChannel ?? "SMS");
      ghlMessageId = res.messageId;
      if (res.conversationId) store.updateLead(lead.id, { ghlConversationId: res.conversationId });
    } catch (err) {
      store.log(lead.id, "warning", `${lead.replyChannel ?? "SMS"} failed to send via GHL`, { detail: errMsg(err), workflow: opts.workflow });
      return;
    }
  }
  store.addMessage({ leadId: lead.id, direction: "out", channel, sender, body, workflow: opts.workflow, ghlMessageId });
  // Demo: a real person who connected Telegram on the thank-you page also gets the text there.
  const chatId = store.lead(lead.id)?.telegramChatId ?? lead.telegramChatId;
  if (!live && chatId && wantsRealTelegram(lead)) {
    void track(
      sendTelegram(chatId, body).then((r) => {
        if (!r.ok) store.log(lead.id, "warning", "Telegram message could not be sent", { detail: r.note, workflow: opts.workflow });
      }),
    );
  }
}

export async function sendEmail(lead: Lead, mail: { subject: string; body: string; invite?: CalendarInvite }, opts: SendOpts = {}) {
  if (lead.optedOut) return;
  if (config.mode === "live" && lead.origin === "live" && opts.liveSend !== false && lead.ghlContactId) {
    try {
      await ghl.sendEmail(lead.ghlContactId, mail.subject, textToHtml(mail.body));
    } catch (err) {
      store.log(lead.id, "warning", "Email failed to send via GHL", { detail: errMsg(err), workflow: opts.workflow });
      return;
    }
  }
  store.addMessage({
    leadId: lead.id,
    direction: "out",
    channel: "email",
    sender: opts.sender ?? "automation",
    subject: mail.subject,
    body: mail.body,
    workflow: opts.workflow,
  });
  // Demo: a real person who used the form also gets the email in their real inbox.
  if (config.mode !== "live" && wantsRealEmail(lead)) {
    void track(
      deliverEmail(lead, mail).then((r) =>
        r.ok
          ? store.log(lead.id, "email", `Real email sent: "${mail.subject}"`, { detail: r.note, workflow: opts.workflow })
          : store.log(lead.id, "warning", "Real email could not be sent", { detail: r.note, workflow: opts.workflow }),
      ),
    );
  }
}

/** Internal staff notification (GHL "Internal Notification" action in live mode). */
export function notifyStaff(lead: Lead, body: string, workflow?: WorkflowId) {
  store.addMessage({ leadId: lead.id, direction: "out", channel: "internal", sender: "automation", body, workflow });
}

export function textToHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#2b2024">${esc
    .split("\n\n")
    .map((p) => `<p>${p.replace(/\n/g, "<br/>")}</p>`)
    .join("")}</div>`;
}

export function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
