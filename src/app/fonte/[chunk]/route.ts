import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { docVisible } from "@/lib/access";
import { currentUser } from "@/lib/session";

/** A citation's chunk → the original sebenta opened on that page (browser PDF viewer, #page=N). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/fonte/[chunk]">) {
  const user = await currentUser();
  if (!user) redirect("/entrar");
  const { chunk } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(chunk)) return new NextResponse("Fonte inválida.", { status: 404 });
  const r = await db.execute<{ documentId: string; page: number; stored: boolean }>(sql`
    select c.document_id as "documentId", c.page, d.stored
    from chunks c join documents d on d.id = c.document_id
    where c.id = ${chunk} and ${docVisible(user.id)}`);
  const row = r.rows[0];
  if (!row) return new NextResponse("Esta fonte já não existe ou não tens acesso.", { status: 404 });
  if (!row.stored) return new NextResponse("O original desta sebenta não foi guardado (foi carregada antes de o Turnu guardar originais). Carrega-a outra vez para abrires as fontes.", { status: 404 });
  // Relative redirect: keeps the host the student is on (127.0.0.1 vs localhost), so the session cookie goes along.
  redirect(`/api/docs/${row.documentId}#page=${row.page}`);
}
