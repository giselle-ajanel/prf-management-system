import { authenticated, json } from "@/lib/api";
import { codesForAllSites, codesForSite } from "@/lib/accounting";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The FY27 site and funding coding that fills the Site dropdown on the PRF.
//
// This route used to authenticate through requireIdentity() — the reverse-proxy SSO path — while every
// other route in the application authenticates against the signed session cookie. In development that
// difference was invisible, because requireIdentity() falls back to a fixed identity when no proxy header
// is present. Anywhere else it threw UNAUTHORIZED, this route answered 401, and the Site dropdown rendered
// with nothing in it for a signed-in user whose session every other route accepted. It now uses the same
// session the rest of the app uses, so "signed in" means the same thing here as everywhere else.
//
// The budget is unchanged: the workbook is parsed once and cached, so the limiter exists to stop a runaway
// client loop from pinning the process, not to price the read.

export const GET = authenticated({ name: "accounting.codes" }, async ({ request, session }) => {
  // Site coding is master data, not a permission boundary: unless the caller asks for one specific site,
  // return every active site so the PRF dropdown is never scoped to the requester's own department.
  const requestedSite = (request.nextUrl.searchParams.get("site") || "").slice(0, 200);
  const allSites = request.nextUrl.searchParams.get("scope") === "all" || !requestedSite;
  if (
    !allSites &&
    process.env.NODE_ENV !== "development" &&
    requestedSite.toLowerCase() !== (session.school || "").toLowerCase()
  ) {
    return json({ error: "Site access denied" }, { status: 403 });
  }

  const options = allSites ? await codesForAllSites() : await codesForSite(requestedSite);
  return json(
    { site: requestedSite || session.school, scope: allSites ? "all" : "site", options },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
