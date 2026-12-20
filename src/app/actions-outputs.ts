"use server";

import { MCQ_RULES, shuffleOptions } from "@/lib/mcq";
import { and, asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import type { QuizQuestion, Source } from "@/db/schema";
import { canSeeCourse, canSeeTopic } from "@/lib/access";
import { excerptBlock, generate, hitFromRef } from "@/lib/claude";
import { retrieve, spreadChunks, type Hit } from "@/lib/search";
import { isAdmin, requireUser } from "@/lib/session";
import { publicMessage } from "@/lib/errors";
import type { FormState } from "./actions";
import { logEvent } from "@/lib/events";

const fail = (e: unknown): FormState => ({ error: publicMessage(e) });

// ---------- reportar problemas ----------

const Report = z.object({
  kind: z.enum(["question", "grading", "tutor", "source", "other"]),
  reason: z.string().trim().min(2).max(80),
  note: z.string().trim().max(1000).optional(),
  context: z.record(z.string(), z.unknown()).default({}),
});

/** "Esta pergunta está errada" / "correção injusta" / "fonte não diz isto": lands on /admin for review. */
export async function reportProblem(input: z.input<typeof Report>): Promise<FormState> {
  const user = await requireUser();
  const r = Report.safeParse(input);
  if (!r.success) return { error: "Escolhe o que está mal." };
  const raw = JSON.stringify(r.data.context);
  const context = raw.length <= 20_000 ? r.data.context : { truncated: raw.slice(0, 20_000) };
  await db.insert(schema.reports).values({ userId: user.id, kind: r.data.kind, reason: r.data.reason, note: r.data.note || null, context });
  await logEvent(user.id, "feedback.sent", { kind: r.data.kind });
  return { ok: "Obrigado! Vou rever isto." };
}

// ---------- resumos ----------

const SummarySchema = z.object({
  title: z.string(),
  content: z
    .string()
    .describe(
      "Resumo em markdown para estudar para a frequência: ## secções, listas, **termos-chave** a negrito, uma secção final '## Para a frequência' com o que costuma sair e erros comuns. Depois de cada frase baseada num excerto põe a etiqueta, ex.: [S2]. Usa só etiquetas que existam.",
    ),
});

/** A saved, editable summary of a topic (or a free theme), grounded in the student's materials with sources. */
export async function createSummary(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = String(form.get("courseId"));
  const topicId = String(form.get("topicId") ?? "");
  const theme = String(form.get("theme") ?? "").trim();
  let id: string;
  try {
    if (!(await canSeeCourse(user.id, courseId))) throw new Error("UC inválida.");
    let hits: Hit[] = [];
    let about = theme;
    if (topicId) {
      if (!(await canSeeTopic(user.id, topicId))) throw new Error("Tópico inválido.");
      const [t] = await db.select().from(schema.topics).where(eq(schema.topics.id, topicId));
      about = t.title;
      hits = t.documentId ? await spreadChunks(t.documentId, [t.pageStart ?? 1, t.pageEnd ?? 9999], 18) : await retrieve(user.id, courseId, t.title, 10);
    } else {
      if (theme.length < 3) throw new Error("Escolhe um tópico ou escreve um tema.");
      hits = await retrieve(user.id, courseId, theme, 12);
    }
    if (hits.length === 0) throw new Error("Não encontrei nada sobre isto nos materiais desta UC. Carrega a sebenta primeiro.");
    const out = await generate({
      schema: SummarySchema,
      meta: { userId: user.id, kind: "summary" },
      system:
        "Escreves resumos de estudo para alunos de Enfermagem, fiéis aos excertos das sebentas. Claro, organizado, sem enchimento. Nada que não esteja nos excertos; se faltar algo importante, diz que não está nos materiais.",
      prompt: `Tema: ${about}\n\nExcertos:\n\n${excerptBlock(hits)}`,
    });
    // [S#] markers become the summary's source list and are rendered as numbered chips.
    const sources: Source[] = [];
    const content = out.content.replace(/\s?\[(S\d+(?:\s*,\s*S?\d+)*)\]/g, (_, refs: string) => {
      const nums = refs.split(/\s*,\s*/).flatMap((r) => {
        const h = hitFromRef(hits, r.startsWith("S") ? r : `S${r}`);
        if (!h) return [];
        let i = sources.findIndex((s) => s.chunkId === h.id);
        if (i < 0) i = sources.push({ chunkId: h.id, title: h.title, page: h.page, quote: h.content.slice(0, 240) }) - 1;
        return [i + 1];
      });
      return nums.length ? ` [${nums.join(",")}]` : "";
    });
    const [row] = await db
      .insert(schema.summaries)
      .values({ userId: user.id, courseId, topicId: topicId || null, title: out.title || about, content, sources })
      .returning();
    id = row.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/resumos/${id}`);
}

export async function saveSummary(id: string, title: string, content: string): Promise<FormState> {
  const user = await requireUser();
  await db
    .update(schema.summaries)
    .set({ title: title.trim().slice(0, 120) || "Resumo", content: content.slice(0, 60_000), updatedAt: new Date() })
    .where(and(eq(schema.summaries.id, id), eq(schema.summaries.userId, user.id)));
  revalidatePath(`/resumos/${id}`);
  return { ok: "Guardado." };
}

export async function deleteSummary(id: string) {
  const user = await requireUser();
  await db.delete(schema.summaries).where(and(eq(schema.summaries.id, id), eq(schema.summaries.userId, user.id)));
  redirect("/resumos");
}

// ---------- baralhos ----------

export async function createDeck(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const courseId = String(form.get("courseId"));
  if (name.length < 2) return { error: "Dá um nome ao baralho." };
  if (!(await canSeeCourse(user.id, courseId))) return { error: "UC inválida." };
  await db.insert(schema.decks).values({ userId: user.id, courseId, name });
  revalidatePath("/cartas");
  return { ok: `Baralho "${name}" criado.` };
}

export async function renameDeck(id: string, name: string) {
  const user = await requireUser();
  const n = name.trim().slice(0, 60);
  if (n) await db.update(schema.decks).set({ name: n }).where(and(eq(schema.decks.id, id), eq(schema.decks.userId, user.id)));
  revalidatePath("/cartas");
}

/** Deletes the deck; its cards stay (without deck) unless `withCards`. */
export async function deleteDeck(id: string, withCards: boolean) {
  const user = await requireUser();
  if (withCards) await db.delete(schema.flashcards).where(and(eq(schema.flashcards.deckId, id), eq(schema.flashcards.userId, user.id)));
  await db.delete(schema.decks).where(and(eq(schema.decks.id, id), eq(schema.decks.userId, user.id)));
  revalidatePath("/cartas");
}

export async function updateCard(id: string, front: string, back: string, deckId: string | null): Promise<FormState> {
  const user = await requireUser();
  const f = front.trim().slice(0, 500);
  const b = back.trim().slice(0, 2000);
  if (!f || !b) return { error: "Frente e verso não podem ficar vazios." };
  if (deckId) {
    const [d] = await db.select().from(schema.decks).where(and(eq(schema.decks.id, deckId), eq(schema.decks.userId, user.id)));
    if (!d) return { error: "Baralho inválido." };
  }
  await db
    .update(schema.flashcards)
    .set({ front: f, back: b, deckId })
    .where(and(eq(schema.flashcards.id, id), eq(schema.flashcards.userId, user.id)));
  revalidatePath("/cartas");
  return { ok: "Guardada." };
}

export async function addCard(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = String(form.get("courseId"));
  const front = String(form.get("front") ?? "").trim().slice(0, 500);
  const back = String(form.get("back") ?? "").trim().slice(0, 2000);
  const deckId = String(form.get("deckId") ?? "") || null;
  if (!front || !back) return { error: "Escreve a frente e o verso." };
  if (!(await canSeeCourse(user.id, courseId))) return { error: "UC inválida." };
  if (deckId) {
    const [deck] = await db.select({ id: schema.decks.id }).from(schema.decks).where(and(eq(schema.decks.id, deckId), eq(schema.decks.userId, user.id)));
    if (!deck) return { error: "Baralho inválido." };
  }
  await db.insert(schema.flashcards).values({ userId: user.id, courseId, front, back, deckId });
  revalidatePath("/cartas");
  return { ok: "Carta adicionada." };
}

// ---------- conversa → cartas / teste ----------

const FromChatCards = z.object({ cards: z.array(z.object({ front: z.string(), back: z.string() })) });
const FromChatQuiz = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()).describe("Exatamente 4 opções"),
      correct: z.number().int().describe("Índice 0-3"),
      explanation: z.string(),
    }),
  ),
});

async function conversationText(userId: string, conversationId: string) {
  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, userId)));
  if (!conv) throw new Error("Conversa não encontrada.");
  const msgs = await db.select().from(schema.messages).where(eq(schema.messages.conversationId, conversationId)).orderBy(asc(schema.messages.createdAt));
  if (msgs.length < 2) throw new Error("Conversa ainda sem conteúdo suficiente.");
  const text = msgs
    .map((m) => `${m.role === "user" ? "Aluno" : "Tutor"}: ${m.content}`)
    .join("\n\n")
    .slice(-30_000);
  return { conv, text };
}

/** Turns what was explained in a tutor conversation into flashcards (new deck named after the chat). */
export async function cardsFromConversation(conversationId: string): Promise<FormState> {
  const user = await requireUser();
  try {
    const { conv, text } = await conversationText(user.id, conversationId);
    const out = await generate({
      schema: FromChatCards,
      effort: "low",
      meta: { userId: user.id, kind: "cards" },
      system: "Transformas uma conversa de estudo entre um aluno de Enfermagem e o tutor em flashcards. Só o que foi explicado na conversa; uma ideia por carta; frente curta, verso de 1-3 frases.",
      prompt: `Conversa:\n\n${text}\n\nCria 6 a 12 cartas com o essencial.`,
    });
    const [deck] = await db.insert(schema.decks).values({ userId: user.id, courseId: conv.courseId, name: `Tutor: ${conv.title}`.slice(0, 60) }).returning();
    const rows = out.cards.slice(0, 12).filter((c) => c.front && c.back);
    if (rows.length) await db.insert(schema.flashcards).values(rows.map((c) => ({ userId: user.id, courseId: conv.courseId, deckId: deck.id, front: c.front, back: c.back })));
    revalidatePath("/cartas");
    return { ok: `${rows.length} cartas no baralho "${deck.name}".` };
  } catch (e) {
    return fail(e);
  }
}

/** Turns a tutor conversation into a short multiple-choice test on what was explained. */
export async function quizFromConversation(conversationId: string): Promise<FormState> {
  const user = await requireUser();
  let id: string;
  try {
    const { conv, text } = await conversationText(user.id, conversationId);
    const out = await generate({
      schema: FromChatQuiz,
      meta: { userId: user.id, kind: "quiz" },
      system: `Escreves um teste de escolha múltipla sobre o que foi explicado numa conversa de estudo de Enfermagem. Uma certa por pergunta, uma ideia diferente por pergunta. ${MCQ_RULES}`,
      prompt: `Conversa:\n\n${text}\n\nCria 5 a 8 perguntas.`,
    });
    const questions: QuizQuestion[] = out.questions
      .filter((q) => q.options.length === 4 && q.correct >= 0 && q.correct < 4)
      .map((q) => ({ type: "mcq", ...q, ...shuffleOptions(q.options, q.correct), chunkId: null }));
    if (!questions.length) throw new Error("Não consegui gerar perguntas desta conversa.");
    const [quiz] = await db
      .insert(schema.quizzes)
      .values({ userId: user.id, courseId: conv.courseId, topic: `Tutor: ${conv.title}`.slice(0, 80), questions })
      .returning();
    await logEvent(user.id, "quiz.created", { questions: questions.length, fromTutor: true });
    id = quiz.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/simulados/${id}`);
}

export async function resolveReport(id: string) {
  const user = await requireUser();
  if (!isAdmin(user)) return;
  await db.update(schema.reports).set({ resolved: true }).where(eq(schema.reports.id, id));
  revalidatePath("/admin");
}
