import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { db, schema } from "@/db";
import { TERMS_VERSION } from "@/lib/legal";
import { hashToken, startSession } from "@/lib/session";
import { TEST_PHASE } from "@/lib/testphase";

/**
 * Admin-only entry for the test phase, so the deployed app can be checked before email works.
 * The one-time, 10-minute token comes from `npm run admin:link` (run locally); its auth_tokens row is stored
 * as "admin:<email>", so the normal magic-link route never accepts it. Gone when TURNU_TEST_PHASE is off.
 */
const ADMINS = (process.env.TURNU_ADMINS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

export async function GET(req: NextRequest) {
  if (!TEST_PHASE) notFound();
  const token = req.nextUrl.searchParams.get("t") ?? "";
  if (!token) notFound();
  const [row] = await db
    .update(schema.authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.authTokens.tokenHash, hashToken(token)), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date())))
    .returning();
  const email = row?.email.startsWith("admin:") ? row.email.slice(6) : null;
  if (!email || !ADMINS.includes(email)) notFound();

  let [user] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
  if (!user)
    [user] = await db
      .insert(schema.users)
      .values({ name: "Admin", email, emailVerifiedAt: new Date(), termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION })
      .returning({ id: schema.users.id });
  else await db.update(schema.users).set({ emailVerifiedAt: sql`coalesce(${schema.users.emailVerifiedAt}, now())` }).where(eq(schema.users.id, user.id));
  await startSession(user.id);
  redirect("/admin");
}
