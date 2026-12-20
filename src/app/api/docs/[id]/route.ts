import { sql } from "drizzle-orm";
import { db } from "@/db";
import { docVisible } from "@/lib/access";
import { currentUser } from "@/lib/session";
import { readOriginal } from "@/lib/storage";

/** Serves an uploaded original to users who can see it. */
export async function GET(_: Request, ctx: RouteContext<"/api/docs/[id]">) {
  const user = await currentUser();
  if (!user) return new Response("Sessão expirada.", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Não encontrado.", { status: 404 });
  const r = await db.execute<{ fileName: string }>(sql`select d.file_name as "fileName" from documents d where d.id = ${id} and ${docVisible(user.id)}`);
  const doc = r.rows[0];
  const bytes = doc ? await readOriginal(id) : null;
  if (!doc || !bytes) return new Response("Não encontrado.", { status: 404 });
  const pdf = doc.fileName.toLowerCase().endsWith(".pdf");
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "text/plain; charset=utf-8",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
