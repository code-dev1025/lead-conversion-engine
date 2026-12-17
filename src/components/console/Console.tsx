"use client";

import clsx from "clsx";
import { useCallback, useMemo, useState } from "react";
import {
  Activity,
  ExternalLink,
  FlaskConical,
  Ghost,
  HandHeart,
  Kanban,
  Loader2,
  Lock,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  Stethoscope,
  Trash2,
  UserX,
  Users,
  Workflow,
  Wallet,
} from "lucide-react";
import type { ScenarioId } from "@/lib/types";
import { KpiStrip } from "./KpiStrip";
import { LeadList } from "./LeadList";
import { LeadDetail } from "./LeadDetail";
import { PhonePanel } from "./PhonePanel";
import { PipelineBoard } from "./PipelineBoard";
import { AutomationMap } from "./AutomationMap";
import { Panel } from "./ui";
import { post, saveConsoleKey, useDemoState, useTick } from "./useDemoState";

type Tab = "flow" | "pipeline" | "automations";

const SCENARIOS: { id: ScenarioId; label: string; desc: string; icon: React.ComponentType<{ className?: string }>; color: string }[] = [
  { id: "ideal", label: "Ideal client", desc: "Qualifies, books, shows, buys", icon: Star, color: "#34d399" },
  { id: "price_shopper", label: "Price shopper", desc: "Cost objection → payment plans", icon: Wallet, color: "#38bdf8" },
  { id: "no_show", label: "No-show", desc: "Misses visit → auto-rebooked", icon: UserX, color: "#fb7185" },
  { id: "ghost", label: "Ghost", desc: "Never replies → 7-day sequence", icon: Ghost, color: "#94a3b8" },
  { id: "not_eligible", label: "Not eligible", desc: "Safety screen → nurture", icon: ShieldAlert, color: "#f472b6" },
  { id: "medical_review", label: "Nurse review", desc: "Medication → human handoff", icon: Stethoscope, color: "#fbbf24" },
];

