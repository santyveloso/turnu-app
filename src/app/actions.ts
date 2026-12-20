"use server";

import { MCQ_RULES, mcqGivesAway, shuffleOptions } from "@/lib/mcq";
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import type { CaseFeedback, CaseScenario, OpenGrade, ProcedureGuide, QuizQuestion, Source } from "@/db/schema";
import { canSeeCourse, canSeeTopic, Forbidden, ownDocument, topicVisible } from "@/lib/access";
import { excerptBlock, generate, hitFromRef, NoMaterialError } from "@/lib/claude";
import { activeCourse, COURSE_COOKIE } from "@/lib/courses";
import { canEnterDemo, DEMO_USER_ID } from "@/lib/demo";
import { publicMessage } from "@/lib/errors";
import { profile } from "@/lib/game";
import { gradeItem, type Response } from "@/lib/grade";
import { courseUnits, doneKeys, goalSessions, reviewsDue, sessionsToday, topicStats, warmTopic, type SessionItem } from "@/lib/loop";
import { sendLoginLink } from "@/lib/mail";
import { CALC_UNITS, nextKey, parseKey } from "@/lib/path";
import { PERSONA_IDS, isPersona, persona, personaId } from "@/lib/personas";
import { TERMS_VERSION } from "@/lib/legal";
import { processDocument } from "@/lib/pipeline";
import { retrieve, sampleChunks, spreadChunks, type Hit } from "@/lib/search";
import { currentUser, endSession, hashToken, logActivity, newToken, requireUser, startSession } from "@/lib/session";
import { review, type Grade as SrsGrade } from "@/lib/srs";
import { removeFile, removeOriginal, saveOriginal } from "@/lib/storage";
import { logEvent } from "@/lib/events";

export type FormState = { error?: string; ok?: string; link?: string } | undefined;

const YEAR = 60 * 60 * 24 * 365;
const DAY = 86_400_000;
const fail = (e: unknown): FormState => ({ error: publicMessage(e) });
const toSource = (h: Hit, quote = ""): Source => ({ chunkId: h.id, title: h.title, page: h.page, quote });

async function assertCourse(userId: string, courseId: string) {
  if (!z.string().uuid().safeParse(courseId).success || !(await canSeeCourse(userId, courseId))) throw new Forbidden("UC inválida.");
}

/** Scope for generating cards/tests: the whole UC, one sebenta, or one topic. `scope` = "" | "doc:<id>" | "topic:<id>". */
async function scopedMaterial(userId: string, courseId: string, scope: string, focus: string, n: number) {
  await assertCourse(userId, courseId);
  let hits: Hit[] = [];
  if (scope.startsWith("topic:")) {
    const id = scope.slice(6);
    if (!(await canSeeTopic(userId, id))) throw new Forbidden();
    const [t] = await db.select().from(schema.topics).where(eq(schema.topics.id, id));
    hits = t?.documentId ? await spreadChunks(t.documentId, [t.pageStart ?? 1, t.pageEnd ?? 9999], n) : await retrieve(userId, courseId, t?.title, n);
  } else if (scope.startsWith("doc:")) {
    hits = focus ? (await retrieve(userId, courseId, focus, n * 2)).filter((h) => h.documentId === scope.slice(4)).slice(0, n) : [];
    if (!hits.length) hits = await sampleChunks(userId, courseId, n, { documentId: scope.slice(4) });
  } else hits = await retrieve(userId, courseId, focus, n);
  if (hits.length === 0) throw new NoMaterialError();
  return hits;
}

/**
 * Base URL for links sent by email. Never taken from request headers in production (Host / X-Forwarded-Host
 * are attacker-controlled and would point the real login email at someone else's domain): set TURNU_APP_URL.
 * In local dev a loopback Host is accepted so links open on the host the student is using.
 */
async function origin() {
  // RENDER_EXTERNAL_URL is set by Render itself (not by a request), so it is as safe as TURNU_APP_URL.
  const fixed = (process.env.TURNU_APP_URL ?? process.env.RENDER_EXTERNAL_URL)?.replace(/\/+$/, "");
  if (fixed) return fixed;
  if (process.env.NODE_ENV === "production") throw new Error("Falta configurar o endereço da app (TURNU_APP_URL).");
  const host = (await headers()).get("host") ?? "";
  return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) ? `http://${host}` : "http://localhost:3000";
}

// ---------- contas ----------

const Email = z.string().trim().toLowerCase().email("Esse email não parece certo.").max(120);

