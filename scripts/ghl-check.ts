/**
 * Verifies a GoHighLevel sub-account is ready for the demo.
 *   npm run ghl:check
 * Reads GHL_* variables from .env.local.
 */
import { ghl, GhlError } from "../src/lib/ghl/client";
import { FIELDS, ALL_TAGS } from "../src/lib/ghl/fields";
import { STAGES } from "../src/lib/types";

const ok = (s: string) => console.log(`  \x1b[32m✓\x1b[0m ${s}`);
const bad = (s: string) => console.log(`  \x1b[31m✗\x1b[0m ${s}`);
const info = (s: string) => console.log(`    ${s}`);

async function step(title: string, fn: () => Promise<void>) {
  console.log(`\n${title}`);
  try {
    await fn();
  } catch (err) {
    bad(err instanceof GhlError ? `${err.message}${err.status === 401 ? "  (check the token and its scopes)" : ""}` : String(err));
  }
}

async function main() {
  console.log("GoHighLevel readiness check");
  const env = (k: string) => (process.env[k] ? ok(`${k} is set`) : bad(`${k} is missing`));
  console.log("\nEnvironment");
  ["GHL_PRIVATE_TOKEN", "GHL_LOCATION_ID", "GHL_CALENDAR_ID", "GHL_WEBHOOK_SECRET"].forEach(env);
  if (!process.env.GHL_PRIVATE_TOKEN || !process.env.GHL_LOCATION_ID) {
    console.log("\nSet GHL_PRIVATE_TOKEN and GHL_LOCATION_ID in .env.local first (see docs/01-ghl-setup.md).");
    process.exit(1);
  }

  await step("Custom fields", async () => {
    const existing = new Set((await ghl.listCustomFields()).map((f) => f.name.trim().toLowerCase()));
    const missing = Object.values(FIELDS).filter((f) => !existing.has(f.name.toLowerCase()));
    Object.values(FIELDS).forEach((f) => (existing.has(f.name.toLowerCase()) ? ok(f.name) : bad(`${f.name} (${f.dataType}) missing`)));
    if (missing.length) info(`→ run "npm run ghl:setup" to create ${missing.length} missing field(s)`);
  });

  await step("Tags", async () => {
    const existing = new Set((await ghl.listTags()).map((t) => t.name.toLowerCase()));
    const missing = ALL_TAGS.filter((t) => !existing.has(t));
    if (!missing.length) ok(`all ${ALL_TAGS.length} tags exist`);
    else {
      missing.forEach((t) => bad(`tag "${t}" missing`));
      info('→ run "npm run ghl:setup" (tags are also created automatically on first use)');
    }
  });

  await step("Pipeline", async () => {
    const pipelines = await ghl.listPipelines();
    const p = pipelines.find((x) => x.name.toLowerCase().includes("patient acquisition")) ?? pipelines.find((x) => x.id === process.env.GHL_PIPELINE_ID);
    if (!p) {
      bad('pipeline "Patient Acquisition" not found');
      info(`existing: ${pipelines.map((x) => x.name).join(", ") || "none"}`);
      return;
    }
    ok(`"${p.name}"  id: ${p.id}`);
    const names = new Set(p.stages.map((s) => s.name.toLowerCase()));
    for (const s of STAGES) (names.has(s.ghlName.toLowerCase()) ? ok : bad)(`stage "${s.ghlName}"`);
  });

  await step("Calendar", async () => {
    if (!process.env.GHL_CALENDAR_ID) return bad("GHL_CALENDAR_ID not set (needed for AI booking)");
    const slots = await ghl.freeSlots(Date.now() + 3_600_000, Date.now() + 14 * 86_400_000);
    if (slots.length) {
      ok(`${slots.length} bookable slots found, first: ${slots[0].label}`);
    } else bad("calendar returned no free slots in the next 14 days (check availability & timezone)");
  });

  console.log("\nWebhook URL for every GHL workflow webhook action:");
  info(`${process.env.PUBLIC_URL ?? "https://<your-public-url>"}/api/ghl/webhook?event=<event>&wf=<WF#>&secret=${process.env.GHL_WEBHOOK_SECRET ? "<GHL_WEBHOOK_SECRET>" : "(set GHL_WEBHOOK_SECRET)"}`);
  info("Custom Data on each webhook action: contact_id = {{contact.id}}");
  console.log("");
}

main();