export function Console() {
  const { state, connected, locked, serverNow } = useDemoState();
  useTick(250);
  const [tab, setTab] = useState<Tab>("flow");
  // Deep link: /console?lead=<id> (the landing page links here after a submission).
  const [selectedId, setSelectedId] = useState<string | undefined>(() =>
    typeof window === "undefined" ? undefined : (new URLSearchParams(window.location.search).get("lead") ?? undefined),
  );
  const [follow, setFollow] = useState(() => selectedId === undefined);
  const [busy, setBusy] = useState<string | null>(null);

  // Follow mode shows the newest lead as soon as it arrives.
  const newestId = useMemo(() => state?.leads.filter((l) => !l.dormant).sort((a, b) => b.createdAt - a.createdAt)[0]?.id, [state?.leads]);
  const effectiveId = follow ? (newestId ?? selectedId) : selectedId;
  const selected = state?.leads.find((l) => l.id === effectiveId) ?? (state ? state.leads.find((l) => !l.dormant) : undefined);

  const run = useCallback(async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, []);

  if (!state && locked) return <ConsoleSignIn wrong={locked === "wrong"} />;

  if (!state) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-2 bg-ink text-dim">
        <span className="flex items-center">
          <Loader2 className="mr-2 size-5 animate-spin" /> Connecting to the lead engine…
        </span>
      </div>
    );
  }

  // Read the clock only once data has arrived on the client (never during prerender).
  const now = serverNow();
  const dormantLeft = state.leads.filter((l) => l.dormant && !l.tags.includes("reactivation-sent") && !l.optedOut).length;
  const live = state.meta.mode === "live";
  const aiFallback = state.meta.aiEngine.includes("unavailable");
  const aiPaused = state.meta.aiEngine.includes("quota pause");
  const aiValue = `${state.meta.aiChoice.provider}|${state.meta.aiChoice.model}`;
  const aiGroups = [...new Set(state.meta.aiOptions.map((o) => o.group))];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-ink text-soft">
      {/* Top bar */}
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-panel/70 px-5 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-gold to-[#8c6f76]">
            <Activity className="size-4.5 text-ink" />
          </span>
          <div className="leading-tight">
            <div className="text-[14px] font-semibold text-white">Lead Conversion Control Room</div>
            <div className="text-[11px] text-dim">{state.meta.business} · GoHighLevel + AI</div>
          </div>
        </div>

        <div className="ml-2 flex flex-wrap items-center gap-1.5">
          <span
            className={clsx(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide",
              live ? "bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30" : "bg-sky-400/10 text-sky-300 ring-1 ring-sky-400/25",
            )}
            title={live ? `Connected to GHL location ${state.meta.ghlLocationId}` : "Every GHL workflow is emulated in-process. Set GHL_* env vars for live mode."}
          >
            <span className={clsx("size-1.5 rounded-full", live ? "bg-emerald-300" : "bg-sky-300", connected && "animate-pulse")} />
            {live ? "LIVE · GoHighLevel" : "SIMULATION"}
          </span>
          <span
            className={clsx("flex items-center gap-1.5 rounded-full py-1 pl-2.5 pr-1.5 text-[11px] font-medium ring-1", aiFallback || aiPaused ? "bg-amber-300/10 text-amber-200 ring-amber-300/30" : "bg-violet-400/10 text-violet-300 ring-violet-400/25")}
            title={state.meta.aiEngine}
          >
            <Sparkles className="size-3 shrink-0" />
            <select
              aria-label="AI model"
              value={aiValue}
              onChange={(e) => {
                const [provider, ...rest] = e.target.value.split("|");
                void run("ai", () => post("/api/demo", { action: "set_ai", provider, model: rest.join("|") }));
              }}
              className="cursor-pointer bg-transparent font-medium outline-none [&>optgroup]:bg-panel [&>optgroup]:text-soft"
            >
              {aiGroups.map((g) => (
                <optgroup key={g} label={g}>
                  {state.meta.aiOptions
                    .filter((o) => o.group === g)
                    .map((o) => (
                      <option key={`${o.provider}|${o.model}`} value={`${o.provider}|${o.model}`} disabled={!o.available}>
                        {o.label}
                        {o.available ? "" : " (add key)"}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            {(aiFallback || aiPaused) && <span className="whitespace-nowrap">· {aiFallback ? "unavailable, rules answering" : state.meta.aiEngine.slice(state.meta.aiEngine.indexOf("quota pause"), -1)}</span>}
            {aiFallback && (
              <button onClick={() => run("retry", () => post("/api/demo", { action: "retry_ai" }))} className="ml-1 underline">
                retry
              </button>
            )}
          </span>
          {!connected && <span className="rounded-full bg-amber-300/10 px-2 py-1 text-[11px] text-amber-200">reconnecting…</span>}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-line-2 p-0.5 text-[11.5px]" title="How waits between workflow steps are handled in simulation">
            <span className="px-2 text-dim">Time-warp</span>
            {(["auto", "manual"] as const).map((m) => (
              <button
                key={m}
                onClick={() => run("tw", () => post("/api/demo", { action: "timewarp", mode: m }))}
                className={clsx("rounded-md px-2 py-1 capitalize", state.settings.timeWarp === m ? "bg-panel-2 text-white" : "text-dim hover:text-soft")}
              >
                {m}
              </button>
            ))}
          </div>
          <a href="/" target="_blank" className="flex items-center gap-1.5 rounded-lg border border-line-2 px-2.5 py-1.5 text-[12px] text-soft hover:bg-panel-2">
            Lead form <ExternalLink className="size-3.5" />
          </a>
          <button
            onClick={() => confirm("Reset the demo? This clears all leads and history.") && run("reset", () => post("/api/demo", { action: "reset" }))}
            className="flex items-center gap-1.5 rounded-lg border border-line-2 px-2.5 py-1.5 text-[12px] text-dim hover:border-rose-400/40 hover:text-rose-300"
          >
            <Trash2 className="size-3.5" /> Reset
          </button>
        </div>
      </header>

      <div className="shrink-0 px-5 pt-3">
        <KpiStrip state={state} />
      </div>

      {/* Tabs */}
      <div className="flex shrink-0 items-center gap-1 px-5 pt-3">
        {(
          [
            ["flow", PlayCircle, "Live flow"],
            ["pipeline", Kanban, "Pipeline"],
            ["automations", Workflow, "Automations"],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={clsx(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition",
              tab === id ? "bg-panel text-white ring-1 ring-line-2" : "text-dim hover:text-soft",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[11.5px] text-dim">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="accent-[#d9b779]" />
          Follow newest lead
        </label>
      </div>

      <main className="flex min-h-0 flex-1 gap-3 px-5 pt-3 pb-4">
        {tab === "flow" && (
          <>
            <aside className="flex w-[290px] shrink-0 flex-col gap-3">
              <Panel title="Launch a test lead" icon={FlaskConical} bodyClass="p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  {SCENARIOS.map((s) => (
                    <button
                      key={s.id}
                      disabled={busy === s.id}
                      onClick={() =>
                        run(s.id, async () => {
                          setFollow(true);
                          await post("/api/demo", { action: "scenario", scenario: s.id });
                        })
                      }
                      className="group rounded-xl border border-line bg-panel-2/60 p-2 text-left transition hover:border-line-2 hover:bg-panel-2 disabled:opacity-60"
                      title={s.desc}
                    >
                      <div className="flex items-center gap-1.5 text-[12px] font-medium text-white">
                        <span style={{ color: s.color }}>
                          <s.icon className="size-3.5" />
                        </span>
                        {s.label}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-dim">{s.desc}</div>
                    </button>
                  ))}
                </div>
                <button
                  disabled={dormantLeft === 0 || busy === "react"}
                  onClick={() => run("react", () => post("/api/demo", { action: "reactivation" }))}
                  className="mt-1.5 flex w-full items-center justify-between rounded-xl border border-gold/30 bg-gold/[0.06] px-3 py-2 text-left transition hover:bg-gold/10 disabled:opacity-40"
                >
                  <span className="flex items-center gap-2 text-[12px] font-medium text-gold">
                    <RotateCcw className="size-3.5" /> Reactivation campaign
                  </span>
                  <span className="flex items-center gap-1 text-[10.5px] text-dim">
                    <Users className="size-3" /> {dormantLeft} cold leads
                  </span>
                </button>
                {live && (
                  <p className="mt-2 flex gap-1.5 px-1 text-[10.5px] leading-snug text-dim">
                    <HandHeart className="size-3.5 shrink-0" /> Scenarios run as simulations alongside live GHL leads. Use the lead form with your own number for a real run.
                  </p>
                )}
              </Panel>
              <Panel title="Leads" icon={Users} className="min-h-0 flex-1" bodyClass="flex flex-col">
                <LeadList
                  state={state}
                  selectedId={selected?.id}
                  now={now}
                  onSelect={(id) => {
                    setSelectedId(id);
                    setFollow(false);
                  }}
                />
              </Panel>
            </aside>

            {selected ? (
              <>
                <div className="flex min-w-0 flex-1 flex-col">
                  <LeadDetail state={state} lead={selected} now={now} />
                </div>
                <aside className="flex w-[380px] shrink-0 flex-col">
                  <PhonePanel state={state} lead={selected} />
                </aside>
              </>
            ) : (
              <EmptyState />
            )}
          </>
        )}
        {tab === "pipeline" && (
          <PipelineBoard
            state={state}
            onOpen={(id) => {
              setSelectedId(id);
              setFollow(false);
              setTab("flow");
            }}
          />
        )}
        {tab === "automations" && <AutomationMap state={state} now={now} />}
      </main>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-line-2 text-center">
      <Sparkles className="size-8 text-gold" />
      <h2 className="mt-3 text-lg font-semibold text-white">Waiting for the first lead</h2>
      <p className="mt-1 max-w-sm text-[13px] text-dim">
        Submit the <a href="/" target="_blank" className="text-gold underline">lead form</a> or launch a test scenario. The instant reply, AI qualification and every workflow step will appear here in real time.
      </p>
    </div>
  );
}

/** Shown when the console is protected (CONSOLE_KEY) and no valid password was given. */
function ConsoleSignIn({ wrong }: { wrong: boolean }) {
  const [value, setValue] = useState("");
  return (
    <div className="flex h-screen items-center justify-center bg-ink px-4 text-soft">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-panel p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) saveConsoleKey(value.trim());
        }}
      >
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-gold to-[#8c6f76]">
            <Lock className="size-4 text-ink" />
          </span>
          <h1 className="text-[15px] font-semibold">Control Room password</h1>
        </div>
        <p className="text-[13px] text-dim">
          {wrong ? "That password didn't work. Please try again." : "This console is protected. Enter the password to continue."}
        </p>
        <input
          type="password"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Password"
          placeholder="Password"
          className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-[14px] outline-none focus:border-gold"
        />
        <button type="submit" className="w-full rounded-lg bg-gold px-3 py-2 text-[14px] font-semibold text-ink hover:opacity-90">
          Open the Control Room
        </button>
      </form>
    </div>
  );
}