export async function enter(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Diz-me o teu nome (2 letras ou mais).").max(40),
      email: Email,
      year: z.coerce.number().int().min(1).max(4),
      goal: z.coerce.number().int().min(1).max(4).default(2),
      color: z.enum(["blue", "pink", "green", "purple", "orange", "yellow"]).default("blue"),
      persona: z.enum(PERSONA_IDS).default("explicador"),
      focus: z.array(z.string().max(20)).max(6).default([]),
      courseId: z.string().uuid().optional(),
      examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      examCourse: z.string().uuid().optional(),
      examLabel: z.enum(["1.ª frequência", "2.ª frequência", "Exame"]).default("1.ª frequência"),
    })
    .safeParse({
      name: form.get("name"),
      email: form.get("email"),
      year: form.get("year"),
      goal: form.get("goal") ?? undefined,
      color: form.get("color") ?? undefined,
      persona: form.get("persona") ?? undefined,
      focus: form.getAll("focus"),
      courseId: form.get("courseId") || undefined,
      examDate: form.get("examDate") || undefined,
      examCourse: form.get("examCourse") || undefined,
      examLabel: form.get("examLabel") || undefined,
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (form.get("terms") !== "on") return { error: "Para criar conta tens de aceitar a política de privacidade e os termos." };
  const { courseId, examDate, examCourse, examLabel, ...profileData } = parsed.data;
  const selectedCourse = courseId ?? examCourse;
  if (selectedCourse) {
    const [course] = await db.select({ id: schema.courses.id }).from(schema.courses)
      .where(and(eq(schema.courses.id, selectedCourse), isNull(schema.courses.userId)));
    if (!course) return { error: "Escolhe uma cadeira da lista." };
  }
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${profileData.email}`);
  if (exists) return { error: "Já existe uma conta com este email. Entra com o link (em “Já tenho conta”)." };
  const [user] = await db.insert(schema.users).values({ ...profileData, termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION }).returning();
  await logEvent(user.id, "account.created", { year: user.year });
  if (examDate && examCourse) await db.insert(schema.exams).values({ userId: user.id, courseId: examCourse, date: examDate, label: examLabel });
  await startSession(user.id);
  const courseCookie = await cookies();
  if (selectedCourse) courseCookie.set(COURSE_COOKIE, selectedCourse, { sameSite: "lax", maxAge: YEAR, path: "/" });
  else courseCookie.delete(COURSE_COOKIE);
  redirect("/");
}

export async function enterDemo(): Promise<FormState> {
  if (!(await canEnterDemo())) return { error: "O modo demo só está disponível em desenvolvimento local." };
  if (await currentUser()) redirect("/");

  await db.insert(schema.users)
    .values({ id: DEMO_USER_ID, name: "Demo Turnu", year: 1, goal: 2 })
    .onConflictDoNothing({ target: schema.users.id });
  const [course] = await db.select({ id: schema.courses.id }).from(schema.courses)
    .where(and(eq(schema.courses.code, "LE-FE1"), isNull(schema.courses.userId)));

  await startSession(DEMO_USER_ID);
  const courseCookie = await cookies();
  if (course) courseCookie.set(COURSE_COOKIE, course.id, { sameSite: "lax", maxAge: YEAR, path: "/" });
  else courseCookie.delete(COURSE_COOKIE);
  redirect("/");
}

/** Sends a one-time login link (30 min). Same answer whether or not the email exists, so accounts can't be probed. */
export async function requestLogin(_: FormState, form: FormData): Promise<FormState> {
  const email = Email.safeParse(form.get("email"));
  if (!email.success) return { error: email.error.issues[0].message };
  // At most 3 links per email every 15 minutes (stops email bombing and mail-provider costs).
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.authTokens)
    .where(and(eq(schema.authTokens.email, email.data), sql`${schema.authTokens.expiresAt} > now() + interval '15 minutes'`));
  if (recent.n >= 3) return { error: "Já pediste vários links há pouco. Vê o teu email ou espera uns minutos." };
  const token = newToken();
  await db.insert(schema.authTokens).values({ tokenHash: hashToken(token), email: email.data, expiresAt: new Date(Date.now() + 30 * 60_000) });
  try {
    const res = await sendLoginLink(email.data, `${await origin()}/entrar/link?t=${token}`);
    return res.sent
      ? { ok: "Enviei-te um link. Abre o email neste dispositivo (vale 30 minutos)." }
      : { ok: "Modo local: não há envio de emails configurado, por isso o link está aqui.", link: res.devLink };
  } catch (e) {
    return fail(e);
  }
}

export async function leave() {
  await endSession();
  redirect("/entrar");
}

export async function setCourse(courseId: string) {
  const user = await requireUser();
  if (!(await canSeeCourse(user.id, courseId))) return;
  (await cookies()).set(COURSE_COOKIE, courseId, { sameSite: "lax", maxAge: YEAR, path: "/" });
  revalidatePath("/", "layout");
}

export async function createCourse(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({
      name: z.string().trim().min(3, "Nome da UC em falta.").max(80),
      year: z.coerce.number().int().min(1).max(4),
      semester: z.coerce.number().int().min(1).max(2),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // Student-created UCs are private to them; the shared catalogue stays untouched.
  const [course] = await db.insert(schema.courses).values({ ...parsed.data, userId: user.id }).returning();
  (await cookies()).set(COURSE_COOKIE, course.id, { sameSite: "lax", maxAge: YEAR, path: "/" });
  revalidatePath("/", "layout");
  return { ok: `UC "${course.name}" criada.` };
}

// ---------- materiais ----------

const MAX_BYTES = 40 * 1024 * 1024;

export async function uploadDocument(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = z.string().uuid().safeParse(form.get("courseId"));
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!courseId.success || !(await canSeeCourse(user.id, courseId.data))) return { error: "Escolhe uma UC." };
  if (files.length === 0) return { error: "Escolhe pelo menos um ficheiro." };
  for (const f of files) {
    if (!/\.(pdf|txt|md)$/i.test(f.name)) return { error: `${f.name}: só PDF, TXT ou MD.` };
    if (f.size > MAX_BYTES) return { error: `${f.name}: máximo 40 MB.` };
  }

  for (const file of files) {
    const title = file.name.replace(/\.(pdf|txt|md)$/i, "").replace(/[_-]+/g, " ").trim();
    const [doc] = await db
      .insert(schema.documents)
      .values({ courseId: courseId.data, title, fileName: file.name, userId: user.id })
      .returning();
    // Keep the original: sources open it on the right page, and a failed ingest can be retried.
    await saveOriginal(doc.id, new Uint8Array(await file.arrayBuffer()));
    await db.update(schema.documents).set({ stored: true }).where(eq(schema.documents.id, doc.id));
    after(async () => {
      try {
        await processDocument(doc.id, { userId: user.id, persona: user.persona });
      } catch (e) {
        console.error("processDocument", e);
      }
      revalidatePath("/");
      revalidatePath("/materiais");
    });
  }
  revalidatePath("/materiais");
  return { ok: files.length === 1 ? "A processar o ficheiro…" : `A processar ${files.length} ficheiros…` };
}

export async function renameDocument(id: string, title: string) {
  const user = await requireUser();
  await ownDocument(user.id, id);
  const t = title.trim().slice(0, 120);
  if (t) await db.update(schema.documents).set({ title: t }).where(eq(schema.documents.id, id));
  revalidatePath("/materiais");
}

export async function deleteDocument(id: string): Promise<FormState> {
  const user = await requireUser();
  try {
    await ownDocument(user.id, id);
  } catch (e) {
    return fail(e);
  }
  await db.delete(schema.documents).where(eq(schema.documents.id, id));
  await removeOriginal(id);
  await logEvent(user.id, "doc.deleted");
  revalidatePath("/materiais");
  revalidatePath("/");
  return { ok: "Apagada." };
}

/** The student confirms a sebenta flagged as "not nursing": it's kept and processed like any other. Owner only. */
export async function keepDocument(id: string): Promise<FormState> {
  const user = await requireUser();
  try {
    const doc = await ownDocument(user.id, id);
    if (doc.offTopic !== "pending") return { ok: "Já está nas tuas sebentas." };
    await db.update(schema.documents).set({ offTopic: "kept", topicsStatus: "running" }).where(eq(schema.documents.id, id));
    await logEvent(user.id, "doc.kept");
    after(async () => {
      try {
        await processDocument(id, { userId: user.id, persona: user.persona, skipIngest: true });
      } catch (e) {
        console.error("processDocument", e);
      }
      revalidatePath("/");
      revalidatePath("/materiais");
    });
    revalidatePath("/materiais");
    return { ok: "Mantida. A tirar os tópicos…" };
  } catch (e) {
    return fail(e);
  }
}

/** Re-runs extraction (or the whole pipeline if reading failed) from the stored original. Owner only. */
export async function reanalyzeDocument(id: string): Promise<FormState> {
  const user = await requireUser();
  try {
    const doc = await ownDocument(user.id, id);
    if (doc.status === "failed" || doc.topicsStatus === "failed") {
      after(() => processDocument(id, { userId: user.id, persona: user.persona, skipIngest: doc.status === "ready" }).catch((e) => console.error(e)));
      revalidatePath("/materiais");
      return { ok: "A tentar outra vez…" };
    }
    await db.update(schema.documents).set({ topicsStatus: "running" }).where(eq(schema.documents.id, id));
    after(() => processDocument(id, { userId: user.id, persona: user.persona, skipIngest: true }).catch((e) => console.error(e)));
    revalidatePath("/materiais");
    return { ok: "A reanalisar. Os tópicos com o mesmo nome mantêm o teu progresso." };
  } catch (e) {
    return fail(e);
  }
}

// ---------- tutor ----------

/** Opens a tutor conversation; a question typed on the Tutor page (field "q") is asked straight away. */
export async function newConversation(courseId: string, form?: FormData) {
  const user = await requireUser();
  await assertCourse(user.id, courseId);
  // A suggestion button submits the same form, so its question wins over the (possibly empty) text box.
  const q = String(form?.get("suggest") || form?.get("q") || "").trim().slice(0, 2000);
  const picked = form?.get("persona");
  const p = isPersona(picked) ? picked : personaId(user.persona);
  const [c] = await db.insert(schema.conversations).values({ userId: user.id, courseId, persona: p }).returning();
  // The last persona used becomes the default for the next chat and for sessions.
  if (p !== user.persona) await db.update(schema.users).set({ persona: p }).where(eq(schema.users.id, user.id));
  redirect(q ? `/tutor/${c.id}?q=${encodeURIComponent(q)}` : `/tutor/${c.id}`);
}

export async function deleteConversation(id: string) {
  const user = await requireUser();
  await db.delete(schema.conversations).where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, user.id)));
  redirect("/tutor");
}

// ---------- cartas ----------

const CardsSchema = z.object({
  cards: z.array(
    z.object({
      front: z.string().describe("Pergunta curta e específica, uma só ideia"),
      back: z.string().describe("Resposta concisa (1-3 frases), fiel ao excerto"),
      source: z.string().describe("Etiqueta do excerto de onde veio, ex.: S3"),
    }),
  ),
});

async function deckFor(userId: string, courseId: string, deckId: string, newName: string) {
  if (newName.trim()) {
    const [d] = await db.insert(schema.decks).values({ userId, courseId, name: newName.trim().slice(0, 60) }).returning();
    return d.id;
  }
  if (!deckId) return null;
  const [d] = await db.select().from(schema.decks).where(and(eq(schema.decks.id, deckId), eq(schema.decks.userId, userId)));
  return d?.id ?? null;
}

export async function generateFlashcards(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = String(form.get("courseId"));
  const topic = String(form.get("topic") ?? "").trim();
  const scope = String(form.get("scope") ?? "");
  const n = Math.min(20, Math.max(4, Number(form.get("count")) || 10));
  try {
    const hits = await scopedMaterial(user.id, courseId, scope, topic, 8);
    const out = await generate({
      schema: CardsSchema,
      effort: "low",
      meta: { userId: user.id, kind: "cards" },
      system:
        "Crias cartões de memorização (flashcards) para alunos de Enfermagem. Usa só a informação dos excertos. Privilegia o que cai em exame: definições, valores de referência, sinais e sintomas, intervenções, fármacos (indicação, efeitos adversos, cuidados de enfermagem). Nada de perguntas triviais sobre o próprio documento.",
      prompt: `Excertos das sebentas:\n\n${excerptBlock(hits)}\n\nCria ${n} cartões${topic ? ` focados em: ${topic}` : ""}. Cada cartão indica o excerto de origem.`,
    });
    const deckId = await deckFor(user.id, courseId, String(form.get("deckId") ?? ""), String(form.get("deckName") ?? ""));
    const rows = out.cards.slice(0, n).map((c) => ({
      userId: user.id,
      courseId,
      deckId,
      front: c.front,
      back: c.back,
      chunkId: hitFromRef(hits, c.source)?.id ?? null,
    }));
    if (rows.length) await db.insert(schema.flashcards).values(rows);
    revalidatePath("/cartas");
    return { ok: `${rows.length} cartas novas prontas a rever.` };
  } catch (e) {
    return fail(e);
  }
}

export async function reviewFlashcard(id: string, grade: SrsGrade) {
  const user = await requireUser();
  const [card] = await db
    .select()
    .from(schema.flashcards)
    .where(and(eq(schema.flashcards.id, id), eq(schema.flashcards.userId, user.id)));
  if (!card) return 0;
  await db.update(schema.flashcards).set(review(card, grade)).where(eq(schema.flashcards.id, id));
  await logActivity(user.id, "flashcard");
  return 0;
}

export async function deleteFlashcard(id: string) {
  const user = await requireUser();
  await db.delete(schema.flashcards).where(and(eq(schema.flashcards.id, id), eq(schema.flashcards.userId, user.id)));
  revalidatePath("/cartas");
}

// ---------- simulados ----------

const QuizSchema = z.object({
  questions: z.array(
    z.object({
      type: z.enum(["mcq", "open"]),
      question: z.string().describe("mcq: pergunta · open: pergunta de desenvolvimento curta, estilo frequência, a tratar por tu ('Explica…', 'Descreve…')"),
      options: z.array(z.string()).describe("mcq: exatamente 4 opções, sem letras no início · open: []"),
      correct: z.number().int().describe("mcq: índice (0-3) da opção correta · open: -1"),
      explanation: z.string().describe("mcq: porque é a correta e porque as outras não, em 2-3 frases · open: resposta-modelo (3-6 frases)"),
      keyPoints: z.array(z.string()).describe("open: 3-5 pontos que a resposta tem de ter, só o que a pergunta pede · mcq: []"),
      topic: z.string().describe("Título do tópico da lista a que a pergunta pertence (exatamente como na lista), ou ''"),
      source: z.string().describe("Excerto que sustenta a resposta, ex.: S2, ou ''"),
    }),
  ),
});

/**
 * Frequência simulation: optional exam scope (its chosen topics), duration limit, mixed
 * multiple-choice + development questions spread over the scope, graded on submit.
 */
export async function createQuiz(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = String(form.get("courseId"));
  const topic = String(form.get("topic") ?? "").trim();
  const scope = String(form.get("scope") ?? "");
  const examId = String(form.get("examId") ?? "");
  const n = Math.min(20, Math.max(5, Number(form.get("count")) || 10));
  const open = Math.min(Math.floor(n / 3), Math.max(0, Number(form.get("open")) || 0));
  const limit = Math.min(180, Math.max(0, Number(form.get("minutes")) || 0));
  let id: string;
  try {
    await assertCourse(user.id, courseId);
    let topics: { id: string; title: string; documentId: string | null; pageStart: number | null; pageEnd: number | null }[] = [];
    if (examId) {
      const [exam] = await db.select().from(schema.exams).where(and(eq(schema.exams.id, examId), eq(schema.exams.userId, user.id)));
      if (!exam) throw new Error("Exame não encontrado.");
      const r = await db.execute<(typeof topics)[number] & Record<string, unknown>>(sql`
        select t.id, t.title, t.document_id as "documentId", t.page_start as "pageStart", t.page_end as "pageEnd"
        from topics t where t.course_id = ${exam.courseId} and not t.archived and ${topicVisible(user.id)}
          ${exam.topicIds?.length ? sql`and t.id in ${exam.topicIds}` : sql``}
        order by t.position`);
      topics = r.rows;
    }
    let hits: Hit[] = [];
    if (topics.length) {
      // Cover the scope: a couple of excerpts from each topic (programme-only topics add none).
      for (const t of topics.slice(0, 12))
        if (t.documentId) hits.push(...(await spreadChunks(t.documentId, [t.pageStart ?? 1, t.pageEnd ?? 9999], 2)));
      if (hits.length < 4) hits = [...hits, ...(await sampleChunks(user.id, courseId, 8))];
    } else hits = await scopedMaterial(user.id, courseId, scope, topic, 10);

    const topicList = topics.map((t) => `- ${t.title}`).join("\n");
    const out = await generate({
      schema: QuizSchema,
      meta: { userId: user.id, kind: "quiz" },
      system:
        `Escreves um simulado de frequência da licenciatura em Enfermagem. Escolha múltipla: exatamente uma resposta certa, sustentada pelos excertos; mistura conhecimento e aplicação (mini-situações clínicas); evita 'todas/nenhuma das anteriores'. ${MCQ_RULES} Perguntas de desenvolvimento: como numa frequência escrita, com resposta-modelo e pontos-chave. Espalha as perguntas por todos os tópicos pedidos, uma ideia diferente por pergunta.`,
      prompt: `${hits.length ? `Excertos:\n\n${excerptBlock(hits)}\n\n` : ""}${topicList ? `Âmbito (tópicos da frequência):\n${topicList}\n\nSe um tópico não tiver excertos, usa conhecimento consolidado de licenciatura.\n\n` : ""}Cria ${n + 2} perguntas${topic ? ` sobre: ${topic}` : ""}: ${n - open + 2} de escolha múltipla e ${open} de desenvolvimento.`,
    });
    const byTitle = new Map(topics.map((t) => [t.title.toLowerCase(), t.id]));
    // Two spare MCQs are asked for, so guessable ones can be dropped without coming up short.
    const valid = out.questions.filter((q) => (q.type === "open" ? q.keyPoints.length > 0 : q.options.length === 4 && q.correct >= 0 && q.correct < 4));
    let spare = Math.max(0, valid.length - n);
    const fair = valid.filter((q) => q.type === "open" || !mcqGivesAway(q.options, q.correct) || spare-- <= 0);
    const questions: QuizQuestion[] = fair
      .slice(0, n)
      .map((q) => ({
        type: q.type,
        question: q.question,
        ...(q.type === "open" ? { options: [], correct: -1 } : shuffleOptions(q.options, q.correct)),
        explanation: q.type === "open" ? "" : q.explanation,
        modelAnswer: q.type === "open" ? q.explanation : undefined,
        keyPoints: q.type === "open" ? q.keyPoints : undefined,
        topicId: byTitle.get(q.topic.toLowerCase()) ?? null,
        chunkId: hitFromRef(hits, q.source)?.id ?? null,
      }));
    if (questions.length === 0) throw new Error("Não consegui gerar perguntas válidas. Tenta outro tema.");
    const label = examId && topics.length ? `Simulado · ${topics.length} tópicos` : topic || null;
    const [quiz] = await db
      .insert(schema.quizzes)
      .values({ userId: user.id, courseId, topic: label, questions, examId: examId || null, durationLimit: limit || null })
      .returning();
    await logEvent(user.id, "quiz.created", { questions: questions.length, fromExam: !!examId });
    id = quiz.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/simulados/${id}`);
}

