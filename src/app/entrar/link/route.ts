import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { db, schema } from "@/db";
import { hashToken, revokeSessions, startSession } from "@/lib/session";

/** Magic-link landing: one-time, 30-minute token → session cookie.
 * Redirects are relative so the student stays on the host they opened (127.0.0.1 vs localhost) and keeps the cookie. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  const back = (msg: string) => redirect(`/entrar/conta?erro=${encodeURIComponent(msg)}`);
  if (!token) back("Link inválido.");

  // Mark used atomically so the same link can't be opened twice.
  const [row] = await db
    .update(schema.authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.authTokens.tokenHash, hashToken(token)), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date())))
    .returning();
  if (!row) back("Este link já foi usado ou expirou. Pede outro.");

  const [user] = await db
    .select({ id: schema.users.id, verified: schema.users.emailVerifiedAt })
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${row.email}`);
  if (!user) redirect(`/entrar?email=${encodeURIComponent(row.email)}`);
  if (!user.verified) {
    // First proof that someone owns this address. Whoever typed it in before (maybe not them) loses their sessions.
    await revokeSessions(user.id);
    await db.update(schema.users).set({ emailVerifiedAt: new Date() }).where(eq(schema.users.id, user.id));
  }
  await startSession(user.id);
  redirect("/");
}
