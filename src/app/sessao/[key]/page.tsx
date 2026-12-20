import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { db, schema } from "@/db";
import { canSeeTopic } from "@/lib/access";
import { Mascot } from "@/components/Mascot";
import { activeCourse } from "@/lib/courses";
import { profile } from "@/lib/game";
import { TERMS_VERSION } from "@/lib/legal";
import { buildSession, courseUnits, doneKeys, warmTopic, type SessionItem } from "@/lib/loop";
import { nextKey, parseKey } from "@/lib/path";
import { requireUser } from "@/lib/session";
import { Loader } from "./Loader";
import { Session } from "./Session";

type User = Awaited<ReturnType<typeof requireUser>>;

export default async function SessaoPage(props: PageProps<"/sessao/[key]">) {
  const user = await requireUser();
  if (user.termsVersion !== TERMS_VERSION) redirect("/aceitar");
  const key = decodeURIComponent((await props.params).key);
  const node = parseKey(key);
  if (node?.kind !== "topic") return <Body user={user} sessionKey={key} />;

  // Topic sessions may need the AI: stream a loader that names the topic and the source it will use.
  // Only name the topic in the loader if this student may see it; Body does the full access check.
  const [t] = (await canSeeTopic(user.id, node.topicId!))
    ? await db
        .select({ title: schema.topics.title, documentId: schema.topics.documentId })
        .from(schema.topics)
        .where(eq(schema.topics.id, node.topicId!))
    : [];
  return (
    <Suspense fallback={<Loader title={t?.title} basis={t?.documentId ? "sebenta" : "programa"} color={user.color} />}>
      <Body user={user} sessionKey={key} />
    </Suspense>
  );
}

async function Body({ user, sessionKey: key }: { user: User; sessionKey: string }) {

  let items: SessionItem[] = [];
  let title = "";
  let runId = "";
  let error: string | null = null;
  try {
    const s = await buildSession(user.id, key, user.persona);
    items = s.items;
    title = s.node.title;
    runId = s.runId;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    error = /api[_ ]?key|authentication|OPENAI_API_KEY|401/i.test(msg)
      ? "Para criar perguntas preciso da chave da IA (OPENAI_API_KEY no .env.local). Os cálculos funcionam sem ela."
      : msg || "Não consegui preparar esta sessão.";
  }

  if (error || items.length === 0)
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <div className="card flex max-w-md flex-col items-center gap-3 p-8 text-center">
          <Mascot mood="sad" color={user.color} size={96} />
          <p className="h2">{items.length === 0 && !error ? "Nada para rever agora" : "Ups, esta sessão não arrancou"}</p>
          <p className="font-semibold text-ink-2">{error ?? "Volta mais tarde: as cartas aparecem quando for altura de as rever."}</p>
          <Link href="/" className="btn-primary mt-2">
            Voltar ao caminho
          </Link>
        </div>
      </main>
    );

  // While this session is played, prepare the next topic so "Próxima" opens instantly.
  // (cookies can't be read inside after() in a server component, so resolve the course first)
  const course = parseKey(key)?.kind === "topic" ? await activeCourse() : null;
  if (course)
    after(async () => {
      const done = await doneKeys(user.id);
      done.add(key);
      const next = nextKey(await courseUnits(course.id, user.id), done, key);
      const n = next ? parseKey(next) : null;
      if (n?.kind === "topic") await warmTopic(n.topicId, user.persona, user.id);
    });

  const p = await profile(user.id, user.goal);
  return <Session runId={runId} sessionKey={key} title={title} items={items} color={user.color} week={p.days} />;
}
