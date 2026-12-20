import "server-only";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Source } from "@/db/schema";
import { docUsable, topicVisible } from "./access";
import { generateProblem, type CalcProblem } from "./calc";
import { excerptBlock, generate, hitFromRef } from "./claude";
import { CALC_UNITS, docUnits, parseKey, topicUnits, type NodeDef, type TopicRow, type Unit } from "./path";
import { persona, type ItemType } from "./personas";
import { MCQ_RULES, mcqGivesAway, shuffleOptions } from "./mcq";
import { spreadChunks, type Hit } from "./search";

type Meta = {
  reviewId?: string;
  topicId?: string;
  label?: string;
  /** Where the question comes from: the student's sebenta or the official programme (no sebenta yet). */
  basis?: "sebenta" | "programa";
  /** Socratic persona: a guiding question shown before the explanation is revealed. */
  guide?: string;
};

export type SessionItem = Meta &
  (
    | { type: "calc"; problem: CalcProblem }
    | { type: "mcq"; question: string; options: string[]; correct: number; explanation: string; source: Source | null }
    | { type: "tf"; statement: string; answer: boolean; explanation: string; source: Source | null }
    | { type: "cloze"; text: string; answer: string; accept: string[]; explanation: string; source: Source | null }
    | { type: "order"; prompt: string; steps: string[]; explanation: string; source: Source | null }
    | { type: "recall"; prompt: string; modelAnswer: string; keyPoints: string[]; source: Source | null }
    | { type: "card"; id: string; front: string; back: string; source: Source | null }
  );

const SESSION_LEN = 6;
// Each repeat of a topic gets a fresh question set, cycling after this many. Caches are shared by all students.
const VARIANTS = 4;
// v5: MCQ rules against guessable answers, one concept per question (older sets are regenerated).
const CACHE_VERSION = "v5";

export async function doneKeys(userId: string) {
  const rows = await db.select({ k: schema.nodeProgress.nodeKey }).from(schema.nodeProgress).where(eq(schema.nodeProgress.userId, userId));
  return new Set(rows.map((r) => r.k));
}

/** Path units for a UC, as this student sees it: official programme + topics from materials they can use. */
export async function courseUnits(courseId: string, userId: string): Promise<Unit[]> {
  const [course] = await db.select().from(schema.courses).where(eq(schema.courses.id, courseId));
  if (!course) return [];
  const rows = await db.execute<TopicRow & Record<string, unknown>>(sql`
    select t.id, t.title, t.document_id as "documentId", d.title as "docTitle", t.source,
      t.exam_weight as "examWeight", t.page_start as "pageStart", t.page_end as "pageEnd", t.unit_title as "unitTitle"
    from topics t left join documents d on d.id = t.document_id
    where t.course_id = ${courseId} and not t.archived and ${topicVisible(userId)}
    order by (t.source = 'programa'), d.created_at nulls last, t.position`);
  const units = topicUnits(rows.rows, course.name);
  const withTopics = new Set(rows.rows.map((r) => r.documentId).filter(Boolean));
  const docs = await db.execute<{ id: string; title: string; pages: number } & Record<string, unknown>>(sql`
    select d.id, d.title, d.pages from documents d
    where d.course_id = ${courseId} and d.status = 'ready' and d.topics_status <> 'done' and ${docUsable(userId)}
    order by d.created_at`);
  return [...docUnits(docs.rows.filter((d) => !withTopics.has(d.id))), ...units];
}

export type TopicStat = { pct: number; sessions: number; solid: boolean };

/** One played session of a topic, as the mastery rule needs it. */
export type TopicRun = { correct: number; graded: number; variant: number; day: string };

/**
 * The "dominado" rule, shared by topicStats and the Progresso history so they never disagree:
 * the last two sessions (`last`, then `prev`) both ≥80%, on different days and with different question sets.
 */