const OpenGradeSchema = z.object({
  verdict: z.enum(["certo", "parcial", "errado"]),
  covered: z.array(z.string()),
  missing: z.array(z.string()),
  feedback: z.string().describe("1-2 frases: o que ficou bem e o que acrescentar. Sem perguntas."),
});

/** Grades a simulado. Wrong answers join the spaced review queue and feed topic progress, like sessions. */
export async function submitQuiz(id: string, answers: (number | string)[], durationSec: number) {
  const user = await requireUser();
  const [quiz] = await db
    .select()
    .from(schema.quizzes)
    .where(and(eq(schema.quizzes.id, id), eq(schema.quizzes.userId, user.id)));
  if (!quiz || quiz.submittedAt) return;
  const p = persona(user.persona);
  const openGrades: Record<number, OpenGrade> = {};
  let score = 0;
  for (const [i, q] of quiz.questions.entries()) {
    const a = answers[i];
    let ok = false;
    if (q.type === "open") {
      const text = typeof a === "string" ? a.trim().slice(0, 3000) : "";
      if (text.length >= 8) {
        try {
          const g = await generate({
            schema: OpenGradeSchema,
            effort: "low",
            meta: { userId: user.id, kind: "grade" },
            system: `Corriges respostas de desenvolvimento de uma frequência de Enfermagem como um docente justo. Aceita as palavras do aluno; conta o conteúdo. Avalia só o que a pergunta pede. "certo" se responde ao pedido sem erros; "parcial" se cobre pelo menos metade; "errado" caso contrário ou com erro clínico. ${p.voice} O feedback é uma afirmação: nunca faças perguntas, o aluno não tem onde responder.`,
            prompt: `Pergunta: ${q.question}\nPontos-chave: ${(q.keyPoints ?? []).join(" | ")}\nResposta-modelo: ${q.modelAnswer ?? ""}\n\nResposta do aluno:\n${text}`,
          });
          openGrades[i] = g;
          ok = g.verdict === "certo";
          if (g.verdict === "parcial") score += 0.5;
        } catch {
          openGrades[i] = { error: "Não consegui corrigir esta resposta. Não conta para a nota." };
          continue;
        }
      } else openGrades[i] = { verdict: "errado", covered: [], missing: q.keyPoints ?? [], feedback: "Sem resposta." };
    } else ok = a === q.correct;
    if (ok) score++;

    const item: SessionItem =
      q.type === "open"
        ? { type: "recall", prompt: q.question, modelAnswer: q.modelAnswer ?? "", keyPoints: q.keyPoints ?? [], source: null, topicId: q.topicId ?? undefined }
        : { type: "mcq", question: q.question, options: q.options, correct: q.correct, explanation: q.explanation, source: null, topicId: q.topicId ?? undefined };
    if (!ok) await db.insert(schema.reviewItems).values({ userId: user.id, topicId: q.topicId ?? null, label: q.question.slice(0, 80), item, dueAt: new Date(Date.now() + DAY) });
    if (q.topicId) await bumpTopic(user.id, q.topicId, ok);
  }
  const graded = quiz.questions.length - Object.values(openGrades).filter((g) => "error" in g).length;
  await db
    .update(schema.quizzes)
    .set({ answers: answers as number[], score, durationSec: Math.round(durationSec), submittedAt: new Date(), openGrades })
    .where(eq(schema.quizzes.id, id));
  await logActivity(user.id, "quiz");
  revalidatePath(`/simulados/${id}`);
  return { score, graded };
}

