import { and, eq, isNull } from "drizzle-orm";
import { type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/session";

// Anki "Text separated by tabs": one card per line, front<TAB>back, HTML allowed (line breaks as <br>).
const cell = (s: string) => s.replace(/\t/g, " ").replace(/\r?\n/g, "<br>");

export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return new Response("Sessão expirada.", { status: 401 });
  const deck = req.nextUrl.searchParams.get("baralho") ?? "todos";
  const course = req.nextUrl.searchParams.get("uc");
  const conds = [eq(schema.flashcards.userId, user.id)];
  if (course && /^[0-9a-f-]{36}$/.test(course)) conds.push(eq(schema.flashcards.courseId, course));
  if (deck === "sem") conds.push(isNull(schema.flashcards.deckId));
  else if (/^[0-9a-f-]{36}$/.test(deck)) conds.push(eq(schema.flashcards.deckId, deck));
  let name = "Turnu";
  if (/^[0-9a-f-]{36}$/.test(deck)) {
    const [d] = await db.select().from(schema.decks).where(and(eq(schema.decks.id, deck), eq(schema.decks.userId, user.id)));
    if (!d) return new Response("Baralho não encontrado.", { status: 404 });
    name = `Turnu - ${d.name}`;
  }
  const cards = await db.select({ front: schema.flashcards.front, back: schema.flashcards.back }).from(schema.flashcards).where(and(...conds));
  const body = ["#separator:tab", "#html:true", `#deck:${name}`, ...cards.map((c) => `${cell(c.front)}\t${cell(c.back)}`)].join("\n");
  const file = `${name.replace(/[^\p{L}\p{N} -]/gu, "").trim() || "Turnu"}.txt`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file)}` },
  });
}