export function isSolid(last?: TopicRun, prev?: TopicRun) {
  const good = (x?: TopicRun) => !!x && x.graded > 0 && x.correct / x.graded >= 0.8;
  return good(last) && good(prev) && last!.day !== prev!.day && last!.variant !== prev!.variant;
}

/**
 * Per-topic progress from recent sessions, not lifetime totals:
 * - pct: accuracy over the last 3 sessions of the topic (only items that were actually graded);
 * - solid ("dominado"): the last two sessions both ≥80%, on different days and with different question sets.
 * Repeating the same questions can't make a topic "dominado".
 */
export async function topicStats(userId: string, courseId: string): Promise<Map<string, TopicStat>> {
  const r = await db.execute<{ id: string; correct: number; graded: number; variant: number; day: string; n: number }>(sql`
    select substr(s.node_key, 7) as id, s.correct, coalesce(s.graded, s.total) as graded, s.variant,
      (s.created_at at time zone 'Europe/Lisbon')::date::text as day,
      row_number() over (partition by s.node_key order by s.created_at desc)::int as n
    from study_sessions s join topics t on 'topic:' || t.id = s.node_key
    where s.user_id = ${userId} and t.course_id = ${courseId}`);
  const by = new Map<string, typeof r.rows>();
  for (const row of r.rows) (by.get(row.id) ?? by.set(row.id, []).get(row.id)!).push(row);
  const out = new Map<string, TopicStat>();
  for (const [id, rows] of by) {
    rows.sort((a, b) => a.n - b.n);
    const recent = rows.slice(0, 3);
    const graded = recent.reduce((s, x) => s + x.graded, 0);
    const pct = graded ? Math.round((100 * recent.reduce((s, x) => s + x.correct, 0)) / graded) : 0;
    out.set(id, { pct, sessions: rows.length, solid: isSolid(rows[0], rows[1]) });
  }
  return out;
}

export async function sessionsToday(userId: string) {
  const r = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from study_sessions
    where user_id = ${userId} and (created_at at time zone 'Europe/Lisbon')::date = (now() at time zone 'Europe/Lisbon')::date`);
  return r.rows[0].n;
}

/** Whether the student already played today's review (so Hoje can move on to new material). */
export async function reviewedToday(userId: string) {
  const r = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from study_sessions
    where user_id = ${userId} and node_key = 'review' and (created_at at time zone 'Europe/Lisbon')::date = (now() at time zone 'Europe/Lisbon')::date`);
  return r.rows[0].n > 0;
}

/** A review session takes up to REVIEW_MISTAKES due mistakes, topped up with due flashcards to REVIEW_SIZE. */
const REVIEW_MISTAKES = 8;
const REVIEW_SIZE = 10;

/** How many questions the next review session will have (same caps as reviewItems). */
export async function reviewSessionSize(userId: string) {
  const r = await db.execute<{ m: number; c: number }>(sql`
    select (select count(*) from review_items where user_id = ${userId} and due_at <= now())::int as m,
           (select count(*) from flashcards where user_id = ${userId} and due_at <= now())::int as c`);
  const mistakes = Math.min(r.rows[0].m, REVIEW_MISTAKES);
  return mistakes + Math.min(r.rows[0].c, REVIEW_SIZE - mistakes);
}