async function bumpTopic(userId: string, topicId: string, ok: boolean) {
  await db
    .insert(schema.topicProgress)
    .values({ userId, topicId, correct: ok ? 1 : 0, total: 1 })
    .onConflictDoUpdate({
      target: [schema.topicProgress.userId, schema.topicProgress.topicId],
      set: {
        correct: sql`${schema.topicProgress.correct} + ${ok ? 1 : 0}`,
        total: sql`${schema.topicProgress.total} + 1`,
        updatedAt: new Date(),
      },
    });
}

// ---------- cálculos ----------

export async function recordCalc(kind: string, correct: boolean) {
  const user = await requireUser();
  await db.insert(schema.calcAttempts).values({ userId: user.id, kind, correct });
  await logActivity(user.id, "calc");
  return 0;
}

// ---------- casos clínicos ----------

const ScenarioSchema = z.object({
  title: z.string().describe("Título curto, ex.: 'Pós-operatório de colecistectomia'"),
  patient: z.string().describe("Identificação fictícia: nome, idade, sexo, motivo de internamento"),
  context: z.string().describe("História e situação atual em 4-6 frases"),
  data: z.array(z.string()).describe("Dados objetivos: sinais vitais, avaliação, escalas, análises, medicação"),
  prompt: z.string().describe("O que se pede ao aluno"),
  sources: z.array(z.string()).describe("Excertos usados, ex.: ['S1','S4']"),
});

