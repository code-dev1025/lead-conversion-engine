/**
 * Creates the custom fields and tags this system needs in a GoHighLevel sub-account.
 * Safe to run repeatedly: existing items are left alone.
 *   npm run ghl:setup
 */
import { ghl } from "../src/lib/ghl/client";
import { FIELDS, ALL_TAGS } from "../src/lib/ghl/fields";

async function main() {
  if (!process.env.GHL_PRIVATE_TOKEN || !process.env.GHL_LOCATION_ID) {
    console.error("Set GHL_PRIVATE_TOKEN and GHL_LOCATION_ID in .env.local first.");
    process.exit(1);
  }

  console.log("Custom fields");
  const existing = new Set((await ghl.listCustomFields()).map((f) => f.name.trim().toLowerCase()));
  for (const f of Object.values(FIELDS)) {
    if (existing.has(f.name.toLowerCase())) {
      console.log(`  = ${f.name} (exists)`);
      continue;
    }
    try {
      const r = await ghl.createCustomField(f.name, f.dataType);
      console.log(`  + ${f.name} → ${r.customField?.fieldKey ?? r.customField?.id}`);
    } catch (err) {
      console.log(`  ! ${f.name}: ${err instanceof Error ? err.message : err}`);
    }
  }

  console.log("\nTags");
  const tags = new Set((await ghl.listTags()).map((t) => t.name.toLowerCase()));
  for (const t of ALL_TAGS) {
    if (tags.has(t)) {
      console.log(`  = ${t} (exists)`);
      continue;
    }
    try {
      await ghl.createTag(t);
      console.log(`  + ${t}`);
    } catch (err) {
      console.log(`  ! ${t}: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.log("\nDone. Next: build the pipeline, calendar and workflows (docs/01-ghl-setup.md, docs/02-workflows.md), then run npm run ghl:check.");
}

main();
