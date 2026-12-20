import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser, isAdmin } from "@/lib/session";
import { readStored } from "@/lib/storage";

/** A feedback screenshot, for admins only (the storage is private). */
export async function GET(_: Request, ctx: RouteContext<"/api/admin/captura/[id]">) {
  const user = await currentUser();
  if (!user || !isAdmin(user)) return new Response(null, { status: 404 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const [r] = await db.select({ key: schema.reports.screenshot }).from(schema.reports).where(eq(schema.reports.id, id));
  const bytes = r?.key ? await readStored(r.key) : null;
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: { "content-type": r!.key!.endsWith(".png") ? "image/png" : "image/jpeg", "cache-control": "private, no-store" },
  });
}
