import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { hashPassword } from "./password";
import { listUsers, seedMasterData, storeDirectory, upsertUser, type Role, type StoredUser, type Tier, type ViewerProfile } from "./store";

// First-run demo accounts.
//
// Outside production every seeded account shares one password, so a demonstration can move between roles
// without anyone reading a sixteen-character string off a screen. Inside production that shared password
// does not exist: each account gets a random one, written to .secure-data/seed-credentials.txt (git-ignored,
// mode 600) and never committed. See sharedDemoPassword below for how that line is drawn.
//
// These accounts exist for the demo path only. Under SSO the proxy asserts the identity and the password
// field is never consulted.

type SeedUser = { email: string; firstName: string; lastName: string; role: Role; tier?: Tier; viewer?: ViewerProfile; district: string; school: string };

// Position-prefixed addresses so it is obvious which ladder rung an account represents. The domain stays
// woodcraftrangers.org: PRF_ALLOWED_EMAIL_DOMAINS is configured for it, and an account on another domain
// would be refused the moment this deployment sits behind SSO.
const SEED_USERS: SeedUser[] = [
  { email: "requester@woodcraftrangers.org", firstName: "Robin", lastName: "Diaz", role: "REQUESTER", district: "District 4", school: "Central High School" },
  { email: "giselle.ajanel@woodcraftrangers.org", firstName: "Giselle", lastName: "Ajanel", role: "REQUESTER", district: "District 4", school: "Central High School" },
  { email: "maya.thompson@woodcraftrangers.org", firstName: "Maya", lastName: "Thompson", role: "REQUESTER", district: "District 1", school: "Lincoln Middle School" },
  { email: "manager@woodcraftrangers.org", firstName: "Marcus", lastName: "Lee", role: "APPROVER", tier: "MANAGER", district: "Woodcraft", school: "Operations" },
  { email: "director@woodcraftrangers.org", firstName: "Ana", lastName: "Rivera", role: "APPROVER", tier: "DIRECTOR", district: "Woodcraft", school: "Programs" },
  { email: "seniordirector@woodcraftrangers.org", firstName: "Priya", lastName: "Nair", role: "APPROVER", tier: "SENIOR_DIRECTOR", district: "Woodcraft", school: "Programs" },
  { email: "chief@woodcraftrangers.org", firstName: "Daniel", lastName: "Okafor", role: "APPROVER", tier: "CHIEF", district: "Woodcraft", school: "Executive" },
  { email: "cfo@woodcraftrangers.org", firstName: "Sofia", lastName: "Alvarez", role: "APPROVER", tier: "CFO", district: "Woodcraft", school: "Executive" },
  { email: "ceo@woodcraftrangers.org", firstName: "Robert", lastName: "Chen", role: "APPROVER", tier: "CEO", district: "Woodcraft", school: "Executive" },
  { email: "finance@woodcraftrangers.org", firstName: "Tomas", lastName: "Reyes", role: "FINANCE_REVIEWER", district: "Woodcraft", school: "Finance" },
  { email: "financeadmin@woodcraftrangers.org", firstName: "Elena", lastName: "Petrov", role: "FINANCE_ADMIN", district: "Woodcraft", school: "Finance" },
  // The five viewer profiles, each on its own address so role-based testing is obvious at a glance.
  { email: "auditor@woodcraftrangers.org", firstName: "Nadia", lastName: "Reid", role: "VIEW_ONLY", viewer: "AUDITOR", district: "Woodcraft", school: "External Audit" },
  { email: "bookkeeper@woodcraftrangers.org", firstName: "Ben", lastName: "Ortiz", role: "VIEW_ONLY", viewer: "BOOKKEEPER", district: "Woodcraft", school: "Finance" },
  { email: "member@woodcraftrangers.org", firstName: "Sam", lastName: "Whitfield", role: "VIEW_ONLY", viewer: "MEMBER", district: "District 4", school: "Central High School" },
  { email: "travelmanager@woodcraftrangers.org", firstName: "Iris", lastName: "Kaur", role: "VIEW_ONLY", viewer: "TRAVEL_MANAGER", district: "Woodcraft", school: "Operations" },
  { email: "assistant@woodcraftrangers.org", firstName: "Leo", lastName: "Barnes", role: "VIEW_ONLY", viewer: "ASSISTANT", district: "Woodcraft", school: "Executive" },
];

