import { authenticated, json } from "@/lib/api";
import { email as parseEmail, line } from "@/lib/sanitize";
import { findUserById, updateProfile } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Your own profile. Name and contact address only — the position is not in the payload, and passing one
// changes nothing, because this handler never reads it.

export const GET = authenticated({ name: "profile.get" }, async ({ session }) => {
  const user = await findUserById(session.userId);
  return json({
    profile: {
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      email: session.email,
      contactEmail: user?.contactEmail || session.email,
      role: session.role,
      tier: session.tier,
      viewer: session.viewer,
      district: session.district,
      school: session.school,
    },
  });
});

export const PUT = authenticated({ name: "profile.update", mutation: true }, async ({ session, body }) => {
  const payload = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const user = await updateProfile(session, {
    firstName: line(payload.firstName, "First name", 60),
    lastName: line(payload.lastName, "Last name", 60),
    contactEmail: payload.contactEmail ? parseEmail(payload.contactEmail, "Contact email") : session.email,
  });
  // Carry the new name onto the session cookie, so the header, the approval signature and the audit trail
  // all show it from the very next request rather than after the next sign-in.
  session.name = user.name;
  // Tier and viewer profile travel with the role, or the panel would fall back to "Approver" and lose the
  // band the person actually signs at.
  return json({
    profile: {
      firstName: user.firstName, lastName: user.lastName, email: user.email,
      contactEmail: user.contactEmail, role: user.role, tier: user.tier, viewer: user.viewer,
    },
  });
});
