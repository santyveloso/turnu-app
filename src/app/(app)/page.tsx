import { ArrowRight, Check, ChevronDown, Flame, Lock } from "lucide-react";
import Link from "next/link";
import { after } from "next/server";
import { CardFan } from "@/components/art/CardFan";
import { StudyScene } from "@/components/art/StudyScene";
import { Bolus } from "@/components/Mascot";
import { NoCourse } from "@/components/ui";
import { activeCourse, listCourses } from "@/lib/courses";
import { profile } from "@/lib/game";
import { courseUnits, doneKeys, goalSessions, warmTopic, reviewedToday, reviewSessionSize, reviewsDue, sessionsToday, topicStats, type TopicStat } from "@/lib/loop";
import { CALC_UNITS, states, type NodeDef, type Unit } from "@/lib/path";
import { buildPlan } from "@/lib/plan";
import { requireUser } from "@/lib/session";
import { upcomingExams } from "@/lib/stats";
import { newConversation } from "@/app/actions";
import { Exams } from "./Exams";
import { TutorAsk } from "./TutorAsk";
import styles from "./focus.module.css";

const sessionHref = (key: string) => `/sessao/${encodeURIComponent(key)}`;

export default async function Hoje(props: PageProps<"/">) {
  const user = await requireUser();
  const [sp, course] = await Promise.all([props.searchParams, activeCourse()]);
  if (!course) return <NoCourse />;
  const calculations = sp.trilho === "calculos";

  const goal = goalSessions(user.goal);
  const [done, ucUnits, exams, due, courses, mastery, plan, today, reviewed, reviewSize, p] = await Promise.all([
    doneKeys(user.id),
    courseUnits(course.id, user.id),
    upcomingExams(user.id),
    reviewsDue(user.id),
    listCourses(),
    topicStats(user.id, course.id),
    buildPlan(user.id, goal, 1),
    sessionsToday(user.id),
    reviewedToday(user.id),
    reviewSessionSize(user.id),
    profile(user.id, user.goal),
  ]);
  const units = calculations ? CALC_UNITS : ucUnits;
  // Same numbers as the Progresso page: the course's topics and how many are "dominado".
  const topicKeys = ucUnits.flatMap((unit) => unit.nodes).filter((node) => node.key.startsWith("topic:"));
  const mastered = { solid: topicKeys.filter((node) => mastery.get(node.key.slice(6))?.solid).length, total: topicKeys.length };
  const nodes = units.flatMap((unit) => unit.nodes);
  const progression = states(units, done);
  const exam = plan.exams.find((item) => item.courseId === course.id);
  const plannedItem = plan.days[0]?.items.find((item) => item.kind === "topic" && nodes.some((node) => node.key === item.key));
  const planned = plannedItem?.kind === "topic" ? plannedItem : undefined;
  const mockExam = plan.days[0]?.items.find((item) => item.kind === "simulado" && item.examId === exam?.id);
  const next = planned ?? nodes.find((node) => progression.get(node.key) === "current");

  const nextStat = planned ? mastery.get(planned.topicId) : undefined;
  const prepare = exam
    ? { href: `/plano#avaliacao-${exam.id}`, label: exam.scoped ? "Ver plano" : "Definir a matéria" }
    : { href: "/plano?preparar=1#avaliacoes", label: "Preparar frequência" };
  // A review session is capped, so promise that size, not the whole backlog.
  const reviewMinutes = Math.max(2, Math.round(reviewSize * 0.6));
  const backlog = due > reviewSize ? ` Tens ${due} à espera, de todas as cadeiras: vão saindo aos poucos.` : "";
  const review = {
    title: "Rever os teus erros",
    reason: `${reviewSize === 1 ? "1 pergunta" : `${reviewSize} perguntas`} que erraste antes, ~${reviewMinutes} min.${backlog}`,
    href: sessionHref("review"),
    label: "Começar revisão",
  };
  let recommendation = { title: "Carrega a primeira sebenta", reason: "A partir daí, o Turnu pode criar sessões para esta cadeira.", href: "/materiais", label: "Carregar sebenta" };

  if (calculations && next) {
    recommendation = { title: next.title, reason: "A próxima sessão do percurso de cálculos de medicação.", href: sessionHref(next.key), label: "Começar sessão" };
  } else if (mockExam?.kind === "simulado") {
    recommendation = { title: mockExam.title, reason: "A avaliação é amanhã. Treina com um simulado da matéria.", href: `/simulados?exame=${mockExam.examId}`, label: "Abrir simulados" };
  } else if (due > 0 && (!reviewed || !next)) {
    recommendation = review;
  } else if (next) {
    let reason = "Começa por este tópico para veres o que já sabes.";
    if (nextStat && planned?.step === "reforçar") reason = `Tiveste ${nextStat.pct}% de acertos nas sessões recentes deste tópico.`;
    else if (planned?.step === "confirmar") reason = "Confirma o que aprendeste com um novo conjunto de perguntas.";
    else if (planned) reason = "Este tópico é o próximo no teu plano para a frequência.";
    recommendation = { title: next.title, reason, href: sessionHref(next.key), label: "Começar sessão" };
  } else if (units.length) {
    recommendation = { title: "Voltar à matéria", reason: "Já passaste pelos tópicos deste percurso. Escolhe um para voltar a praticar.", href: "#materia", label: "Ver tópicos" };
  }
  // Generating a topic session takes tens of seconds: start on the main button's session now, after the
  // response, so it's usually ready by the click. Cached sets return at once; a click mid-generation joins it.
  if (next?.topicId && recommendation.href === sessionHref(next.key)) after(() => warmTopic(next.topicId, user.persona, user.id));

  const topicsToReview = nodes.flatMap((node) => {
    const stat = node.topicId ? mastery.get(node.topicId) : undefined;
    return stat && !stat.solid && stat.pct < 80 ? [{ node, pct: stat.pct }] : [];
  }).sort((a, b) => a.pct - b.pct).slice(0, 3);
  const completed = nodes.filter((node) => progression.get(node.key) === "done").length;
  // One list: the first steps of the course plus the topics to reinforce, in course order, weak ones marked.
  const weakKeys = new Set(topicsToReview.map(({ node }) => node.key));
  const preview = calculations ? [] : nodes.filter((node, i) => i < 3 || weakKeys.has(node.key));
  const previewKeys = new Set(preview.map((node) => node.key));
  const remainingUnits = units
    .map((unit) => ({ ...unit, nodes: unit.nodes.filter((node) => !previewKeys.has(node.key)) }))
    .filter((unit) => unit.nodes.length > 0);

  const nodeIndex = new Map(nodes.map((node, i) => [node.key, i]));

  return (
    <div className={styles.desk}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.date}>{new Date().toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Lisbon" })}</p>
          <h1>{calculations ? "Cálculos de medicação" : "Hoje"}</h1>
        </div>
        {calculations ? (
          <Link href="/" className="btn-ghost">Voltar a Hoje</Link>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {p.streak > 0 && (
              <span className="chip block-ochre text-[13px]">
                <Flame size={15} aria-hidden="true" className="text-coral" />
                {p.streak} {p.streak === 1 ? "dia seguido" : "dias seguidos"}
              </span>
            )}
            <span className="chip bg-surface text-[13px] tabular-nums">
              <span className="sr-only">Meta de hoje: </span>
              {Math.min(today, goal)}/{goal} sessões hoje
            </span>
          </div>
        )}
      </header>

      {course.docs > 0 && <TutorAsk action={newConversation.bind(null, course.id)} course={course.name} persona={user.persona} />}

      <section className={`panel ${styles.focus}`} aria-labelledby="next-study">
        <div className={`${styles.content} animate-sheet-rise`}>
          <p className="chip block-lavender text-[13px]">{recommendation === review ? "Revisão" : planned ? "A seguir no plano" : "Foco de hoje"}</p>
          <h2 id="next-study" className={styles.title}>{recommendation.title}</h2>
          <p className={styles.reason}>{recommendation.reason}</p>
          <Link href={recommendation.href} prefetch={false} className="btn-primary min-h-13 px-6 text-base">
            {recommendation.label} <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
        <div className={styles.art} data-tone={recommendation === review ? "review" : undefined} aria-hidden="true">
          <StudyScene tone={recommendation === review ? "review" : undefined} pct={recommendation !== review && recommendation.href === (next && sessionHref(next.key)) ? nextStat?.pct : undefined} />
          <Bolus pose="focus" size={170} className="relative animate-peek" />
        </div>
      </section>

      <div className={calculations ? undefined : styles.studyGrid}>
        <div className="grid min-w-0 content-start gap-5">
          <section id="materia" className={`panel ${styles.material}`} aria-labelledby="course-material">
            <div className={styles.studyHeader}>
              <h2 id="course-material">{calculations ? "Percurso de cálculos" : "Matéria da cadeira"}</h2>
              {nodes.length > 0 && <p>{completed} de {nodes.length}</p>}
            </div>
            {preview.length > 0 && <TopicList nodes={preview} progression={progression} mastery={mastery} index={nodeIndex} weak={weakKeys} />}
            {remainingUnits.length > 0 && (
              <details open={calculations || undefined} className="group">
                <summary className={styles.topicSummary}>
                  {calculations ? "Sessões de cálculo" : "Ver toda a matéria"}
                  <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
                </summary>
                <div className="grid gap-4 pb-2">
                  {remainingUnits.map((unit) => <StudyUnit key={unit.id} unit={unit} progression={progression} mastery={mastery} index={nodeIndex} />)}
                </div>
              </details>
            )}
            {nodes.length === 0 && <p className="py-3 text-sm text-ink-2">Esta cadeira ainda não tem tópicos de estudo.</p>}
          </section>
        </div>
        {!calculations && (
          <aside className="grid min-w-0 content-start gap-4" aria-label="Avaliações e atalhos">
            <section className="panel block-ochre grid justify-items-start gap-1.5 p-5" aria-labelledby="next-assessment">
              <h2 id="next-assessment" className={styles.kicker}>Próxima frequência</h2>
              {exam ? (
                <>
                  <p className={styles.bigNumber}>{exam.days === 0 ? "É hoje" : `${exam.days} ${exam.days === 1 ? "dia" : "dias"}`}</p>
                  <p className="text-sm leading-relaxed text-ink-2">{exam.label}{exam.topics.length > 0 && ` · ${exam.solid} de ${exam.topics.length} tópicos dominados`}</p>
                </>
              ) : (
                <>
                  <p className={styles.bigNumber}>Sem data</p>
                  <p className="text-sm leading-relaxed text-ink-2">Adiciona a data e escolhe a matéria que sai.</p>
                </>
              )}
              <Link href={prepare.href} className={styles.cardLink}>
                {prepare.label} <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </section>
            {mastered.total > 0 && (
              <section className="panel block-sage grid justify-items-start gap-1.5 p-5" aria-labelledby="progress-card">
                <h2 id="progress-card" className={styles.kicker}>Progresso</h2>
                <p className={styles.bigNumber}>
                  {mastered.solid} <span className="text-[0.6em] text-ink-3">de {mastered.total}</span>
                </p>
                <p className="text-sm leading-relaxed text-ink-2">tópicos dominados em {course.name}</p>
                <Link href="/progresso" className={styles.cardLink}>
                  Ver o teu progresso <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </section>
            )}
            {due > 0 && recommendation !== review && (
              <section className="panel block-clay grid justify-items-start gap-1.5 overflow-hidden p-5 pt-0" aria-labelledby="more-review">
                <div className="relative -mx-5 mb-3 h-24 justify-self-stretch border-b-2 border-edge">
                  <CardFan />
                </div>
                <h2 id="more-review" className={styles.kicker}>Revisão</h2>
                <p className="text-sm leading-relaxed text-ink-2">
                  <strong className="text-ink">{reviewed ? "Já reviste hoje." : `${reviewSize} ${reviewSize === 1 ? "pergunta" : "perguntas"} que erraste antes.`}</strong>{" "}
                  {reviewed ? `Ainda tens ${due} à espera, se quiseres.` : `~${reviewMinutes} min.`}
                </p>
                <Link href={review.href} prefetch={false} className={styles.cardLink}>
                  {reviewed ? "Mais uma revisão" : "Rever agora"} <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </section>
            )}
            {exams.length > 0 && (
              <details className="group">
                <summary className={`${styles.topicSummary} px-1`}>
                  Gerir avaliações
                  <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
                </summary>
                <Exams exams={exams} courses={courses.map(({ id, name }) => ({ id, name }))} activeId={course.id} />
              </details>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

type TopicListProps = { nodes: NodeDef[]; progression: Map<string, string>; mastery: Map<string, TopicStat>; index: Map<string, number> };

function StudyUnit({ unit, progression, mastery, index }: Omit<TopicListProps, "nodes"> & { unit: Unit }) {
  return (
    <section>
      <h3 className="px-1 pb-1 text-xs font-extrabold tracking-wide text-ink-3 uppercase">{unit.title}</h3>
      <TopicList nodes={unit.nodes} progression={progression} mastery={mastery} index={index} />
    </section>
  );
}

function TopicList({ nodes, progression, mastery, index, weak }: TopicListProps & { weak?: Set<string> }) {
  return (
    <ul className={styles.topics}>
      {nodes.map((node) => {
        const status = progression.get(node.key);
        const stat = node.topicId ? mastery.get(node.topicId) : undefined;
        const locked = status === "locked" && !node.topicId;
        const isWeak = !!weak?.has(node.key) && status !== "current";
        const label = status === "current" ? "agora" : stat ? (stat.solid ? "dominado" : isWeak ? `${stat.pct}% · reforçar` : `${stat.pct}%`) : status === "done" ? "feito" : null;
        const n = (index.get(node.key) ?? 0) + 1;
        const mark = status === "done" ? <Check size={16} strokeWidth={3} aria-label="Concluído" /> : locked ? <Lock size={14} aria-label="Bloqueado" /> : n;
        return (
          <li key={node.key}>
            {locked ? (
              <span className={styles.topicRow} data-state="locked">
                <span className={styles.step}>{mark}</span>
                <span>{node.title}</span>
              </span>
            ) : (
              <Link href={sessionHref(node.key)} prefetch={false} className={styles.topicRow} data-state={status} data-weak={isWeak || undefined}>
                <span className={styles.step}>{mark}</span>
                <span>{node.title}</span>
                {label && <small>{label}</small>}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
