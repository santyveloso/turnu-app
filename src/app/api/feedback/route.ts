import { and, desc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { cleanPath, logEvent } from "@/lib/events";
import { currentUser } from "@/lib/session";
import { saveFile } from "@/lib/storage";
import { COMMIT, TEST_PHASE } from "@/lib/testphase";

// Feedback from the floating "?" button (test phase only). A route handler rather than a server action so
// the optional screenshot can be a plain file upload. Stored as a report of kind 'feedback'.
const TYPES = ["Bug", "Sugestão", "Outro"] as const;
const MAX_SHOT = 4 * 1024 * 1024;

export async function POST(req: Request) {
  if (!TEST_PHASE) return new Response(null, { status: 404 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Precisas de entrar." }, { status: 401 });

  const form = await req.formData();
  const type = String(form.get("type") ?? "");
  const text = String(form.get("text") ?? "").trim().slice(0, 2000);
  if (!TYPES.includes(type as (typeof TYPES)[number])) return Response.json({ error: "Escolhe o tipo." }, { status: 400 });
  if (text.length < 3) return Response.json({ error: "Escreve o que se passou." }, { status: 400 });
  const shot = form.get("screenshot");
  const hasShot = shot instanceof File && shot.size > 0;
  if (hasShot && (shot.size > MAX_SHOT || !/^image\/(jpeg|png)$/.test(shot.type)))
    return Response.json({ error: "A captura é grande demais." }, { status: 400 });

  // What the student did in the 5 minutes before (actions only, no content).
  const since = new Date(Date.now() - 5 * 60_000);
  const events = await db
    .select({ name: schema.eventLog.name, props: schema.eventLog.props, path: schema.eventLog.path, at: schema.eventLog.createdAt })
    .from(schema.eventLog)
    .where(and(eq(schema.eventLog.userId, user.id), gt(schema.eventLog.createdAt, since)))
    .orderBy(desc(schema.eventLog.createdAt))
    .limit(200);

  const context = {
    route: cleanPath(String(form.get("route") ?? "")),
    viewport: String(form.get("viewport") ?? "").slice(0, 20),
    userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300),
    commit: COMMIT,
    events: events.reverse(),
  };
  const [report] = await db
    .insert(schema.reports)
    .values({ userId: user.id, kind: "feedback", reason: type, note: text, context })
    .returning({ id: schema.reports.id });
  if (hasShot) {
    const key = `feedback/${report.id}.${shot.type === "image/png" ? "png" : "jpg"}`;
    await saveFile(key, new Uint8Array(await shot.arrayBuffer()));
    await db.update(schema.reports).set({ screenshot: key }).where(eq(schema.reports.id, report.id));
  }
  await logEvent(user.id, "feedback.sent", { kind: "feedback", type, screenshot: hasShot }, context.route ?? undefined);
  return Response.json({ ok: true });
}