export async function createCase(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = String(form.get("courseId"));
  const topic = String(form.get("topic") ?? "").trim();
  let id: string;
  try {
    const hits = await scopedMaterial(user.id, courseId, "", topic, 8);
    const out = await generate({
      schema: ScenarioSchema,
      meta: { userId: user.id, kind: "case" },
      system:
        "Crias casos clínicos fictícios e realistas para treino de alunos de Enfermagem em Portugal (contexto SNS: serviço de internamento, urgência ou cuidados de saúde primários). O caso tem de poder ser resolvido com o conteúdo dos excertos. Não reveles diagnósticos de enfermagem nem intervenções no enunciado.",
      prompt: `Excertos:\n\n${excerptBlock(hits)}\n\nCria um caso${topic ? ` sobre: ${topic}` : ""}. O pedido ao aluno deve ser: identificar os diagnósticos de enfermagem prioritários (linguagem CIPE), as intervenções e como avaliar os resultados.`,
    });
    const scenario: CaseScenario = {
      ...out,
      chunkIds: out.sources.map((s) => hitFromRef(hits, s)?.id).filter((x): x is string => Boolean(x)),
    };
    const [row] = await db.insert(schema.clinicalCases).values({ userId: user.id, courseId, scenario }).returning();
    id = row.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/casos/${id}`);
}

const FeedbackSchema = z.object({
  score: z.number().int().describe("Nota global 0-20"),
  criteria: z.array(z.object({ name: z.string(), score: z.number().int().describe("0-5"), comment: z.string() })),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()).describe("O que faltou ou está errado, concreto e acionável"),
  modelAnswer: z.string().describe("Resposta-modelo: diagnósticos CIPE, intervenções, avaliação. Pode usar listas markdown."),
  sources: z.array(z.object({ ref: z.string().describe("ex.: S2"), quote: z.string().describe("Frase curta do excerto") })),
});

export async function submitCase(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(form.get("id"));
  const answer = String(form.get("answer") ?? "").trim();
  if (answer.length < 40) return { error: "Escreve uma resposta mais completa antes de pedir correção." };
  const [row] = await db
    .select()
    .from(schema.clinicalCases)
    .where(and(eq(schema.clinicalCases.id, id), eq(schema.clinicalCases.userId, user.id)));
  if (!row) return { error: "Caso não encontrado." };
  try {
    const s = row.scenario;
    const hits = await retrieve(user.id, row.courseId, `${s.title}. ${s.context}`, 8);
    const out = await generate({
      schema: FeedbackSchema,
      effort: "high",
      meta: { userId: user.id, kind: "case-grade" },
      system:
        "És um docente de Enfermagem a corrigir a resposta de um aluno a um caso clínico. Sê exigente mas justo e específico. Critérios: 1) Diagnósticos de enfermagem (pertinência, prioridade, linguagem CIPE); 2) Intervenções (adequadas, fundamentadas, seguras); 3) Avaliação dos resultados; 4) Segurança do doente. Fundamenta nos excertos; se algo não estiver nos excertos, podes usar conhecimento consolidado mas não inventes fontes.",
      prompt: `CASO: ${s.title}\n${s.patient}\n${s.context}\nDados:\n- ${s.data.join("\n- ")}\nPedido: ${s.prompt}\n\nRESPOSTA DO ALUNO:\n${answer}\n\nExcertos de referência:\n\n${hits.length ? excerptBlock(hits) : "(sem excertos relevantes)"}`,
    });
    const feedback: CaseFeedback = {
      ...out,
      sources: out.sources.flatMap((x) => {
        const h = hitFromRef(hits, x.ref);
        return h ? [toSource(h, x.quote)] : [];
      }),
    };
    await db.update(schema.clinicalCases).set({ answer, feedback }).where(eq(schema.clinicalCases.id, id));
    await logActivity(user.id, "case");
    revalidatePath(`/casos/${id}`);
    return { ok: "Correção pronta." };
  } catch (e) {
    return fail(e);
  }
}

// ---------- ensino clínico ----------

const GuideSchema = z.object({
  title: z.string(),
  found: z.boolean().describe("false se os excertos não cobrem este procedimento"),
  materials: z.array(z.string()),
  steps: z.array(
    z.object({
      step: z.string().describe("Ação concreta, no imperativo"),
      why: z.string().describe("Fundamentação curta"),
      source: z.string().nullable().describe("Excerto que a sustenta, ex.: S1, ou null"),
    }),
  ),
  precautions: z.array(z.string()).describe("Cuidados de segurança, sinais de alerta, registos"),
});

export async function createProcedure(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const courseId = String(form.get("courseId"));
  const query = String(form.get("query") ?? "").trim();
  if (query.length < 3) return { error: "Que procedimento queres preparar?" };
  let id: string;
  try {
    const hits = await scopedMaterial(user.id, courseId, "", query, 10);
    const out = await generate({
      schema: GuideSchema,
      meta: { userId: user.id, kind: "procedure" },
      system:
        "Preparas alunos de Enfermagem para o ensino clínico. Transforma os excertos num guia de procedimento passo a passo: material, preparação do utente, execução, finalização e registos. Cada passo indica o excerto de origem. Se os excertos não cobrirem o procedimento, devolve found=false e listas vazias; não inventes um protocolo.",
      prompt: `Procedimento: ${query}\n\nExcertos:\n\n${excerptBlock(hits)}`,
    });
    const guide: ProcedureGuide = {
      ...out,
      steps: out.steps.map((s) => {
        const h = hitFromRef(hits, s.source);
        return { step: s.step, why: s.why, source: h ? toSource(h) : null };
      }),
    };
    const [row] = await db.insert(schema.procedures).values({ userId: user.id, courseId, query, guide }).returning();
    id = row.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/ensino-clinico/${id}`);
}

