import "server-only";
import { createHash } from "node:crypto";
import { eq, lt } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";

// Action log without content. Props hold sizes, counts, scores and ids, never text the student wrote,
// file names or emails. Used by the admin page (activity, funnel) and as context for feedback.

export type EventName =
  | "login"
  | "account.created"
  | "tutor.message_sent"
  | "tutor.refused"
  | "session.started"
  | "session.finished"
  | "quiz.created"
  | "doc.uploaded"
  | "doc.deleted"
  | "doc.off_topic"
  | "doc.kept"
  | "plan.exam_added"
  | "feedback.sent"
  | "ai.error"
  // Test phase only, with consent (src/components/ClickTracker.tsx):
  | "page.view"
  | "page.controls"
  | "click"
  | "click.dead"
  | "click.rage"
  | "field.focus"
  | "field.blur";

type Props = Record<string, string | number | boolean | null | undefined>;

/** Page path without query string (a query can carry what the student typed, e.g. /tutor/…?q=). */
export const cleanPath = (p: string | null | undefined) => {
  if (!p) return null;
  try {
    return new URL(p, "http://x").pathname.slice(0, 200);
  } catch {
    return p.split(/[?#]/)[0].slice(0, 200);
  }
};

async function currentPath() {
  try {
    return cleanPath((await headers()).get("referer"));
  } catch {
    return null; // outside a request (after(), scripts)
  }
}

/** Never throws: logging must not break what the student is doing. */
export async function logEvent(userId: string | null, name: EventName, props: Props = {}, path?: string) {
  try {
    const clean = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as Record<string, string | number | boolean | null>;
    await db.insert(schema.eventLog).values({ userId, name, props: clean, path: path ? cleanPath(path) : await currentPath() });
  } catch (e) {
    console.error("logEvent", name, e);
  }
}

/** Many events at once (the click tracker's batches). Never throws. */
export async function logEvents(userId: string, rows: { name: EventName; props: Props; path: string | null; at?: Date }[]) {
  if (!rows.length) return;
  try {
    await db.insert(schema.eventLog).values(
      rows.map((r) => ({
        userId,
        name: r.name,
        path: cleanPath(r.path),
        props: Object.fromEntries(Object.entries(r.props).filter(([, v]) => v !== undefined)) as Record<string, string | number | boolean | null>,
        ...(r.at ? { createdAt: r.at } : {}),
      })),
    );
  } catch (e) {
    console.error("logEvents", e);
  }
}

const SECRET_PARAMS = /\nparams:[\s\S]*/; // Drizzle appends query parameters (which may hold student text) to its errors
// Not faults: the student left a page while it was still streaming.
const NOISE = /destination stream closed early|aborted|ECONNRESET/i;

/** Records a server error without request content: route, message (no query params) and the call stack. */
export async function logServerError(
  err: unknown,
  request: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
  context: { routePath?: string; routeType?: string },
) {
  try {
    const e = err instanceof Error ? err : new Error(String(err));
    if (NOISE.test(e.message)) return;
    const message = e.message.replace(SECRET_PARAMS, "").slice(0, 500);
    const stack = (e.stack ?? "")
      .split("\n")
      .filter((l) => l.trim().startsWith("at "))
      .slice(0, 15)
      .join("\n");
    const digest = typeof err === "object" && err && "digest" in err ? String((err as { digest: unknown }).digest) : null;
    await db.insert(schema.appErrors).values({
      userId: await userFromCookie(request.headers.cookie),
      method: request.method,
      route: context.routePath ?? cleanPath(request.path),
      kind: context.routeType ?? null,
      message,
      digest,
      stack,
    });
  } catch (e) {
    console.error("logServerError", e);
  }
}

async function userFromCookie(cookie: string | string[] | undefined) {
  const raw = Array.isArray(cookie) ? cookie.join("; ") : cookie;
  const token = raw?.match(/(?:^|;\s*)turnu_session=([^;]+)/)?.[1];
  if (!token) return null;
  const [row] = await db
    .select({ userId: schema.authSessions.userId })
    .from(schema.authSessions)
    .where(eq(schema.authSessions.tokenHash, createHash("sha256").update(decodeURIComponent(token)).digest("hex")));
  return row?.userId ?? null;
}

/** Retention: action log and server errors older than 90 days go away. Cheap; runs at startup and on /admin. */
export async function pruneLogs() {
  const cutoff = new Date(Date.now() - 90 * 86_400_000);
  try {
    await db.delete(schema.eventLog).where(lt(schema.eventLog.createdAt, cutoff));
    await db.delete(schema.appErrors).where(lt(schema.appErrors.createdAt, cutoff));
  } catch (e) {
    console.error("pruneLogs", e);
  }
}
