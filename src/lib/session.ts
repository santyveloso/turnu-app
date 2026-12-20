import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/db";
import { canEnterDemo, DEMO_USER_ID } from "./demo";
import { logEvent } from "./events";

// Session = random token in an httpOnly cookie; only its SHA-256 hash is stored, so a DB leak can't log anyone in.
export const COOKIE = "turnu_session";
// Pre-v4 cookie held the raw user id. Still read in local dev so existing test accounts keep working.
export const LEGACY_COOKIE = "turnu_uid";

const SESSION_DAYS = 90;
const UUID = /^[0-9a-f-]{36}$/;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export async function startSession(userId: string) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(schema.authSessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  await logEvent(userId, "login");
  const jar = await cookies();
  jar.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", expires: expiresAt, path: "/" });
  jar.delete(LEGACY_COOKIE);
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(schema.authSessions).where(eq(schema.authSessions.tokenHash, hashToken(token)));
  jar.delete(COOKIE);
  jar.delete(LEGACY_COOKIE);
}

export const currentUser = cache(async () => {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    const [row] = await db
      .select({ user: schema.users })
      .from(schema.authSessions)
      .innerJoin(schema.users, eq(schema.users.id, schema.authSessions.userId))
      .where(and(eq(schema.authSessions.tokenHash, hashToken(token)), gt(schema.authSessions.expiresAt, new Date())));
    if (row) return row.user.id === DEMO_USER_ID && !(await canEnterDemo()) ? null : row.user;
  }
  const legacy = jar.get(LEGACY_COOKIE)?.value;
  if (legacy && legacy !== DEMO_USER_ID && UUID.test(legacy) && process.env.NODE_ENV !== "production") {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, legacy));
    return user ?? null;
  }
  return null;
});

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/entrar");
  return user;
}

export type User = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

const ADMINS = (process.env.TURNU_ADMINS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
/** Admin = a TURNU_ADMINS address the account has proven it owns (opened a login link sent to it). */
export const isAdmin = (u: { email: string | null; emailVerifiedAt?: Date | null }) =>
  !!u.email && !!u.emailVerifiedAt && ADMINS.includes(u.email.toLowerCase());

/** Logs every device out of this account (used when its email is verified for the first time). */
export async function revokeSessions(userId: string) {
  await db.delete(schema.authSessions).where(eq(schema.authSessions.userId, userId));
}

/** Records a study action (drives the streak). */
export async function logActivity(userId: string, kind: string, xp = 0) {
  await db.insert(schema.activity).values({ userId, kind, xp });
  return xp;
}