// ---------- exames ----------

export async function addExam(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({
      courseId: z.string().uuid("Escolhe a UC."),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
      label: z.string().trim().max(40).default("1.ª frequência"),
      topicIds: z.array(z.string().uuid()).max(200).default([]),
    })
    .safeParse({ ...Object.fromEntries(form), topicIds: form.getAll("topicIds") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!(await canSeeCourse(user.id, parsed.data.courseId))) return { error: "UC inválida." };
  await db.insert(schema.exams).values({
    courseId: parsed.data.courseId,
    date: parsed.data.date,
    label: parsed.data.label || "1.ª frequência",
    topicIds: parsed.data.topicIds.length ? parsed.data.topicIds : null,
    userId: user.id,
  });
  await logEvent(user.id, "plan.exam_added", { topics: parsed.data.topicIds.length });
  revalidatePath("/");
  revalidatePath("/plano");
  return { ok: "Exame adicionado." };
}

export async function setExamScope(examId: string, topicIds: string[]): Promise<FormState> {
  const user = await requireUser();
  const ids = z.array(z.string().uuid()).max(200).parse(topicIds);
  await db
    .update(schema.exams)
    .set({ topicIds: ids.length ? ids : null })
    .where(and(eq(schema.exams.id, examId), eq(schema.exams.userId, user.id)));
  revalidatePath("/");
  revalidatePath("/plano");
  return { ok: "Âmbito guardado." };
}

export async function deleteExam(id: string) {
  const user = await requireUser();
  await db.delete(schema.exams).where(and(eq(schema.exams.id, id), eq(schema.exams.userId, user.id)));
  revalidatePath("/");
  revalidatePath("/plano");
}

/** Topics of a UC (for the exam scope picker), grouped by chapter/document. */
export async function listTopics(courseId: string) {
  const user = await requireUser();
  if (!(await canSeeCourse(user.id, courseId))) return [];
  const r = await db.execute<{ id: string; title: string; group: string } & Record<string, unknown>>(sql`
    select t.id, t.title, coalesce(t.unit_title, d.title, 'Programa oficial') as "group"
    from topics t left join documents d on d.id = t.document_id
    where t.course_id = ${courseId} and not t.archived and ${topicVisible(user.id)}
    order by (t.source = 'programa'), d.created_at nulls last, t.position`);
  return r.rows;
}

// ---------- sessões (ciclo principal) ----------

const ResponseSchema: z.ZodType<Response> = z.union([
  z.object({ kind: z.literal("value"), value: z.string().max(200) }),
  z.object({ kind: z.literal("choice"), value: z.number().int() }),
  z.object({ kind: z.literal("order"), value: z.array(z.number().int()).max(20) }),
  z.object({ kind: z.literal("self"), value: z.boolean() }),
  z.object({ kind: z.literal("recall") }),
  z.null(),
]);

const Done = z.object({
  runId: z.string().uuid(),
  bestCombo: z.number().int().min(0).max(50),
  durationSec: z.number().min(0).max(7200),
  // First attempt at each item of the run, by index. Retries inside the session don't count.
  answers: z.array(z.object({ ix: z.number().int().min(0).max(60), response: ResponseSchema })).max(60),
});

type Outcome = { ix: number; item: SessionItem; ok: boolean; partial: boolean };

/**
 * Closes a session. Correctness is decided here from the stored run (objective items re-graded,
 * open answers taken from the grades the server recorded); answers the AI failed to grade don't count.
 */
/** Logs session.started once per run, from the client when the session is on screen. */
export async function sessionStarted(runId: string) {
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(runId)) return;
  const [run] = await db
    .select({ nodeKey: schema.sessionRuns.nodeKey, items: schema.sessionRuns.items, variant: schema.sessionRuns.variant })
    .from(schema.sessionRuns)
    .where(and(eq(schema.sessionRuns.id, runId), eq(schema.sessionRuns.userId, user.id)));
  if (!run) return;
  const seen = await db.execute(sql`select 1 from event_log where user_id = ${user.id} and name = 'session.started' and props->>'runId' = ${runId} limit 1`);
  if (seen.rows.length) return;
  const kind = parseKey(run.nodeKey)?.kind ?? null;
  await logEvent(user.id, "session.started", { runId, kind, items: (run.items as unknown[]).length, variant: run.variant }, "/sessao");
}

