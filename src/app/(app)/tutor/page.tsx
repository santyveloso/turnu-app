import { and, desc, eq, sql } from "drizzle-orm";
import { ArrowUp, FileText, MessageCircle } from "lucide-react";
import Link from "next/link";
import { newConversation } from "@/app/actions";
import { Bolus, MASCOT_NAME } from "@/components/Mascot";
import { db, schema } from "@/db";
import { PersonaPicker } from "@/components/PersonaPicker";
import { NoCourse, NoMaterials, PageHeader } from "@/components/ui";
import { docUsable, topicVisible } from "@/lib/access";
import { activeCourse } from "@/lib/courses";
import { topicStats } from "@/lib/loop";
import { requireUser } from "@/lib/session";
import { AiOff } from "@/components/AiOff";

export default async function Tutor() {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;

  const [convs, docs, topics, stats] = await Promise.all([
    db
      .select()
      .from(schema.conversations)
      .where(and(eq(schema.conversations.userId, user.id), eq(schema.conversations.courseId, course.id)))
      .orderBy(desc(schema.conversations.createdAt))
      .limit(30),
    db.execute<{ id: string; title: string; pages: number }>(sql`
      select d.id, d.title, d.pages from documents d
      where d.course_id = ${course.id} and d.status = 'ready' and ${docUsable(user.id)}
      order by d.created_at`),
    db.execute<{ id: string; title: string }>(sql`
      select t.id, t.title from topics t join documents d on d.id = t.document_id
      where t.course_id = ${course.id} and not t.archived and ${topicVisible(user.id)}
      order by d.created_at, t.position limit 40`),
    topicStats(user.id, course.id),
  ]);

  const start = newConversation.bind(null, course.id);
  if (course.docs === 0)
    return (
      <div>
        <PageHeader icon={MessageCircle} title="Tutor" sub={<>Pergunta-me tudo sobre <strong className="text-ink">{course.name}</strong>. Digo-te sempre a sebenta e a página.</>} />
        <NoMaterials course={course.name} />
      </div>
    );

  // Suggestions come from the student's own topics: the weakest first, then the ones not studied yet.
  const ranked = [...topics.rows].sort((a, b) => rank(stats.get(a.id)) - rank(stats.get(b.id)));
  const suggestions = ranked.slice(0, 3).map((t) => {
    const s = stats.get(t.id);
    const weak = !!s && s.pct < 60;
    return {
      label: t.title,
      weak,
      q: weak ? `Ainda erro em «${t.title}». Explica-me o essencial.` : `Explica-me «${t.title}» como se fosse para a frequência.`,
    };
  });

  return (
    <div>
      <PageHeader icon={MessageCircle} title="Tutor" sub={<>Pergunta-me tudo sobre <strong className="text-ink">{course.name}</strong>. Digo-te sempre a sebenta e a página.</>} />
      <AiOff />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="grid min-w-0 content-start gap-6">
          <div className="relative overflow-hidden panel rounded-3xl">
            <div className="mesh pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
            <div className="relative grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-8">
              <div className="flex items-end gap-4">
                <Bolus pose="focus" size={84} className="animate-peek -mb-1 hidden shrink-0 sm:block" />
                <div className="grid min-w-0 gap-1.5">
                  <p className="chip block-ochre w-fit px-2.5 py-0.5 text-xs">{MASCOT_NAME} diz</p>
                  <h2 className="font-study text-[clamp(1.9rem,3.2vw,2.6rem)] leading-none tracking-tight">O que queres perceber hoje?</h2>
                </div>
              </div>

              <form id="tutor-form" action={start} className="grid min-w-0 gap-3">
                <PersonaPicker initial={user.persona} className="justify-items-start [&>div]:justify-start" />
                <div className="flex min-w-0 items-end gap-2 rounded-2xl border-2 border-edge bg-surface p-2 shadow-[0_3px_0_var(--edge)] focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/20">
                <label htmlFor="tutor-q" className="sr-only">
                  A tua pergunta
                </label>
                <textarea
                  id="tutor-q"
                  name="q"
                  rows={3}
                  required
                  maxLength={2000}
                  placeholder="Ex.: Quando é que uso água e sabão em vez de solução alcoólica?"
                  className="min-h-12 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] leading-relaxed outline-none placeholder:text-ink-3"
                />
                <button className="btn-primary size-12 shrink-0 rounded-xl p-0" aria-label="Perguntar ao tutor">
                  <ArrowUp size={20} />
                </button>
                </div>
              </form>

              {suggestions.length > 0 && (
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
                  <p className="text-xs font-bold tracking-wide text-ink-3 uppercase">Explica-me, da tua matéria</p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((s) => (
                      <span key={s.q} className="min-w-0 max-w-full">
                        <button
                          form="tutor-form"
                          name="suggest"
                          value={s.q}
                          formNoValidate
                          title={s.q}
                          className="flex min-h-11 max-w-full items-center gap-2 rounded-full border-2 border-edge bg-surface px-3.5 py-2 text-left text-sm font-bold text-ink-2 shadow-[0_3px_0_var(--edge)] transition hover:border-brand/50 hover:bg-surface-2 hover:text-ink"
                        >
                          {s.weak && <span className="size-2 shrink-0 rounded-full bg-bad" aria-label="a reforçar" />}
                          <span className="min-w-0 truncate">{s.label}</span>
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {convs.length > 0 && (
            <div className="grid gap-2.5">
              <h2 className="font-study text-2xl leading-none">Conversas</h2>
              {convs.map((c) => (
                <Link key={c.id} href={`/tutor/${c.id}`} className="tile flex min-w-0 items-center gap-3">
                  <MessageCircle size={18} strokeWidth={1.8} aria-hidden="true" className="shrink-0 text-brand" />
                  <span className="min-w-0 flex-1 truncate font-extrabold">{c.title}</span>
                  <span className="shrink-0 text-xs text-ink-3">{c.createdAt.toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside className="card grid h-fit min-w-0 grid-cols-[minmax(0,1fr)] gap-3 xl:sticky xl:top-8">
          <div>
            <h2 className="font-study text-2xl leading-none">O que eu sei</h2>
            <p className="mt-1.5 text-sm text-ink-2">Só respondo com isto. Se não estiver aqui, digo-te.</p>
          </div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {docs.rows.map((d) => (
              <li key={d.id}>
                <a
                  href={`/api/docs/${d.id}`}
                  target="_blank"
                  rel="noopener"
                  className="flex min-w-0 items-center gap-3 rounded-xl border border-line px-3 py-2.5 transition hover:border-brand/50 hover:bg-surface-2"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg block-sky">
                    <FileText size={17} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-extrabold">{d.title}</span>
                    <span className="block text-xs font-bold text-ink-3">{d.pages === 1 ? "1 página" : `${d.pages} páginas`}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <Link href="/materiais" className="text-sm font-extrabold text-brand hover:underline">
            Dar-me mais sebentas
          </Link>
        </aside>
      </div>
    </div>
  );
}

/** Weak topics already tried first (by accuracy), then untouched ones, then the solid ones last. */
function rank(s: { pct: number; solid: boolean } | undefined) {
  if (!s) return 100;
  if (s.solid) return 300;
  return s.pct < 60 ? s.pct : 200 + s.pct;
}
