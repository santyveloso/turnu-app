import { and, asc, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { Layers } from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import { db, schema } from "@/db";
import { NoCourse, NoMaterials, PageHeader } from "@/components/ui";
import { docUsable, topicVisible } from "@/lib/access";
import { activeCourse } from "@/lib/courses";
import { requireUser } from "@/lib/session";
import { CardLibrary, DeckTools, Generate, Review } from "./client";

export default async function Cartas(props: PageProps<"/cartas">) {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;
  const sp = await props.searchParams;
  const deckParam = typeof sp.baralho === "string" ? sp.baralho : "";

  const mine = and(eq(schema.flashcards.userId, user.id), eq(schema.flashcards.courseId, course.id));
  const inDeck = deckParam === "sem" ? isNull(schema.flashcards.deckId) : deckParam ? eq(schema.flashcards.deckId, deckParam) : undefined;
  const scoped = inDeck ? and(mine, inDeck) : mine;

  const [decks, due, all, docs, topics] = await Promise.all([
    db
      .select({
        id: schema.decks.id,
        name: schema.decks.name,
        n: sql<number>`(select count(*)::int from flashcards f where f.deck_id = "decks"."id")`,
      })
      .from(schema.decks)
      .where(and(eq(schema.decks.userId, user.id), eq(schema.decks.courseId, course.id)))
      .orderBy(asc(schema.decks.name)),
    db
      .select({
        id: schema.flashcards.id,
        front: schema.flashcards.front,
        back: schema.flashcards.back,
        title: schema.documents.title,
        page: schema.chunks.page,
      })
      .from(schema.flashcards)
      .leftJoin(schema.chunks, eq(schema.chunks.id, schema.flashcards.chunkId))
      .leftJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
      .where(and(scoped, lte(schema.flashcards.dueAt, new Date())))
      .orderBy(asc(schema.flashcards.dueAt))
      .limit(40),
    db
      .select({ id: schema.flashcards.id, front: schema.flashcards.front, back: schema.flashcards.back, deckId: schema.flashcards.deckId, dueAt: schema.flashcards.dueAt })
      .from(schema.flashcards)
      .where(scoped)
      .orderBy(desc(schema.flashcards.createdAt))
      .limit(400),
    db.execute<{ id: string; title: string }>(sql`
      select d.id, d.title from documents d where d.course_id = ${course.id} and d.status = 'ready' and ${docUsable(user.id)} order by d.created_at`),
    db.execute<{ id: string; title: string }>(sql`
      select t.id, t.title from topics t where t.course_id = ${course.id} and not t.archived and ${topicVisible(user.id)} order by (t.source = 'programa'), t.position`),
  ]);
  const deckName = decks.find((d) => d.id === deckParam)?.name ?? (deckParam === "sem" ? "Sem baralho" : null);

  return (
    <div className="grid gap-8">
      <PageHeader icon={Layers} title="Cartas" sub={`${course.name} · ${due.length} para rever agora · ${all.length} ${deckName ? `em "${deckName}"` : "no total"}`} />
      <div className="flex flex-wrap items-center gap-2">
        <DeckLink href="/cartas" on={!deckParam} label="Todas" />
        {decks.map((d) => (
          <DeckLink key={d.id} href={`/cartas?baralho=${d.id}`} on={deckParam === d.id} label={`${d.name} · ${d.n}`} />
        ))}
        <DeckLink href="/cartas?baralho=sem" on={deckParam === "sem"} label="Sem baralho" />
        <DeckTools courseId={course.id} deck={decks.find((d) => d.id === deckParam) ?? null} exportHref={`/api/cartas/export?uc=${course.id}&baralho=${deckParam || "todos"}`} />
      </div>
      {course.docs === 0 && all.length === 0 ? (
        <NoMaterials course={course.name} body={`As cartas nascem das tuas sebentas de ${course.name}. Carrega a primeira e faço-te um baralho para rever.`} />
      ) : (
        <>
          <Review cards={due} key={due.map((c) => c.id).join()} />
          {course.docs > 0 && (
            <Generate courseId={course.id} decks={decks} docs={docs.rows} topics={topics.rows} defaultDeck={decks.some((d) => d.id === deckParam) ? deckParam : ""} />
          )}
          <CardLibrary cards={all.map((c) => ({ ...c, due: c.dueAt <= new Date() }))} decks={decks} courseId={course.id} />
        </>
      )}
    </div>
  );
}

function DeckLink({ href, on, label }: { href: string; on: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={clsx("chip px-3.5 py-1.5", on ? "block-rose shadow-[0_3px_0_var(--edge)]" : "bg-surface text-ink-2 hover:text-ink")}
    >
      {label}
    </Link>
  );
}