export async function completeSession(input: z.infer<typeof Done>) {
  const user = await requireUser();
  const d = Done.parse(input);
  const [run] = await db
    .select()
    .from(schema.sessionRuns)
    .where(and(eq(schema.sessionRuns.id, d.runId), eq(schema.sessionRuns.userId, user.id)));
  if (!run) throw new Error("Sessão desconhecida.");
  const node = parseKey(run.nodeKey);
  if (!node) throw new Error("Sessão desconhecida.");
  const items = run.items as SessionItem[];

  const outcomes: Outcome[] = [];
  const seen = new Set<number>();
  for (const a of d.answers) {
    const item = items[a.ix];
    if (!item || seen.has(a.ix)) continue;
    seen.add(a.ix);
    let ok = gradeItem(item, a.response);
    let partial = false;
    if (ok === null) {
      const g = run.grades[String(a.ix)];
      if (!g || "error" in g) continue; // AI couldn't grade it: not the student's fault, so it doesn't count
      ok = g.verdict === "certo";
      partial = g.verdict === "parcial";
    }
    outcomes.push({ ix: a.ix, item, ok, partial });
  }
  const total = outcomes.length;
  const correct = outcomes.filter((o) => o.ok).length;

  const before = await profile(user.id, user.goal);
  const topicId = node.kind === "topic" ? node.topicId! : null;
  const statBefore = topicId ? (await topicStats(user.id, (await courseOfTopic(topicId)) ?? "")).get(topicId) : undefined;

  if (!run.completedAt) {
    await db.update(schema.sessionRuns).set({ completedAt: new Date() }).where(eq(schema.sessionRuns.id, run.id));
    await db.insert(schema.studySessions).values({
      userId: user.id,
      nodeKey: run.nodeKey,
      total: items.length,
      correct,
      graded: total,
      variant: run.variant,
      bestCombo: d.bestCombo,
      durationSec: Math.round(d.durationSec),
    });
    await db
      .insert(schema.nodeProgress)
      .values({ userId: user.id, nodeKey: run.nodeKey, times: 1 })
      .onConflictDoUpdate({
        target: [schema.nodeProgress.userId, schema.nodeProgress.nodeKey],
        set: { times: sql`${schema.nodeProgress.times} + 1`, updatedAt: new Date() },
      });
    await logActivity(user.id, "session");
    await logEvent(user.id, "session.finished", { runId: run.id, kind: node.kind, correct, graded: total, items: items.length, seconds: Math.round(d.durationSec) }, "/sessao");

    // Spaced repetition across days: first-attempt mistakes (and half-right answers) come back tomorrow.
    for (const o of outcomes) {
      if (o.item.reviewId) {
        const [ri] = await db
          .select()
          .from(schema.reviewItems)
          .where(and(eq(schema.reviewItems.id, o.item.reviewId), eq(schema.reviewItems.userId, user.id)));
        if (!ri) continue;
        const next = review({ ease: ri.ease, intervalDays: ri.intervalDays, reps: ri.reps }, o.ok ? 4 : 1);
        if (o.ok && next.intervalDays >= 21) await db.delete(schema.reviewItems).where(eq(schema.reviewItems.id, ri.id));
        else await db.update(schema.reviewItems).set({ ...next, dueAt: o.ok ? next.dueAt : new Date(Date.now() + DAY) }).where(eq(schema.reviewItems.id, ri.id));
      } else if ((!o.ok || o.partial) && o.item.type !== "card") {
        await db.insert(schema.reviewItems).values({
          userId: user.id,
          topicId: o.item.topicId ?? null,
          label: o.item.label ?? "pergunta",
          item: o.item,
          dueAt: new Date(Date.now() + DAY),
        });
      }
      if (o.item.topicId) await bumpTopic(user.id, o.item.topicId, o.ok);
    }
  }

  const courseId = (await activeCourse())?.id ?? "";
  const done = await doneKeys(user.id);
  const units = node.kind === "calc" ? CALC_UNITS : await courseUnits(courseId, user.id);
  const reviewsLeft = await reviewsDue(user.id);
  const statsAfter = topicId ? await topicStats(user.id, (await courseOfTopic(topicId)) ?? "") : undefined;
  const statAfter = topicId ? statsAfter?.get(topicId) : undefined;
  const next = run.nodeKey === "review" ? null : nextKey(units, done, run.nodeKey);
  const nextNode = next ? parseKey(next) : null;
  if (nextNode?.kind === "topic") after(() => warmTopic(nextNode.topicId, user.persona, user.id));
  // The same topic again next time means a new question set: prepare it too.
  if (topicId) after(() => warmTopic(topicId, user.persona, user.id));
  // No revalidatePath here: it would re-render the session page and open a new run. Home is dynamic anyway.
  return {
    streakBefore: before.streak,
    streakAfter: before.studiedToday ? before.streak : before.streak + 1,
    extended: !before.studiedToday,
    today: await sessionsToday(user.id),
    goal: goalSessions(user.goal),
    next,
    reviewsLeft,
    reviewsAdded: outcomes.filter((o) => (!o.ok || o.partial) && !o.item.reviewId && o.item.type !== "card").length,
    nextTitle: next ? (units.flatMap((u) => u.nodes).find((n) => n.key === next)?.title ?? null) : null,
    total,
    correct,
    ungraded: d.answers.length - total,
    mastery: topicId
      ? {
          before: statBefore?.pct ?? 0,
          after: statAfter?.pct ?? 0,
          solid: statAfter?.solid ?? false,
          // Just became "dominado" in this session, and how many of the course's topics are now.
          newlySolid: !statBefore?.solid && !!statAfter?.solid,
          solidCount: [...(statsAfter?.values() ?? [])].filter((s) => s.solid).length,
        }
      : null,
  };
}

