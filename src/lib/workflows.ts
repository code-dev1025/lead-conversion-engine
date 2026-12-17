import type { WorkflowId } from "./types";

/** The eight GHL workflows. Same names/numbers as docs/02-workflows.md. */
export const WORKFLOWS: Record<
  WorkflowId,
  { name: string; short: string; color: string; trigger: string; steps: string[]; scope: string }
> = {
  WF1: {
    name: "Speed-to-Lead & Follow-up",
    short: "Speed-to-Lead",
    color: "#38bdf8",
    trigger: "Tag added: lead-new (web form, FB lead ad, chat)",
    steps: ["Create opportunity → New Lead", "Instant SMS + email (<60s)", "Notify front desk", "No reply: SMS +5m · email +1d · SMS +3d · break-up +7d", "Stop on response"],
    scope: "Speed to lead · automated SMS & email follow-up",
  },
  WF2: {
    name: "AI Conversation & Qualification",
    short: "AI Qualify",
    color: "#a78bfa",
    trigger: "Customer replied (SMS / chat / email)",
    steps: ["Webhook → AI middleware", "Extract answers → custom fields", "Score lead 0–100", "Reply / offer times / book via API"],
    scope: "AI-driven conversations · eligibility · qualification · booking",
  },
  WF3: {
    name: "Lead Routing",
    short: "Routing",
    color: "#818cf8",
    trigger: "Tag added: ai-qualified · ai-not-eligible · needs-human",
    steps: ["Qualified → move stage", "Not eligible → nurture + safe alternative", "Needs human → pause bot, task + alert"],
    scope: "CRM & pipeline management",
  },
  WF4: {
    name: "Booking Confirmation",
    short: "Confirm",
    color: "#34d399",
    trigger: "Appointment status: New (booked)",
    steps: ["Move stage → Booked", "Confirmation SMS + email", "Notify staff"],
    scope: "Appointment booking & confirmation",
  },
  WF5: {
    name: "Appointment Reminders",
    short: "Reminders",
    color: "#2dd4bf",
    trigger: "Appointment status: New / Confirmed",
    steps: ["24h before: reminder, reply C to confirm", "2h before: reminder + directions", "Reply C → status Confirmed"],
    scope: "Automated confirmations & reminders",
  },
  WF6: {
    name: "No-Show Recovery",
    short: "No-show",
    color: "#fb7185",
    trigger: "Appointment status: No-show",
    steps: ["Move stage → No-Show", "+15m: “we missed you” SMS", "+1d email · +3d final SMS", "AI rebooks on reply"],
    scope: "No-show recovery & rescheduling",
  },
  WF7: {
    name: "Reactivation & Nurture",
    short: "Reactivation",
    color: "#fbbf24",
    trigger: "Tag added: reactivate (bulk) · nurture timer",
    steps: ["Offer SMS to cold leads", "AI handles replies", "Book → Reactivated", "90-day nurture check-ins"],
    scope: "Lead reactivation",
  },
  WF8: {
    name: "Post-Visit & Reviews",
    short: "Post-visit",
    color: "#d9b779",
    trigger: "Appointment status: Showed",
    steps: ["Move stage → Showed / Won", "Review request SMS", "Rebooking reminder"],
    scope: "Pipeline close-out",
  },
};

export const WORKFLOW_IDS = Object.keys(WORKFLOWS) as WorkflowId[];
