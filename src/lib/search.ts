import { sql } from "drizzle-orm";
import { db } from "@/db";
import { docUsable } from "./access";
import { embedQuery } from "./embed";

export type Hit = { id: string; content: string; page: number; title: string; documentId: string };

type Row = Hit & { sim?: number } & Record<string, unknown>;

// multilingual-e5 squeezes similarities into ~0.75–0.95. Measured on a nursing sebenta (2026-09-30):
// on-topic questions 0.86–0.93, nursing-but-not-in-this-sebenta 0.85–0.86, off-topic 0.77–0.82.
// The floor drops the off-topic noise; the in-between case is left to the tutor prompt
// ("isto não está nos materiais"). Exact-term (full-text) matches always count. Override with env.
const MIN_SIM = Number(process.env.TURNU_MIN_SIM ?? 0.83);

/**
 * Hybrid retrieval over the materials this student can see: pgvector cosine + Portuguese
 * full-text, merged with reciprocal rank fusion. Returns [] when nothing is relevant, so
 * callers can say "isto não está nos materiais" instead of citing noise.
 */
export async function search(userId: string, courseId: string, query: string, k = 8): Promise<Hit[]> {
  const vec = `[${(await embedQuery(query)).join(",")}]`;
  const [semantic, lexical] = await Promise.all([
    db.execute<Row>(sql`
      select c.id, c.content, c.page, c.document_id as "documentId", d.title, 1 - (c.embedding <=> ${vec}::vector) as sim
      from chunks c join documents d on d.id = c.document_id
      where c.course_id = ${courseId} and ${docUsable(userId)}
      order by c.embedding <=> ${vec}::vector
      limit 24`),
    db.execute<Row>(sql`
      select c.id, c.content, c.page, c.document_id as "documentId", d.title
      from chunks c join documents d on d.id = c.document_id,
        websearch_to_tsquery('portuguese', ${query}) q
      where c.course_id = ${courseId} and ${docUsable(userId)} and c.tsv @@ q
      order by ts_rank_cd(c.tsv, q) desc
      limit 24`),
  ]);

  const scores = new Map<string, { hit: Hit; score: number }>();
  const lists = [semantic.rows.filter((r) => Number(r.sim) >= MIN_SIM), lexical.rows];
  for (const list of lists) {
    list.forEach((r, rank) => {
      const entry = scores.get(r.id) ?? { hit: { id: r.id, content: r.content, page: r.page, title: r.title, documentId: r.documentId }, score: 0 };
      entry.score += 1 / (60 + rank);
      scores.set(r.id, entry);
    });
  }
  return [...scores.values()].sort((a, b) => b.score - a.score).slice(0, k).map((e) => e.hit);
}

/** Spread-out sample of the student's visible chunks, optionally within one document or page range. */
export async function sampleChunks(userId: string, courseId: string, n: number, scope?: { documentId?: string; pages?: [number, number] }): Promise<Hit[]> {
  const res = await db.execute<Row>(sql`
    select c.id, c.content, c.page, c.document_id as "documentId", d.title
    from chunks c join documents d on d.id = c.document_id
    where c.course_id = ${courseId} and ${docUsable(userId)} and length(c.content) > 200
      ${scope?.documentId ? sql`and c.document_id = ${scope.documentId}` : sql``}
      ${scope?.pages ? sql`and c.page between ${scope.pages[0]} and ${scope.pages[1]}` : sql``}
    order by random() limit ${n}`);
  return res.rows;
}

/** Chunks evenly spread over a page range (first, middle and last pages all represented), in reading order. */
export async function spreadChunks(documentId: string, pages: [number, number], n: number): Promise<Hit[]> {
  const res = await db.execute<Row>(sql`
    with r as (
      select c.id, c.content, c.page, c.document_id as "documentId", d.title,
        row_number() over (order by c.page, c.position) as i, count(*) over () as total
      from chunks c join documents d on d.id = c.document_id
      where c.document_id = ${documentId} and c.page between ${pages[0]} and ${pages[1]}
    )
    select id, content, page, "documentId", title from r
    where total <= ${n} or (i - 1) % greatest(1, ceil(total::numeric / ${n})::int) = 0
    order by i limit ${n}`);
  return res.rows;
}

export async function retrieve(userId: string, courseId: string, topic: string | null | undefined, n: number) {
  return topic?.trim() ? search(userId, courseId, topic, n) : sampleChunks(userId, courseId, n);
}