async function courseOfTopic(topicId: string) {
  const [t] = await db.select({ c: schema.topics.courseId }).from(schema.topics).where(eq(schema.topics.id, topicId));
  return t?.c ?? null;
}

// ---------- respostas abertas ----------

const Grade = z.object({
  verdict: z.enum(["certo", "parcial", "errado"]),
  covered: z.array(z.string()).describe("Pontos-chave que a resposta cobre"),
  missing: z.array(z.string()).describe("Pontos-chave em falta ou errados"),
  feedback: z.string().describe("1-2 frases dirigidas ao aluno: o que ficou bem e, se faltou algo, o que acrescentar. Sem perguntas (o aluno não tem onde responder)"),
});

/**
 * Grades an "explica por palavras tuas" answer against the stored item's key points and records
 * the verdict on the run. On AI failure nothing is recorded: the answer is "por corrigir", not wrong.
 */
export async function gradeRecall(input: { runId: string; ix: number; answer: string }): Promise<OpenGrade> {
  const user = await requireUser();
  const [run] = await db
    .select()
    .from(schema.sessionRuns)
    .where(and(eq(schema.sessionRuns.id, input.runId), eq(schema.sessionRuns.userId, user.id)));
  const item = (run?.items as SessionItem[] | undefined)?.[input.ix];
  if (!run || !item || item.type !== "recall") return { error: "Pergunta não encontrada." };
  const answer = input.answer.trim().slice(0, 2000);
  let grade: OpenGrade;
  if (answer.length < 8) grade = { verdict: "errado", covered: [], missing: item.keyPoints, feedback: "Escreve pelo menos uma frase." };
  else {
    const p = persona(user.persona);
    try {
      grade = await generate({
        schema: Grade,
        effort: "low",
        meta: { userId: user.id, kind: "grade" },
        system: `Corriges respostas curtas de alunos de Enfermagem como um docente justo numa frequência. Aceita sinónimos e palavras do aluno; o que conta é o conteúdo. Avalia só o que a pergunta pede: um ponto-chave que a pergunta não pede explicitamente (ex.: um exemplo não pedido) nunca vai para "missing" nem baixa o veredicto; no máximo sugere-o no feedback. "certo" se responde ao que foi pedido sem erros; "parcial" se cobre pelo menos metade; "errado" caso contrário ou se há um erro clínico. ${p.voice} O feedback é uma afirmação: nunca faças perguntas (o aluno não tem onde responder) nem peças o que o aluno já disse.`,
        prompt: `Pergunta: ${item.prompt}\nPontos-chave: ${item.keyPoints.join(" | ")}\nResposta-modelo: ${item.modelAnswer}\n\nResposta do aluno:\n${answer}`,
      });
    } catch (e) {
      return { error: e instanceof Error && /limite/.test(e.message) ? e.message : "Não consegui corrigir agora. Não conta como erro." };
    }
  }
  // First grade wins: retries later in the session don't overwrite the first attempt.
  if (!run.grades[String(input.ix)] && !run.completedAt)
    await db
      .update(schema.sessionRuns)
      .set({ grades: sql`${schema.sessionRuns.grades} || ${JSON.stringify({ [input.ix]: grade })}::jsonb` })
      .where(eq(schema.sessionRuns.id, run.id));
  return grade;
}

// ---------- perfil ----------

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({
      goal: z.coerce.number().int().min(1).max(4),
      color: z.enum(["blue", "pink", "green", "purple", "orange", "yellow"]),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Escolhe uma opção em cada secção." };
  await db.update(schema.users).set(parsed.data).where(eq(schema.users.id, user.id));
  revalidatePath("/", "layout");
  return { ok: "Guardado." };
}

/** Adds an email to accounts created before v4, so they can log in again from another device. */
export async function setEmail(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.id === DEMO_USER_ID) return { error: "O perfil de demo não está associado a um email." };
  const email = Email.safeParse(form.get("email"));
  if (!email.success) return { error: email.error.issues[0].message };
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email.data} and ${schema.users.id} <> ${user.id}`);
  if (taken) return { error: "Esse email já está noutra conta." };
  if (email.data === user.email?.toLowerCase()) return { ok: "Esse já é o teu email." };
  // Unverified until a login link sent to it is opened (see entrar/link); admin rights need a verified email.
  await db.update(schema.users).set({ email: email.data, emailVerifiedAt: null }).where(eq(schema.users.id, user.id));
  await startSession(user.id);
  revalidatePath("/perfil");
  return { ok: "Email guardado. Já podes entrar noutro computador com um link." };
}


// ---------- conta: termos, apagar ----------

/** An existing student accepts the current privacy policy and terms (shown when TERMS_VERSION changes). */
export async function acceptTerms(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (form.get("terms") !== "on") return { error: "Para continuar tens de aceitar a política de privacidade e os termos." };
  await db.update(schema.users).set({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION }).where(eq(schema.users.id, user.id));
  redirect("/");
}

/** Test phase: the student's answer to the click-logging banner (or a change in the profile). */
export async function setClickConsent(choice: "yes" | "no") {
  const user = await requireUser();
  if (choice !== "yes" && choice !== "no") return;
  await db.update(schema.users).set({ clickConsent: choice, clickConsentAt: new Date() }).where(eq(schema.users.id, user.id));
  revalidatePath("/", "layout");
}

/** Deletes the account and everything in it: rows cascade from users; stored originals are removed one by one. */
export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.id === DEMO_USER_ID) return { error: "A conta demo não se apaga." };
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "APAGAR") return { error: "Escreve APAGAR para confirmar." };
  const docs = await db.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.userId, user.id));
  // Feedback keeps no link to the account otherwise (user_id is set null), so it goes too, screenshots included.
  const shots = await db.select({ key: schema.reports.screenshot }).from(schema.reports).where(eq(schema.reports.userId, user.id));
  await db.delete(schema.reports).where(eq(schema.reports.userId, user.id));
  for (const s of shots) if (s.key) await removeFile(s.key).catch((e) => console.error("removeFile", e));
  await db.delete(schema.users).where(eq(schema.users.id, user.id));
  for (const d of docs) await removeOriginal(d.id).catch((e) => console.error("removeOriginal", e));
  await endSession();
  redirect("/entrar?apagada=1");
}
