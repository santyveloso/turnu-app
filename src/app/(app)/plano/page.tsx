import clsx from "clsx";
import { sql } from "drizzle-orm";
import { ArrowRight, BookOpen, CalendarDays, ChevronDown, ListChecks, RotateCcw } from "lucide-react";
import type { PlanItem } from "@/lib/plan";
import Link from "next/link";
import { db } from "@/db";
import { SubjectCard } from "@/components/SubjectCard";
import { PageHeader } from "@/components/ui";
import { topicVisible } from "@/lib/access";
import { listCourses, activeCourse } from "@/lib/courses";
import { goalSessions } from "@/lib/loop";
import { buildPlan } from "@/lib/plan";
import { requireUser } from "@/lib/session";
import { upcomingExams } from "@/lib/stats";
import { Exams } from "../Exams";
import { ScopePicker } from "./ScopePicker";

const STEP: Record<string, string> = { aprender: "Aprender", confirmar: "Confirmar com perguntas novas", reforçar: "Reforçar" };

const count = (n: number) => (n ? `${n} ${n === 1 ? "sessão" : "sessões"}` : "livre");

function PlanLink({ item: i }: { item: PlanItem }) {
  return (
    <Link
      href={i.kind === "simulado" ? `/simulados?exame=${i.examId}` : `/sessao/${encodeURIComponent(i.key)}`}
      className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-edge bg-surface px-3 py-2.5 transition hover:bg-surface-2"
    >
      <span className={clsx("grid size-9 shrink-0 place-items-center rounded-xl border-2 border-edge", i.kind === "review" ? "block-rose" : i.kind === "simulado" ? "block-lavender" : "block-sage")} aria-hidden="true">
        {i.kind === "review" ? <RotateCcw size={17} strokeWidth={1.9} /> : i.kind === "simulado" ? <ListChecks size={17} strokeWidth={1.9} /> : <BookOpen size={17} strokeWidth={1.9} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-extrabold">{i.title}</span>
        <span className="block truncate text-xs font-bold text-ink-3">
          {i.kind === "review" ? `${i.count === 1 ? "1 pergunta" : `${i.count} perguntas`} que erraste antes` : i.kind === "simulado" ? `Véspera da ${i.exam.toLowerCase()}: simulado completo` : `${STEP[i.step]} · ${i.course}`}
        </span>
      </span>
    </Link>
  );
}

export default async function Plano(props: PageProps<"/plano">) {
  const user = await requireUser();
  const prepare = (await props.searchParams).preparar === "1";
  const goal = goalSessions(user.goal);
  const [plan, courses, course, exams] = await Promise.all([buildPlan(user.id, goal, 14), listCourses(), activeCourse(), upcomingExams(user.id)]);

  // All topics per exam UC, for the scope picker.
  const topicsByCourse = new Map<string, { id: string; title: string; group: string }[]>();
  for (const e of plan.exams) {
    if (topicsByCourse.has(e.courseId)) continue;
    const r = await db.execute<{ id: string; title: string; group: string }>(sql`
      select t.id, t.title, coalesce(t.unit_title, d.title, 'Programa oficial') as "group"
      from topics t left join documents d on d.id = t.document_id
      where t.course_id = ${e.courseId} and not t.archived and ${topicVisible(user.id)}
      order by (t.source = 'programa'), d.created_at nulls last, t.position`);
    topicsByCourse.set(e.courseId, r.rows);
  }

  const assessmentList = (
    <section id="avaliacoes" className="scroll-mt-20">
      <Exams key={String(prepare)} exams={exams} courses={courses.map(({ id, name }) => ({ id, name }))} activeId={course?.id ?? ""} startOpen={prepare} />
    </section>
  );

  return (
    <div>
      <PageHeader
        icon={CalendarDays}
        title="Plano"
        sub={`Até às frequências, ao teu ritmo de ${goal} ${goal === 1 ? "sessão" : "sessões"} por dia. Reajusta-se sozinho com os teus resultados.`}
      />
      {plan.exams.length === 0 ? (
        assessmentList
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
            {plan.exams.map((e) => (
              <a key={e.id} href={`#avaliacao-${e.id}`} className="tile flex items-center gap-3 px-4 py-3 lg:hidden">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-edge block-ochre font-display text-lg leading-none font-extrabold">{e.days}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold">{e.days === 0 ? `${e.label} é hoje` : `${e.days === 1 ? "dia" : "dias"} para a ${e.label.toLowerCase()}`}</span>
                  <span className="block truncate text-xs font-bold text-ink-3">{e.solid} de {e.topics.length} tópicos dominados · {e.course}</span>
                </span>
                <ChevronDown size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
              </a>
            ))}
            {plan.exams
              .filter((e) => e.leftOut > 0)
              .map((e) => (
                <div key={e.id} role="status" className="card grid gap-2 border-warn bg-warn/10">
                  <p className="font-extrabold">
                    Não cabe tudo até à {e.label.toLowerCase()} de {e.course}.
                  </p>
                  <p className="text-sm font-semibold text-ink-2">
                    Ao teu ritmo de {goal} {goal === 1 ? "sessão" : "sessões"} por dia, {e.leftOut === 1 ? "fica 1 tópico" : `ficam ${e.leftOut} tópicos`} de fora
                    {e.scoped ? " da matéria que escolheste" : ""}. Escolhe só a matéria que sai ou sobe o ritmo.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a href={`#avaliacao-${e.id}`} className="btn-ghost py-2 text-sm">
                      Escolher a matéria
                    </a>
                    <Link href="/perfil" className="btn-ghost py-2 text-sm">
                      Mudar o ritmo
                    </Link>
                  </div>
                </div>
              ))}
            {plan.days.slice(0, 2).map((d) => (
              <div key={d.date} className={clsx("card grid grid-cols-[minmax(0,1fr)] gap-2", d.today && "block-ochre")}>
                <div className="flex items-baseline justify-between">
                  <span className={clsx("font-study leading-none", d.today ? "text-[1.9rem]" : "text-2xl")}>{d.label}</span>
                  <span className="text-xs font-bold text-ink-3">{count(d.items.length)}</span>
                </div>
                {d.items.length === 0 && <p className="text-sm font-semibold text-ink-3">{d.today ? "Meta de hoje cumprida. Amanhã há mais." : "Nada planeado: revê cartas ou descansa."}</p>}
                {d.items.map((i) => (
                  <PlanLink key={i.kind === "simulado" ? i.examId : i.key} item={i} />
                ))}
              </div>
            ))}
            {plan.days.length > 2 && (
              <section className="panel grid grid-cols-[minmax(0,1fr)] overflow-hidden" aria-labelledby="proximos">
                <h2 id="proximos" className="flex items-baseline justify-between border-b-2 border-edge px-5 py-3">
                  <span className="font-display text-xl font-extrabold">Próximos dias</span>
                  <span className="text-xs font-bold text-ink-3">toca num dia para ver</span>
                </h2>
                {plan.days.slice(2).map((d) => (
                  <details key={d.date} className="group border-b border-dashed border-line last:border-b-0">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-5 py-2.5 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                      <span className="w-32 shrink-0 font-extrabold whitespace-nowrap">{d.label.replace("-feira", "")}</span>
                      <span className="flex shrink-0 gap-1" aria-hidden="true">
                        {d.items.map((i, k) => (
                          <i key={k} className={clsx("size-2.5 rounded-full border-2 border-edge", i.kind === "review" ? "bg-coral" : i.kind === "simulado" ? "bg-brand" : "bg-mint")} />
                        ))}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-3 max-sm:hidden">
                        {d.items.length ? d.items.map((i) => i.title).join(" · ") : "Livre"}
                      </span>
                      <span className="ml-auto shrink-0 text-xs font-bold text-ink-3 sm:hidden">{count(d.items.length)}</span>
                      <ChevronDown size={16} className="shrink-0 text-ink-3 transition group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 px-5 pb-4">
                      {d.items.length === 0 && <p className="text-sm font-semibold text-ink-3">Nada planeado: revê cartas ou descansa.</p>}
                      {d.items.map((i) => (
                        <PlanLink key={i.kind === "simulado" ? i.examId : i.key} item={i} />
                      ))}
                    </div>
                  </details>
                ))}
              </section>
            )}
          </section>

          <aside className="grid h-fit gap-4 lg:sticky lg:top-8">
            {plan.exams.map((e) => (
              <div key={e.id} id={`avaliacao-${e.id}`} className="grid scroll-mt-20 gap-3">
                <SubjectCard
                  name={e.course}
                  id={e.courseId}
                  tag={e.days === 0 ? `${e.label} · hoje` : `${e.label} · ${e.days} ${e.days === 1 ? "dia" : "dias"}`}
                  done={e.solid}
                  total={e.topics.length}
                  rows={[{ label: "Ritmo", value: e.needed <= e.capacity ? `~${e.needed} sessões precisas, tens ${e.capacity}` : `Faltam ~${e.needed - e.capacity} sessões ao teu ritmo` }]}
                >
                  <Link href="/progresso" className="inline-flex items-center gap-1 text-sm font-extrabold text-brand hover:underline">
                    Ver o teu progresso <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </SubjectCard>
                <ScopePicker examId={e.id} topics={topicsByCourse.get(e.courseId) ?? []} selected={e.scoped ? e.topics.map((t) => t.id) : []} />
                <Link href={`/simulados?exame=${e.id}`} className="btn-ghost py-2.5 text-sm">
                  Simulado desta frequência
                </Link>
              </div>
            ))}
            {assessmentList}
          </aside>
        </div>
      )}
    </div>
  );
}
