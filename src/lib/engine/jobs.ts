/**
 * Simulation scheduler. Real workflows wait minutes or days between steps; the demo
 * compresses those waits on a log scale (5 min ≈ 8 s, 1 day ≈ 14 s, 7 days ≈ 16 s)
 * so a full lifecycle plays out in about a minute. In "manual" time-warp mode nothing
 * runs until the presenter clicks "Run now".
 */
import { store, uid } from "../store";
import { track } from "../background";
import { claimJob, syncShared } from "../shared";
import { humanDelay } from "../time";
import type { JobKind, ScheduledJob, WorkflowId } from "../types";

export function compress(nominalMs: number): number {
  return Math.round(6000 + 2500 * Math.log10(Math.max(0, nominalMs) / 60_000 + 1));
}

export function schedule(
  leadId: string,
  kind: JobKind,
  nominalMs: number,
  title: string,
  workflow: WorkflowId,
  payload?: Record<string, unknown>,
  opts: { realDelayMs?: number } = {},
): ScheduledJob {
  const now = Date.now();
  const job: ScheduledJob = {
    id: uid(),
    leadId,
    kind,
    workflow,
    title,
    label: kind === "persona_reply" ? "typing…" : humanDelay(nominalMs),
    nominalMs,
    dueAt: now + (opts.realDelayMs ?? compress(nominalMs)),
    createdAt: now,
    payload,
  };
  store.addJob(job);
  return job;
}

export function cancelJobs(leadId: string, kinds: JobKind[]): number {
  const doomed = store.state.jobs.filter((j) => j.leadId === leadId && kinds.includes(j.kind));
  doomed.forEach((j) => store.removeJob(j.id));
  return doomed.length;
}

type Runner = (job: ScheduledJob) => Promise<void>;
const g = globalThis as unknown as { __jobTicker?: NodeJS.Timeout; __jobRunner?: Runner; __jobBusy?: Set<string> };

export function setRunner(fn: Runner) {
  g.__jobRunner = fn;
  ensureTicker();
}

export async function runJobNow(jobId: string) {
  const job = store.state.jobs.find((j) => j.id === jobId);
  if (job) await execute(job);
}

async function execute(job: ScheduledJob) {
  g.__jobBusy ??= new Set();
  if (g.__jobBusy.has(job.id)) return;
  g.__jobBusy.add(job.id);
  // Several server instances may be alive (Vercel): only the one that claims the step runs it.
  if (!(await claimJob(job.id))) {
    g.__jobBusy.delete(job.id);
    return;
  }
  store.removeJob(job.id);
  try {
    await g.__jobRunner?.(job);
  } catch (err) {
    console.error("[jobs] job failed", job.kind, err);
    store.log(job.leadId, "warning", `Automation step failed: ${job.title}`, { detail: err instanceof Error ? err.message : String(err), workflow: job.workflow });
  } finally {
    g.__jobBusy.delete(job.id);
  }
}

/** Reload shared state first, so a step another instance already ran (or cancelled) is skipped. */
async function runDue(jobId: string) {
  if (g.__jobBusy?.has(jobId)) return;
  await syncShared();
  const job = store.state.jobs.find((j) => j.id === jobId);
  if (job && job.dueAt <= Date.now()) await execute(job);
}

function ensureTicker() {
  if (g.__jobTicker) return;
  g.__jobTicker = setInterval(() => {
    const now = Date.now();
    const manual = store.state.settings.timeWarp === "manual";
    for (const job of [...store.state.jobs]) {
      // Persona replies (the simulated lead typing) always run; workflow waits obey time-warp mode.
      if (job.dueAt <= now && (!manual || job.kind === "persona_reply")) void track(runDue(job.id));
    }
  }, 400);
  g.__jobTicker.unref?.();
}