export async function sessionsThisWeek(userId: string) {
  const r = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from study_sessions
    where user_id = ${userId} and (created_at at time zone 'Europe/Lisbon')::date >= date_trunc('week', now() at time zone 'Europe/Lisbon')::date`);
  return r.rows[0].n;
}

export async function reviewsDue(userId: string) {
  const r = await db.execute<{ n: number }>(sql`
    select (select count(*) from review_items where user_id = ${userId} and due_at <= now())::int
      + (select count(*) from flashcards where user_id = ${userId} and due_at <= now())::int as n`);
  return r.rows[0].n;
}

/** Daily goal is stored as sessions/day (1–4); legacy XP goals map to 2. */
export const goalSessions = (goal: number) => (goal >= 1 && goal <= 4 ? goal : 2);

// ---------- generated items ----------

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

const ItemsSchema = z.object({
  items: z.array(
    z.object({
      type: z.enum(["mcq", "tf", "cloze", "order", "recall"]),
      concept: z.string().describe("2-5 palavras: o conceito que esta pergunta testa (ex.: 'Plano transversal')"),
      prompt: z
        .string()
        .describe("mcq: pergunta · tf: afirmação · cloze: frase com ___ no lugar da resposta · order: instrução · recall: pergunta de desenvolvimento curta, no estilo de uma frequência escrita mas a tratar o aluno por tu ('Descreve…', 'Explica…', 'Distingue…')"),
      options: z.array(z.string()).describe("mcq: 4 opções · order: os passos pela ordem CERTA (4-6) · restantes: []"),
      correct: z.number().int().describe("mcq: índice 0-3 · tf: 1 verdadeiro, 0 falso · restantes: -1"),
      answer: z.string().describe("cloze: a palavra/expressão em falta · recall: resposta-modelo (3-5 frases) · restantes: ''"),
      accept: z.array(z.string()).describe("cloze: sinónimos/grafias aceites · restantes: []"),
      keyPoints: z
        .array(z.string())
        .describe("recall: 3-5 pontos que uma boa resposta tem de ter. Só o que a pergunta pede explicitamente: se um exemplo conta, a pergunta tem de pedir um exemplo · restantes: []"),
      explanation: z
        .string()
        .describe("1-2 frases: porque é assim, com um exemplo concreto (ex.: o estômago tem tecido epitelial, muscular, conjuntivo e nervoso) ou uma ligação à prática de enfermagem. Nada circular. Sem perguntas: só a explicação"),
      guide: z.string().describe("Só se o estilo pedir pergunta-guia: uma pergunta curta que leva o aluno a chegar lá sem dar a resposta · senão ''"),
      source: z.string().describe("Excerto de origem, ex.: S2, ou '' se não houver excertos"),
    }),
  ),
});

function mixText(mix: Partial<Record<ItemType, number>>) {
  const names: Record<ItemType, string> = {
    mcq: "escolha múltipla",
    tf: "verdadeiro/falso",
    cloze: "completar a frase",
    order: "ordenar passos (só se houver um procedimento ou sequência real)",
    recall: "explica por palavras tuas",
  };
  return Object.entries(mix)
    .map(([k, n]) => `${n}× ${names[k as ItemType]}`)
    .join(", ");
}

const cacheKey = (topicId: string, personaId: string, variant: number) => `topic:${topicId}:${personaId}:${CACHE_VERSION}:${variant}`;

/** Which question set this student gets next for a topic: one more than the sessions already played. */
export async function nextVariant(userId: string, topicId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.studySessions)
    .where(and(eq(schema.studySessions.userId, userId), eq(schema.studySessions.nodeKey, `topic:${topicId}`)));
  return r.n % VARIANTS;
}

// One generation per topic+persona+variant at a time: a background warm-up and a click share the same promise.
const inflight = new Map<string, Promise<{ title: string; items: SessionItem[] }>>();

function topicItems(topicId: string, personaId: string, variant: number, userId?: string) {
  const k = cacheKey(topicId, personaId, variant);
  let p = inflight.get(k);
  if (!p) {
    p = generateTopicItems(topicId, personaId, variant, userId).finally(() => inflight.delete(k));
    inflight.set(k, p);
  }
  return p;
}

/** Pre-generates this student's next session of a topic in the background so the click doesn't wait on the AI. */
export async function warmTopic(topicId: string | null | undefined, personaId: string, userId: string) {
  if (!topicId) return;
  try {
    await topicItems(topicId, personaId, await nextVariant(userId, topicId), userId);
  } catch (e) {
    console.error("warmTopic", e);
  }
}

async function generateTopicItems(topicId: string, personaId: string, variant: number, userId?: string): Promise<{ title: string; items: SessionItem[] }> {
  const [t] = await db
    .select({ topic: schema.topics, course: schema.courses.name })
    .from(schema.topics)
    .innerJoin(schema.courses, eq(schema.courses.id, schema.topics.courseId))
    .where(eq(schema.topics.id, topicId));
  if (!t) throw new Error("Tópico não encontrado.");
  const topic = t.topic;
  const p = persona(personaId);
  const key = cacheKey(topicId, personaId, variant);
  const [cached] = await db.select().from(schema.nodeItems).where(eq(schema.nodeItems.nodeKey, key));
  if (cached) return { title: topic.title, items: cached.items as SessionItem[] };

  // Excerpts spread across the whole topic range, not just its first pages.
  const hits: Hit[] = topic.documentId ? await spreadChunks(topic.documentId, [topic.pageStart ?? 1, topic.pageEnd ?? 9999], 16) : [];

  // New variants must ask different things than the sets already generated.
  const earlier: string[] = [];
  for (let v = 0; v < variant; v++) {
    const [row] = await db.select().from(schema.nodeItems).where(eq(schema.nodeItems.nodeKey, cacheKey(topicId, personaId, v)));
    for (const it of (row?.items as SessionItem[] | undefined) ?? []) earlier.push(promptOf(it));
  }

  const grounding = hits.length
    ? `Usa só a informação dos excertos da sebenta do aluno:\n\n${excerptBlock(hits)}`
    : `Não há sebenta para este tópico. Baseia-te no programa oficial da UC "${t.course}" e no conhecimento consolidado de manuais de referência de licenciatura (ex.: Seeley/Tortora, Potter & Perry, Brunner & Suddarth). Nada de detalhes obscuros: o que sai numa frequência de licenciatura.`;

  const out = await generate({
    schema: ItemsSchema,
    effort: "low",
    meta: { userId, kind: "session" },
    system: `Crias perguntas para uma sessão de 5 minutos de estudo para a frequência de "${t.course}" (licenciatura em Enfermagem). Cada pergunta testa uma ideia que cai em exame, não trivialidades. Cada pergunta testa um conceito DIFERENTE (o campo concept nunca se repete na sessão) e nenhuma dá a resposta de outra. ${MCQ_RULES} ${p.voice}${personaId === "socratico" ? " A pergunta-guia vai sempre no campo guide; a explanation é só a explicação, sem perguntas." : " Deixa guide vazio."}`,
    prompt: `${topic.unitTitle ? `Capítulo: ${topic.unitTitle}\n` : ""}Tópico: ${topic.title}${topic.summary ? `\nResumo: ${topic.summary}` : ""}${topic.keyConcepts.length ? `\nConceitos-chave: ${topic.keyConcepts.join(", ")}` : ""}\n\n${grounding}\n\nCria estas perguntas: ${mixText(p.mix)}.${
      earlier.length
        ? `\n\nO aluno já treinou este tópico com as perguntas abaixo. Faz perguntas NOVAS: outros conceitos-chave ou os mesmos vistos de outro ângulo (aplicação a uma situação clínica, comparação, causa-efeito). Não repitas nem reformules estas:\n- ${earlier.join("\n- ")}`
        : ""
    }`,
  });

  const items: SessionItem[] = [];
  const concepts = new Set<string>();
  // A guessable MCQ or a repeated concept is dropped, as long as the session keeps enough questions.
  const keep = (q: (typeof out.items)[number]) => {
    const c = norm(q.concept);
    const repeated = !!c && concepts.has(c);
    const giveaway = q.type === "mcq" && q.options.length === 4 && mcqGivesAway(q.options, q.correct);
    const room = out.items.length - (out.items.indexOf(q) + 1) + items.length >= 4;
    if ((repeated || giveaway) && room) {
      console.warn(`session item dropped (${repeated ? "repeated concept" : "giveaway mcq"}): ${q.prompt.slice(0, 80)}`);
      return false;
    }
    if (c) concepts.add(c);
    return true;
  };
  for (const q of out.items) {
    if (!keep(q)) continue;
    const h = hitFromRef(hits, q.source);
    const source: Source | null = h ? { chunkId: h.id, title: h.title, page: h.page, quote: "" } : null;
    const meta: Meta = {
      topicId,
      label: q.concept.trim() || topic.title,
      basis: hits.length ? "sebenta" : "programa",
      guide: personaId === "socratico" && q.guide.trim() ? q.guide.trim() : undefined,
    };
    if (q.type === "mcq" && q.options.length === 4 && q.correct >= 0 && q.correct < 4)
      items.push({ ...meta, type: "mcq", question: q.prompt, ...shuffleOptions(q.options, q.correct), explanation: q.explanation, source });
    else if (q.type === "tf") items.push({ ...meta, type: "tf", statement: q.prompt, answer: q.correct === 1, explanation: q.explanation, source });
    else if (q.type === "cloze" && q.prompt.includes("___") && q.answer)
      items.push({ ...meta, type: "cloze", text: q.prompt, answer: q.answer, accept: q.accept, explanation: q.explanation, source });
    else if (q.type === "order" && q.options.length >= 3)
      items.push({ ...meta, type: "order", prompt: q.prompt, steps: q.options, explanation: q.explanation, source });
    else if (q.type === "recall" && q.keyPoints.length)
      items.push({ ...meta, type: "recall", prompt: q.prompt, modelAnswer: q.answer, keyPoints: q.keyPoints, source });
  }
  if (items.length) await db.insert(schema.nodeItems).values({ nodeKey: key, items }).onConflictDoNothing();
  return { title: topic.title, items };
}

export function promptOf(it: SessionItem) {
  switch (it.type) {
    case "calc":
      return it.problem.statement;
    case "mcq":
      return it.question;
    case "tf":
      return it.statement;
    case "cloze":
      return it.text;
    case "order":
    case "recall":
      return it.prompt;
    case "card":
      return it.front;
  }
}

const McqSchema = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()).describe("Exatamente 4 opções"),
      correct: z.number().int().describe("Índice 0-3 da certa"),
      explanation: z.string().describe("1-2 frases: porquê"),
      source: z.string().describe("Excerto de origem, ex.: S2"),
    }),
  ),
});

/** Legacy page-range nodes, used only for sebentas whose topics haven't been extracted. */
async function docItems(node: NodeDef, userId: string): Promise<SessionItem[]> {
  const [cached] = await db.select().from(schema.nodeItems).where(eq(schema.nodeItems.nodeKey, node.key));
  if (cached) return cached.items as SessionItem[];
  const hits = await spreadChunks(node.docId!, node.pages!, 14);
  if (hits.length === 0) throw new Error("Estas páginas não têm texto que eu consiga ler.");
  const out = await generate({
    schema: McqSchema,
    effort: "low",
    meta: { userId, kind: "session" },
    system: `Crias perguntas de escolha múltipla curtas para uma sessão de estudo de Enfermagem. Só com base nos excertos. Cada pergunta testa uma ideia diferente. ${MCQ_RULES}`,
    prompt: `Excertos:\n\n${excerptBlock(hits)}\n\nCria ${SESSION_LEN} perguntas sobre as ideias mais importantes.`,
  });
  const items: SessionItem[] = out.questions
    .filter((q) => q.options.length === 4 && q.correct >= 0 && q.correct < 4)
    .filter((q, i, all) => !mcqGivesAway(q.options, q.correct) || all.length - i <= 4)
    .slice(0, SESSION_LEN)
    .map((q) => {
      const h = hitFromRef(hits, q.source);
      return {
        type: "mcq" as const,
        question: q.question,
        ...shuffleOptions(q.options, q.correct),
        explanation: q.explanation,
        basis: "sebenta" as const,
        source: h ? { chunkId: h.id, title: h.title, page: h.page, quote: "" } : null,
      };
    });
  if (items.length) await db.insert(schema.nodeItems).values({ nodeKey: node.key, items }).onConflictDoNothing();
  return items;
}

/** Today's review: mistakes from earlier sessions and simulados (spaced) + due flashcards. */
async function reviewItems(userId: string): Promise<SessionItem[]> {
  const mistakes = await db
    .select()
    .from(schema.reviewItems)
    .where(and(eq(schema.reviewItems.userId, userId), lte(schema.reviewItems.dueAt, new Date())))
    .orderBy(asc(schema.reviewItems.dueAt))
    .limit(REVIEW_MISTAKES);
  const cards = await db
    .select({
      id: schema.flashcards.id,
      front: schema.flashcards.front,
      back: schema.flashcards.back,
      page: schema.chunks.page,
      title: schema.documents.title,
      chunkId: schema.chunks.id,
    })
    .from(schema.flashcards)
    .leftJoin(schema.chunks, eq(schema.chunks.id, schema.flashcards.chunkId))
    .leftJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
    .where(and(eq(schema.flashcards.userId, userId), lte(schema.flashcards.dueAt, new Date())))
    .orderBy(asc(schema.flashcards.dueAt))
    .limit(Math.max(0, REVIEW_SIZE - mistakes.length));
  return [
    ...mistakes.map((m) => ({ ...(m.item as SessionItem), reviewId: m.id, label: m.label, topicId: m.topicId ?? undefined })),
    ...cards.map((c) => ({
      type: "card" as const,
      id: c.id,
      front: c.front,
      back: c.back,
      label: c.front,
      source: c.chunkId && c.title ? { chunkId: c.chunkId, title: c.title, page: c.page ?? 0, quote: "" } : null,
    })),
  ];
}

/**
 * Builds a session and records it as a run: the server later grades the student's answers
 * against these stored items instead of trusting counts sent by the browser.
 */
export async function buildSession(
  userId: string,
  key: string,
  personaId: string,
): Promise<{ node: NodeDef; items: SessionItem[]; runId: string; variant: number }> {
  const node = parseKey(key);
  if (!node) throw new Error("Sessão desconhecida.");
  let items: SessionItem[] = [];
  let variant = 0;
  let title = node.title;
  if (key === "review") items = await reviewItems(userId);
  else if (node.kind === "calc") {
    const kinds = node.calcKinds!;
    const seen = new Set<string>();
    for (let i = 0; items.length < SESSION_LEN && i < SESSION_LEN * 12; i++) {
      const problem = generateProblem(kinds[items.length % kinds.length], node.level);
      if (seen.has(problem.statement)) continue;
      seen.add(problem.statement);
      const drug = problem.statement.match(/de ([a-zà-ú][a-zà-ú +]+?)[.,]/i)?.[1]?.trim();
      items.push({ type: "calc", problem, label: drug ? `${node.title} · ${drug}` : node.title });
    }
  } else if (node.kind === "topic") {
    const visible = await db.execute(sql`select 1 from topics t where t.id = ${node.topicId!} and ${topicVisible(userId)}`);
    if (!visible.rows.length) throw new Error("Este tópico não existe ou não tens acesso.");
    variant = await nextVariant(userId, node.topicId!);
    const r = await topicItems(node.topicId!, personaId, variant, userId);
    items = r.items;
    title = r.title;
  } else {
    const visible = await db.execute(sql`select 1 from documents d where d.id = ${node.docId!} and ${docUsable(userId)}`);
    if (!visible.rows.length) throw new Error("Esta sebenta não existe ou não tens acesso.");
    items = await docItems(node, userId);
  }
  const [run] = items.length
    ? await db.insert(schema.sessionRuns).values({ userId, nodeKey: key, variant, items }).returning({ id: schema.sessionRuns.id })
    : [{ id: "" }];
  return { node: { ...node, title }, items, runId: run.id, variant };
}

export { CALC_UNITS };
