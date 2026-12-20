import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { generate } from "./claude";

// Long sebentas are read in sections (at page boundaries) so every page is considered, not just the start.
const SECTION_CHARS = 90_000;
const MAX_TOPICS = 60;

const TopicsSchema = z.object({
  topics: z.array(
    z.object({
      title: z.string().describe("Nome curto do tópico como aparece numa frequência, ex.: 'Ciclo cardíaco', 'Cateterismo vesical'"),
      summary: z.string().describe("2-3 frases: o que o aluno tem de saber deste tópico"),
      startPage: z.number().int(),
      endPage: z.number().int(),
      keyConcepts: z.array(z.string()).describe("3-8 conceitos, valores ou termos que costumam ser perguntados"),
      examLikely: z.boolean().describe("true se é matéria central/muito provável de sair na frequência"),
    }),
  ),
});

type Extracted = z.infer<typeof TopicsSchema>["topics"][number];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Page-numbered text split into sections of at most SECTION_CHARS, never cutting a page. */
function sections(chunks: { page: number; content: string }[]) {
  const pages = new Map<number, string>();
  for (const c of chunks) pages.set(c.page, (pages.get(c.page) ?? "") + c.content + "\n");
  const out: { from: number; to: number; text: string }[] = [];
  let cur: { from: number; to: number; text: string } | null = null;
  for (const [page, text] of [...pages.entries()].sort((a, b) => a[0] - b[0])) {
    const block = `\n\n[p. ${page}]\n${text}`;
    if (cur && cur.text.length + block.length > SECTION_CHARS) {
      out.push(cur);
      cur = null;
    }
    cur ??= { from: page, to: page, text: "" };
    cur.text += block.slice(0, SECTION_CHARS);
    cur.to = page;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Reads a whole sebenta and splits it into study topics with page ranges, so the path shows
 * "Ciclo cardíaco" instead of "Páginas 1–6". Re-running keeps the IDs of topics whose title
 * didn't change (progress and reviews survive); vanished topics with progress are archived.
 */
export async function extractTopics(documentId: string, userId?: string | null) {
  const [doc] = await db
    .select({ doc: schema.documents, course: schema.courses.name })
    .from(schema.documents)
    .innerJoin(schema.courses, eq(schema.courses.id, schema.documents.courseId))
    .where(eq(schema.documents.id, documentId));
  if (!doc) return 0;

  await db.update(schema.documents).set({ topicsStatus: "running", topicsError: null }).where(eq(schema.documents.id, documentId));
  try {
    const chunks = await db
      .select({ page: schema.chunks.page, content: schema.chunks.content })
      .from(schema.chunks)
      .where(eq(schema.chunks.documentId, documentId))
      .orderBy(asc(schema.chunks.page), asc(schema.chunks.position));
    const parts = sections(chunks);
    if (parts.length === 0) throw new Error("A sebenta não tem texto para analisar.");

    const found: Extracted[] = [];
    for (const [i, part] of parts.entries()) {
      const out = await generate({
        schema: TopicsSchema,
        effort: "low",
        meta: { userId, kind: "extract" },
        system: `Analisas materiais de estudo de uma UC da licenciatura em Enfermagem ("${doc.course}") e divides-os em tópicos de estudo, pela ordem do documento. Cada tópico deve dar para uma sessão de 5 minutos (tipicamente 2-10 páginas). Ignora índices, capas, bibliografia e páginas administrativas. Entre 3 e 14 tópicos nesta parte.`,
        prompt: `Documento: "${doc.doc.title}" (${doc.doc.pages} páginas).${parts.length > 1 ? ` Esta é a parte ${i + 1} de ${parts.length} (páginas ${part.from}–${part.to}); usa só páginas deste intervalo.` : ""} As marcas [p. N] indicam a página.\n\n${part.text}`,
      });
      for (const t of out.topics) {
        if (!t.title.trim()) continue;
        const clamp = (p: number) => Math.min(Math.max(p, part.from), part.to);
        const topic = { ...t, startPage: clamp(t.startPage), endPage: clamp(Math.max(t.startPage, t.endPage)) };
        const prev = found.at(-1);
        // A topic that spans the section boundary comes back twice: merge it.
        if (prev && norm(prev.title) === norm(topic.title)) prev.endPage = Math.max(prev.endPage, topic.endPage);
        else found.push(topic);
      }
    }

    const pages = Math.max(1, doc.doc.pages);
    const covered = new Set<number>();
    for (const t of found) for (let p = t.startPage; p <= t.endPage; p++) covered.add(p);
    const coverage = Math.min(100, Math.round((100 * covered.size) / pages));

    const existing = await db
      .select({ id: schema.topics.id, title: schema.topics.title })
      .from(schema.topics)
      .where(eq(schema.topics.documentId, documentId));
    const byTitle = new Map(existing.map((e) => [norm(e.title), e.id]));
    const kept = new Set<string>();

    for (const [position, t] of found.slice(0, MAX_TOPICS).entries()) {
      const values = {
        title: t.title.trim().slice(0, 80),
        summary: t.summary,
        keyConcepts: t.keyConcepts.slice(0, 8),
        pageStart: t.startPage,
        pageEnd: t.endPage,
        examWeight: t.examLikely ? 2 : 1,
        position,
        archived: false,
      };
      const id = byTitle.get(norm(t.title));
      if (id && !kept.has(id)) {
        await db.update(schema.topics).set(values).where(eq(schema.topics.id, id));
        kept.add(id);
      } else {
        await db.insert(schema.topics).values({ ...values, courseId: doc.doc.courseId, documentId, source: "doc" });
      }
    }

    // Topics that disappeared: archive if a student has history on them, otherwise drop.
    for (const e of existing) {
      if (kept.has(e.id)) continue;
      const used = await db.execute(sql`
        select 1 where exists (select 1 from topic_progress where topic_id = ${e.id})
          or exists (select 1 from review_items where topic_id = ${e.id})
          or exists (select 1 from study_sessions where node_key = ${"topic:" + e.id})`);
      if (used.rows.length) await db.update(schema.topics).set({ archived: true }).where(eq(schema.topics.id, e.id));
      else await db.delete(schema.topics).where(and(eq(schema.topics.id, e.id), eq(schema.topics.documentId, documentId)));
    }

    await db.update(schema.documents).set({ topicsStatus: "done", coverage }).where(eq(schema.documents.id, documentId));
    return Math.min(found.length, MAX_TOPICS);
  } catch (e) {
    await db
      .update(schema.documents)
      .set({ topicsStatus: "failed", topicsError: e instanceof Error ? e.message.slice(0, 300) : "Falhou" })
      .where(eq(schema.documents.id, documentId));
    throw e;
  }
}
