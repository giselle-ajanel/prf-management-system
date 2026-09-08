import { authenticated, json } from "@/lib/api";
import { activeChoices } from "@/lib/master-data";
import { id as parseId, line, oneOf } from "@/lib/sanitize";
import {
  MASTER_CATEGORIES,
  addMasterOption,
  deactivateMasterOption,
  listMasterData,
  reactivateMasterOption,
  seedMasterData,
} from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Master data: the options a requester may choose from.
//
// GET is open to any signed-in account, because the dropdowns need it. Everything that changes the lists
// is Finance Administrator only, refused at the route and again in the store.

export const GET = authenticated({ name: "master.read" }, async ({ request }) => {
  await seedMasterData();
  // ?manage=1 returns the full picture including inactive entries — what the settings panel edits.
  if (request.nextUrl.searchParams.get("manage") === "1") {
    return json({ master: await listMasterData(), choices: await activeChoices() });
  }
  return json({ choices: await activeChoices() });
});

export const POST = authenticated(
  { name: "master.add", mutation: true, authority: "admin" },
  async ({ session, body }) => {
    const payload = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const category = oneOf(payload.category, "Category", MASTER_CATEGORIES);
    const option = await addMasterOption(session, category, {
      label: line(payload.label, "Name", 160),
      code: line(payload.code, "Code", 40, false),
    });
    return json({ option }, { status: 201 });
  },
);

export const PUT = authenticated(
  { name: "master.deactivate", mutation: true, authority: "admin" },
  async ({ session, body }) => {
    const payload = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const category = oneOf(payload.category, "Category", MASTER_CATEGORIES);
    // Deactivating never deletes: historical PRFs keep rendering the value they were charged to.
    if (payload.active === true) {
      await reactivateMasterOption(session, category, line(payload.key, "Option", 200));
    } else if (payload.id) {
      await deactivateMasterOption(session, category, { id: parseId(payload.id, "Option id") });
    } else {
      await deactivateMasterOption(session, category, { key: line(payload.key, "Option", 200) });
    }
    return json({ master: await listMasterData(), choices: await activeChoices() });
  },
);