/**
 * The one password every seeded account shares — outside production only.
 *
 * A demo is a sequence of role switches: requester submits, manager approves, finance releases. Sixteen
 * random characters per account turns each of those switches into a transcription exercise in front of an
 * audience, so in development and demo builds every account answers to the same short string.
 *
 * That is a deliberate weakening, and it is fenced accordingly. Returning null is what production means
 * here, and null sends the caller back to the random generator below — there is no code path in which a
 * production store is seeded with a password anybody could guess. The escape hatch
 * (PRF_ALLOW_SHARED_DEMO_PASSWORD) exists for a demo deliberately built with NODE_ENV=production, and it
 * has to be set on purpose; nothing turns it on by default.
 */
export const DEFAULT_DEMO_PASSWORD = "demo123";

export function sharedDemoPassword(): string | null {
  const productionBuild = process.env.NODE_ENV === "production";
  const deliberateDemo = process.env.PRF_ALLOW_SHARED_DEMO_PASSWORD === "true";
  if (productionBuild && !deliberateDemo) return null;
  // An SSO deployment does not consult passwords at all, so a shared one there is pure downside.
  if (process.env.PRF_PROXY_SHARED_SECRET) return null;
  return (process.env.PRF_DEMO_PASSWORD || "").trim() || DEFAULT_DEMO_PASSWORD;
}

/**
 * A demo password someone can read off a screen and type without a mistake.
 *
 * The alphabet leaves out every character that looks like another one in a typical font: no 0/O/o, no
 * 1/l/I. A generated password containing "1oawzlleyp" is technically fine and practically a trap — it cost
 * a real sign-in, because "l" and "1" are the same shape to a reader.
 *
 * 16 characters from a 52-character alphabet is about 91 bits, which is far past what a demo account with
 * no real data behind it needs.
 */
const UNAMBIGUOUS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

const password = () => {
  const bytes = randomBytes(16);
  return Array.from(bytes, byte => UNAMBIGUOUS[byte % UNAMBIGUOUS.length]).join("");
};

let seeding: Promise<void> | null = null;

/** Idempotent, and cheap after the first call: an existing user list short-circuits before any hashing. */
export async function ensureSeeded(): Promise<void> {
  if (seeding) return seeding;
  seeding = (async () => {
    // Master data first: the option lists exist independently of whether the demo accounts do.
    await seedMasterData();
    if ((await listUsers()).length) return;

    const created: { user: StoredUser; secret: string }[] = [];
    for (const seed of SEED_USERS) {
      const secret = sharedDemoPassword() ?? password();
      const user: StoredUser = {
        id: `user-${randomBytes(8).toString("hex")}`,
        email: seed.email,
        firstName: seed.firstName,
        lastName: seed.lastName,
        name: `${seed.firstName} ${seed.lastName}`,
        contactEmail: seed.email,
        role: seed.role,
        tier: seed.tier,
        viewer: seed.viewer,
        district: seed.district,
        school: seed.school,
        passwordHash: await hashPassword(secret),
      };
      await upsertUser(user);
      created.push({ user, secret });
    }

    const shared = sharedDemoPassword();
    const lines = [
      "Purchase Request Hub — demo sign-in credentials",
      `Generated ${new Date().toISOString()} on first run. Delete this file to rotate: the accounts are`,
      "recreated with new passwords when the store is empty.",
      "",
      ...(shared
        ? [`Every account below uses the same password: ${shared}`,
           "That shared password is a development and demo convenience. A production build issues a random",
           "password per account instead — see sharedDemoPassword in lib/seed.ts.",
           ""]
        : ["Each account has its own randomly generated password.", ""]),
      ...created.map(entry => `${(entry.user.tier || entry.user.viewer ? `${entry.user.role}/${entry.user.tier || entry.user.viewer}` : entry.user.role).padEnd(26)} ${entry.user.email.padEnd(42)} ${entry.secret}`),
      "",
    ];
    // Alongside the store rather than at a fixed path, so pointing PRF_STORE_PATH elsewhere (a test
    // run, a second instance) cannot overwrite the credentials of the deployment next door.
    const target = path.join(storeDirectory(), "seed-credentials.txt");
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, lines.join(String.fromCharCode(10)), { mode: 0o600 });
    console.log([String.fromCharCode(10), ...lines].join(String.fromCharCode(10)));
  })();
  return seeding;
}

/** Test seam: lets a suite re-seed against a fresh store path. */
export function resetSeedState(): void {
  seeding = null;
}
