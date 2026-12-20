import { and, desc, eq } from "drizzle-orm";
import { ArrowRight, ListChecks } from "lucide-react";
import Link from "next/link";
import { db, schema } from "@/db";
import { NoCourse, NoMaterials, PageHeader } from "@/components/ui";
import { activeCourse } from "@/lib/courses";
import { requireUser } from "@/lib/session";
import { upcomingExams } from "@/lib/stats";
import { NewQuiz } from "./NewQuiz";
import { Bolus } from "@/components/Mascot";
import { AiOff } from "@/components/AiOff";

export default async function Simulados(props: PageProps<"/simulados">) {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;
  const sp = await props.searchParams;
  const exams = (await upcomingExams(user.id)).filter((e) => e.courseId === course.id);

  const quizzes = await db
    .select()
    .from(schema.quizzes)
    .where(and(eq(schema.quizzes.userId, user.id), eq(schema.quizzes.courseId, course.id)))
    .orderBy(desc(schema.quizzes.createdAt))
    .limit(20);

  const pending = quizzes.filter((q) => q.score == null);
  const finished = quizzes.filter((q) => q.score != null);

  return (
    <div>
      <PageHeader icon={ListChecks} title="Simulados" sub={`Treina como na frequência de ${course.name}: com tempo, escolha múltipla e desenvolvimento. Os erros entram na tua revisão.`} />
      <AiOff />
      {course.docs === 0 ? (
        <NoMaterials course={course.name} body={`Os simulados saem das tuas sebentas de ${course.name}. Carrega a primeira e preparo perguntas como as da frequência.`} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          <section className="relative overflow-hidden panel rounded-3xl" aria-labelledby="novo-simulado">
            <div className="mesh pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
            <div className="relative grid grid-cols-[minmax(0,1fr)] gap-6 p-5 sm:p-8">
              <div className="flex items-end gap-4">
                <Bolus pose="cheer" size={76} className="animate-peek -mb-1 hidden shrink-0 sm:block" />
                <div className="grid min-w-0 gap-1.5">
                  <p className="chip block-lavender w-fit px-2.5 py-0.5 text-xs">Novo simulado</p>
                  <h2 id="novo-simulado" className="font-study text-[clamp(1.9rem,3.2vw,2.6rem)] leading-none tracking-tight">
                    Faz de conta que é a frequência
                  </h2>
                </div>
              </div>
              <NewQuiz courseId={course.id} exams={exams.map((e) => ({ id: e.id, label: `${e.label} · ${e.days === 1 ? "1 dia" : `${e.days} dias`}` }))} examId={typeof sp.exame === "string" ? sp.exame : ""} />
            </div>
          </section>
          {pending.length > 0 && <QuizList title="Por acabar" quizzes={pending} />}
          {finished.length > 0 && <QuizList title="Feitos" quizzes={finished} />}
        </div>
      )}
    </div>
  );
}

type Quiz = typeof schema.quizzes.$inferSelect;

function QuizList({ title, quizzes }: { title: string; quizzes: Quiz[] }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5" aria-label={title}>
      <h2 className="font-study text-2xl leading-none">{title}</h2>
      {quizzes.map((q) => {
        const pct = q.score != null ? Math.round((100 * q.score) / q.questions.length) : null;
        return (
          <Link key={q.id} href={`/simulados/${q.id}`} className="tile flex min-w-0 items-center gap-4">
            <span
              className={`grid size-12 shrink-0 place-items-center rounded-2xl text-sm font-black tabular-nums ${
                pct == null ? "block-lavender" : pct >= 50 ? "tone-green" : "tone-pink"
              }`}
            >
              {pct == null ? <ListChecks size={19} aria-hidden="true" /> : `${pct}%`}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-extrabold">{q.topic ?? "Matéria geral"}</span>
              <span className="block text-xs text-ink-3">
                {q.questions.length} perguntas · {q.createdAt.toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-extrabold text-brand">
              {pct == null ? "Continuar" : "Rever"} <ArrowRight size={16} aria-hidden="true" />
            </span>
          </Link>
        );
      })}
    </section>
  );
}
