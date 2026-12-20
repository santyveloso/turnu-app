// Proves one student never reaches another student's sebentas, topics or Tutor conversations.
// Creates two throwaway students (A and B), gives A a sebenta with a made-up phrase, checks B can't reach it
// through search, sampling, topics, the course map, /materiais, /api/docs, /fonte, /tutor, and cleans up.
// Usage: npm run check:isolation   (the HTTP checks run when the app answers on TURNU_CHECK_URL, default http://127.0.0.1:3000)
import { createHash, randomBytes } from "crypto";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { canSeeTopic } from "@/lib/access";
import { ingestDocument } from "@/lib/ingest";
import { courseUnits } from "@/lib/loop";
import { sampleChunks, search } from "@/lib/search";
import { removeOriginal, saveOriginal } from "@/lib/storage";

const BASE = process.env.TURNU_CHECK_URL ?? "http://127.0.0.1:3000";
const MARK = `zefirina-${randomBytes(3).toString("hex")}`;
const TEXT = `Protocolo ${MARK} de hidratação em enfermagem.\n\nO protocolo ${MARK} indica que o enfermeiro avalia o balanço hídrico do doente de 4 em 4 horas, regista as entradas e saídas e vigia sinais de desidratação como mucosas secas e oligúria. Este texto existe só para testar o isolamento entre alunos.`;

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FALHA"} ${what}`);
  if (!ok) failures++;
};

const users: string[] = [];
const docs: string[] = [];
const courses: string[] = [];

async function student(name: string) {
  const [u] = await db.insert(schema.users).values({ name }).returning();
  users.push(u.id);
  const token = randomBytes(32).toString("base64url");
  await db.insert(schema.authSessions).values({
    tokenHash: createHash("sha256").update(token).digest("hex"),
    userId: u.id,
    expiresAt: new Date(Date.now() + 10 * 60_000),
  });
  return { id: u.id, token };
}

async function main() {
  const [course] = await db.insert(schema.courses).values({ name: `UC ${MARK}` }).returning();
  courses.push(course.id);

  const a = await student("Teste isolamento A");
  const b = await student("Teste isolamento B");

  const [doc] = await db
    .insert(schema.documents)
    .values({ courseId: course.id, title: `Sebenta ${MARK}`, fileName: `${MARK}.txt`, userId: a.id, topicsStatus: "done" })
    .returning();
  docs.push(doc.id);
  const bytes = new TextEncoder().encode(TEXT);
  await saveOriginal(doc.id, bytes);
  await db.update(schema.documents).set({ stored: true }).where(eq(schema.documents.id, doc.id));
  await ingestDocument(doc.id, course.id, doc.fileName, bytes);
  const chunkIds = (await db.select({ id: schema.chunks.id }).from(schema.chunks).where(eq(schema.chunks.documentId, doc.id))).map((c) => c.id);
  const [topic] = await db
    .insert(schema.topics)
    .values({ courseId: course.id, documentId: doc.id, title: `Protocolo ${MARK}`, pageStart: 1, pageEnd: 1 })
    .returning();
  const [conv] = await db.insert(schema.conversations).values({ userId: a.id, courseId: course.id, persona: "explicador" }).returning();
  check(chunkIds.length > 0, `A sebenta de A foi lida (${chunkIds.length} excertos)`);

  // A sees it (otherwise the checks on B prove nothing).
  const hitsA = await search(a.id, course.id, `protocolo ${MARK} balanço hídrico`, 8);
  check(hitsA.some((h) => h.documentId === doc.id), "A encontra a própria sebenta na pesquisa");

  // B doesn't, by any path.
  const hitsB = await search(b.id, course.id, `protocolo ${MARK} balanço hídrico`, 8);
  check(!hitsB.some((h) => h.documentId === doc.id), "B não encontra a sebenta de A na pesquisa (Tutor, resumos, simulados)");
  const sampleB = await sampleChunks(b.id, course.id, 500);
  check(!sampleB.some((h) => h.documentId === doc.id), "B não recebe excertos de A nas amostras (sessões, cartas)");
  const sampleScoped = await sampleChunks(b.id, course.id, 50, { documentId: doc.id });
  check(sampleScoped.length === 0, "B não recebe excertos de A mesmo pedindo o documento pelo id");
  check(!(await canSeeTopic(b.id, topic.id)), "B não vê o tópico extraído da sebenta de A");
  const unitsB = await courseUnits(course.id, b.id);
  check(!JSON.stringify(unitsB).includes(topic.id), "O mapa da UC de B não inclui tópicos de A (sessões)");

  // Over HTTP, as each student, when the app is running.
  const up = await fetch(`${BASE}/login`).then((r) => r.ok, () => false);
  if (!up) {
    console.log(`--   ${BASE} não responde: verificações HTTP saltadas`);
  } else {
    const as = (who: { token: string }, path: string, init?: RequestInit) =>
      fetch(`${BASE}${path}`, {
        ...init,
        redirect: "manual",
        headers: { ...init?.headers, cookie: `turnu_session=${who.token}; turnu_uc=${course.id}` },
      });
    const pageA = await as(a, "/materiais"); const htmlA = await pageA.text();
    check(htmlA.includes(MARK), "A vê a sebenta em /materiais");
    const pageB = await (await as(b, "/materiais")).text();
    check(pageB.includes("Juntar mais sebentas") && !pageB.includes(MARK), "B abre /materiais e não vê a sebenta nem os tópicos de A");
    check((await as(a, `/api/docs/${doc.id}`)).status === 200, "A abre o original em /api/docs");
    check((await as(b, `/api/docs/${doc.id}`)).status === 404, "B recebe 404 em /api/docs da sebenta de A");
    check((await as(b, `/fonte/${chunkIds[0]}`)).status === 404, "B recebe 404 em /fonte de um excerto de A");
    // The page streams, so a 404 can arrive with status 200: look at the content instead.
    check((await as(a, `/tutor/${conv.id}`)).status === 200, "A abre a própria conversa do Tutor");
    const convB = await as(b, `/tutor/${conv.id}`);
    const convBody = await convB.text();
    check(convB.status === 404 || (!convBody.includes(conv.id + '"') && /404|não encontr/i.test(convBody)), "B recebe a página de não encontrado na conversa do Tutor de A");
    const post = await as(b, "/api/tutor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: conv.id, message: "Olá" }),
    });
    check(post.status === 404, "B não consegue escrever na conversa do Tutor de A");
  }
}

async function cleanup() {
  for (const id of docs) await removeOriginal(id).catch(() => {});
  if (docs.length) await db.delete(schema.documents).where(inArray(schema.documents.id, docs));
  if (users.length) await db.delete(schema.users).where(inArray(schema.users.id, users));
  if (courses.length) await db.delete(schema.courses).where(inArray(schema.courses.id, courses));
}

try {
  await main();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await cleanup();
  console.log(failures ? `\n${failures} verificação(ões) falharam.` : "\nIsolamento ok: B nunca chega ao que é de A.");
  process.exit(failures ? 1 : 0);
}
