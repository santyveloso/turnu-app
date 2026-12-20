import clsx from "clsx";
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, Flame } from "lucide-react";
import Link from "next/link";
import { after } from "next/server";
import { Bolus } from "@/components/Mascot";
import { NoCourse, PageHeader } from "@/components/ui";
import { activeCourse } from "@/lib/courses";
import { profile } from "@/lib/game";
import { progress, type Progress } from "@/lib/progress";
import { logActivity, requireUser } from "@/lib/session";
import { Chart } from "./Chart";

const sessionHref = (topicId: string) => `/sessao/${encodeURIComponent(`topic:${topicId}`)}`;
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-PT", { day: "numeric", month: "long", timeZone: "UTC" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function ProgressoPage() {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;
  const [p, game] = await Promise.all([progress(user.id, course.id), profile(user.id, user.goal)]);
  after(() => logActivity(user.id, "progresso"));

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Progresso" sub={`${course.name}: o que já dominas, como tens evoluído e se chegas a tempo da frequência.`} />

      {p.sessions < 3 ? (
        <section className="card grid justify-items-center gap-3 py-10 text-center">
          <Bolus pose="welcome" size={110} />
          <h2 className="h2">Faz {plural(3 - p.sessions, "sessão", "sessões")} e eu mostro-te aqui como estás a evoluir</h2>
          <p className="max-w-[48ch] text-sm font-semibold text-ink-2">
            Cada sessão de 5 minutos conta. Ao fim de umas quantas vês os tópicos que dominas, o teu acerto a subir e se chegas a tempo da frequência.
          </p>
          <Link href="/" className="btn-primary mt-2 px-6">
            Fazer uma sessão <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
          <Headline p={p} streak={game.streak} />
          {/* On phones the chart comes right after the summary; readiness follows it. */}
          {p.readiness && (
            <div className="max-sm:order-3">
              <Readiness r={p.readiness} />
            </div>
          )}

          <section className="card grid gap-4 max-sm:order-2 max-sm:p-4" aria-labelledby="evolucao">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="evolucao" className="h2">Evolução</h2>
              <span className="text-xs font-bold text-ink-3">Últimas 8 semanas · {p.totalTopics} tópicos na cadeira</span>
            </div>
            <Chart weeks={p.weeks} total={p.totalTopics} />
          </section>

          <div className="grid gap-6 max-sm:order-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Chapters p={p} />
            <div className="grid h-fit min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
              {p.weak.length > 0 && <Weak p={p} />}
              <Calendar p={p} />
              {p.calc.length > 0 && <Calc p={p} />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Three numbers. On phones they shrink to one compact row so the chart is on the first screen. */
function Headline({ p, streak }: { p: Progress; streak: number }) {
  const big = "mt-1 flex items-baseline gap-1.5 font-display text-2xl leading-none font-extrabold tabular-nums sm:text-4xl";
  const label = "text-[11px] leading-tight font-extrabold text-ink-2 sm:text-sm";
  const note = "mt-2 text-sm font-bold text-ink-2 max-sm:hidden";
  return (
    <section className="grid grid-cols-3 gap-2 sm:gap-4" aria-label="Resumo">
      <div className="panel block-sage min-w-0 p-3 sm:p-5">
        <div className={label}>
          <span className="sm:hidden">Dominados</span>
          <span className="max-sm:hidden">Tópicos dominados</span>
        </div>
        <div className={big}>
          {p.solid}
          <span className="text-sm text-ink-3 sm:text-xl">
            <span className="sm:hidden">/{p.totalTopics}</span>
            <span className="max-sm:hidden">de {p.totalTopics}</span>
          </span>
        </div>
        <div className="max-sm:hidden">
          <Bar parts={[{ n: p.solid, className: "bg-ok" }]} total={p.totalTopics} />
        </div>
      </div>
      <div className="panel block-sky min-w-0 p-3 sm:p-5">
        <div className={label}>
          <span className="sm:hidden">Acerto</span>
          <span className="max-sm:hidden">Acerto nas últimas 2 semanas</span>
        </div>
        <div className={big}>
          {p.recentPct === null ? "–" : `${p.recentPct}%`}
          {!!p.delta && (
            <span className={clsx("inline-flex items-center text-xs sm:hidden", p.delta > 0 ? "text-ok" : "text-bad")}>
              {p.delta > 0 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />}
              {Math.abs(p.delta)}
            </span>
          )}
        </div>
        <p className={note}>
          {p.delta === null ? (
            p.recentPct === null ? "Sem sessões nas últimas 2 semanas." : "Ainda sem as 2 semanas anteriores para comparar."
          ) : p.delta === 0 ? (
            "Igual às 2 semanas anteriores."
          ) : (
            <span className={clsx("inline-flex items-center gap-1", p.delta > 0 ? "text-ok" : "text-bad")}>
              {p.delta > 0 ? <ArrowUp size={15} aria-hidden="true" /> : <ArrowDown size={15} aria-hidden="true" />}
              {plural(Math.abs(p.delta), "ponto", "pontos")} {p.delta > 0 ? "acima" : "abaixo"} das 2 semanas anteriores
            </span>
          )}
        </p>
      </div>
      <div className="panel block-ochre min-w-0 p-3 sm:p-5">
        <div className={label}>Dias seguidos</div>
        <div className={big}>
          <Flame className="size-5 self-center text-coral sm:size-7" aria-hidden="true" />
          {streak}
        </div>
        <p className={note}>{p.best > streak ? `O teu recorde: ${plural(p.best, "dia", "dias")}.` : streak > 0 ? "É o teu recorde." : "Estuda hoje para começar."}</p>
      </div>
    </section>
  );
}

function Readiness({ r }: { r: NonNullable<Progress["readiness"]> }) {
  const remaining = r.total - r.solid;
  let verdict: React.ReactNode;
  if (remaining === 0) verdict = "Já dominas toda a matéria desta frequência. Agora é rever para não esquecer.";
  else if (r.pace === null) verdict = "Faz mais umas sessões nos próximos dias para eu conseguir estimar se chegas a tempo.";
  else if (!r.eta) verdict = `Nas últimas 3 semanas não dominaste tópicos novos. Para chegar a tudo precisas de ~${r.needed} por semana.`;
  else if (r.eta <= r.date)
    verdict = (
      <>
        Ao teu ritmo (~{r.pace.toLocaleString("pt-PT")} {r.pace === 1 ? "tópico" : "tópicos"} por semana) dominas tudo a <b>{longDate(r.eta)}</b>, antes da frequência.
      </>
    );
  else
    verdict = (
      <>
        Ao teu ritmo (~{r.pace.toLocaleString("pt-PT")} por semana) não chegas a tudo: faltam {plural(remaining, "tópico", "tópicos")}. Precisas de <b>~{r.needed} por semana</b>.
      </>
    );

  return (
    <section className="card grid gap-3" aria-labelledby="pronto">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pronto" className="h2">Pronto para a {r.label}?</h2>
        <span className="chip block-ochre text-[13px]">
          {longDate(r.date)} · {r.daysLeft === 0 ? "hoje" : plural(r.daysLeft, "dia", "dias")}
        </span>
      </div>
      <Bar
        tall
        total={r.total}
        parts={[
          { n: r.solid, className: "bg-ok" },
          { n: r.learning, className: "bg-sun" },
        ]}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-ink-2">
        <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-ok" />{r.solid} dominados</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-sun" />{r.learning} a aprender</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm border border-edge bg-surface" />{remaining - r.learning} por começar</span>
      </div>
      <p className="text-[15px] font-semibold text-ink">{verdict}</p>
    </section>
  );
}

function Chapters({ p }: { p: Progress }) {
  return (
    <section className="card grid h-fit grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="capitulos">
      <h2 id="capitulos" className="h2 mb-1">Capítulos</h2>
      {p.chapters.map((c) => (
        <details key={c.title} className="group border-b border-dashed border-line pb-2 last:border-b-0">
          <summary className="grid cursor-pointer list-none gap-1.5 py-1.5 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-extrabold">{c.title}</span>
              <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-ink-2 tabular-nums">
                {c.solid}/{c.topics.length}
                <ChevronDown size={15} className="transition group-open:rotate-180" aria-hidden="true" />
              </span>
            </span>
            <Bar total={c.topics.length} parts={[{ n: c.solid, className: "bg-ok" }, { n: c.topics.filter((t) => t.stat && !t.stat.solid).length, className: "bg-sun" }]} />
          </summary>
          <ul className="mt-2 grid gap-1">
            {c.topics.map((t) => (
              <li key={t.id}>
                <Link href={sessionHref(t.id)} prefetch={false} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm font-semibold hover:bg-surface-2">
                  <span className="min-w-0">{t.title}</span>
                  <span
                    className={clsx(
                      "shrink-0 rounded-full px-2 py-0.5 text-xs font-extrabold",
                      t.stat?.solid ? "bg-ok-soft text-ok" : t.stat ? (t.stat.pct >= 60 ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad") : "text-ink-3",
                    )}
                  >
                    {t.stat?.solid ? "dominado" : t.stat ? `${t.stat.pct}%` : "por começar"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <p className="mt-1 text-xs font-semibold text-ink-3">Dominado = duas sessões seguidas com 80% ou mais, em dias diferentes e com perguntas diferentes.</p>
    </section>
  );
}

function Weak({ p }: { p: Progress }) {
  return (
    <section className="panel block-clay grid grid-cols-[minmax(0,1fr)] gap-3 p-5" aria-labelledby="falhar">
      <h2 id="falhar" className="h2">Onde estás a falhar</h2>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {p.weak.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-edge bg-surface px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold">{t.title}</span>
              <span className="text-xs font-bold text-bad">{t.stat!.pct}% nas últimas sessões</span>
            </span>
            <Link href={sessionHref(t.id)} prefetch={false} className="btn-ghost min-h-9 shrink-0 px-3 py-1.5 text-xs">
              Rever agora
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Calendar({ p }: { p: Progress }) {
  // One bar per week: how many of its 7 days had study. Weeks before the first study day are dropped.
  const all = Array.from({ length: p.calendar.length / 7 }, (_, i) => {
    const days = p.calendar.slice(i * 7, i * 7 + 7);
    return { start: days[0].day, days: days.filter((d) => d.n > 0).length, current: days.some((d) => d.future) || i === p.calendar.length / 7 - 1 };
  });
  const first = all.findIndex((w) => w.days > 0);
  const weeks = all.slice(Math.max(0, Math.min(first < 0 ? all.length : first, all.length - 4)));
  const past = weeks.filter((w) => !w.current);
  const avg = past.length ? Math.round((past.reduce((n, w) => n + w.days, 0) / past.length) * 10) / 10 : 0;
  const thisWeek = weeks.at(-1)?.days ?? 0;
  const label = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
  return (
    <section className="card grid gap-3" aria-labelledby="calendario">
      <div className="grid gap-0.5">
        <h2 id="calendario" className="h2">Dias de estudo</h2>
        <p className="text-sm font-semibold text-ink-2">
          Estudas em média <b className="text-ink">{avg.toLocaleString("pt-PT")} dias por semana</b>. Esta semana já vais em {thisWeek}.
        </p>
      </div>
      <ol
        className="grid h-28 items-end gap-1.5"
        style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}
        aria-label={`Dias com estudo por semana: ${weeks.map((w) => `semana de ${label(w.start)}, ${w.days}`).join("; ")}.`}
      >
        {weeks.map((w) => (
          <li key={w.start} className="grid h-full grid-rows-[1fr_auto] items-end gap-1 text-center" aria-hidden="true">
            <span className="flex h-full flex-col justify-end">
              <span className="text-[11px] font-extrabold tabular-nums text-ink-2">{w.days}</span>
              <span
                className={clsx("mx-auto w-full max-w-7 rounded-t-[4px] border-2 border-b-0 border-edge", w.current ? "bg-mint" : w.days >= 5 ? "bg-ok" : w.days > 0 ? "bg-mint" : "border-dashed bg-transparent")}
                style={{ height: `${Math.max(w.days, 0.3) * (100 / 7)}%` }}
              />
            </span>
            <span className="truncate border-t-2 border-edge pt-1 text-[10px] font-bold text-ink-3">{w.current ? "esta" : label(w.start)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Calc({ p }: { p: Progress }) {
  return (
    <section className="card grid gap-3" aria-labelledby="calc">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="calc" className="h2">Cálculos</h2>
        <span className="text-xs font-bold text-ink-3">Últimos 60 dias</span>
      </div>
      <ul className="grid gap-2.5">
        {p.calc.map((c) => (
          <li key={c.kind} className="grid gap-1">
            <span className="flex justify-between gap-3 text-sm font-bold">
              <span>{c.label}</span>
              <span className="tabular-nums text-ink-2">
                {c.pct}% · {c.n}
              </span>
            </span>
            <Bar total={100} parts={[{ n: c.pct, className: c.pct >= 80 ? "bg-ok" : c.pct >= 60 ? "bg-sun" : "bg-coral" }]} />
          </li>
        ))}
      </ul>
      <Link href="/calculos" className="text-sm font-extrabold text-brand hover:underline">
        Treinar cálculos
      </Link>
    </section>
  );
}

function Bar({ parts, total, tall }: { parts: { n: number; className: string }[]; total: number; tall?: boolean }) {
  return (
    <div className={clsx("mt-2 flex overflow-hidden rounded-full border-2 border-edge bg-surface", tall ? "h-5" : "h-3")} aria-hidden="true">
      {parts.map((part, i) => {
        if (part.n <= 0 || !total) return null;
        const end = parts.slice(0, i + 1).reduce((s, x) => s + Math.max(x.n, 0), 0);
        return <div key={i} className={clsx(part.className, "h-full border-edge", end < total && "border-r-2")} style={{ width: `${(100 * part.n) / total}%` }} />;
      })}
    </div>
  );
}
