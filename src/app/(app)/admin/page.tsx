import { sql } from "drizzle-orm";
import { Shield } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { db } from "@/db";
import { PageHeader } from "@/components/ui";
import { pruneLogs } from "@/lib/events";
import { isAdmin, requireUser } from "@/lib/session";
import { ResolveButton } from "./ResolveButton";
import { TEST_PHASE } from "@/lib/testphase";
import { Clicks } from "./Clicks";

type Row = Record<string, unknown>;
const q = async <T extends Row>(query: ReturnType<typeof sql>) => (await db.execute<T>(query)).rows;

const FEEDBACK_PAGE = 8;
const ERRORS_PAGE = 15;
const page = (v: string | string[] | undefined) => Math.max(0, Math.floor(Number(Array.isArray(v) ? v[0] : v) || 0));
const lisbon = (col: string) => sql.raw(`to_char(${col} at time zone 'Europe/Lisbon', 'DD/MM HH24:MI')`);

type TimelineEvent = { name: string; props: Record<string, unknown>; path: string | null; at: string };

/** Admin dashboard: usage, retention, feedback, server errors, activity funnel and AI use. */
export default async function Admin(props: PageProps<"/admin">) {
  const user = await requireUser();
  if (!isAdmin(user)) notFound();
  await pruneLogs();
  const sp = await props.searchParams;
  const fp = page(sp.feedback);
  const ep = page(sp.erros);

  const [[kpi], perUc, ai, aiFails, reports, retention, feedback, [feedbackCount], errors, [errorCount], daily, [funnel]] = await Promise.all([
    q<{ users: number; withEmail: number; active7: number; active1: number; sessions7: number; docs: number }>(sql`
      select (select count(*)::int from users) as users,
        (select count(*)::int from users where email is not null) as "withEmail",
        (select count(distinct user_id)::int from study_sessions where created_at > now() - interval '7 days') as active7,
        (select count(distinct user_id)::int from study_sessions where created_at > now() - interval '1 day') as active1,
        (select count(*)::int from study_sessions where created_at > now() - interval '7 days') as sessions7,
        (select count(*)::int from documents) as docs`),
    q<{ name: string; sessions: number; students: number; acc: number | null }>(sql`
      select c.name, count(s.*)::int as sessions, count(distinct s.user_id)::int as students,
        round(100.0 * sum(s.correct) / nullif(sum(coalesce(s.graded, s.total)), 0))::int as acc
      from study_sessions s join topics t on 'topic:' || t.id = s.node_key join courses c on c.id = t.course_id
      where s.created_at > now() - interval '30 days'
      group by c.name order by sessions desc limit 15`),
    q<{ kind: string; provider: string; calls: number; fails: number; ms: number; users: number }>(sql`
      select kind, provider, count(*)::int as calls, count(*) filter (where not ok)::int as fails,
        round(avg(ms) filter (where ok))::int as ms, count(distinct user_id)::int as users
      from ai_calls where created_at > now() - interval '7 days' group by kind, provider order by calls desc`),
    q<{ kind: string; error: string; at: string }>(sql`
      select kind, error, ${lisbon("created_at")} as at
      from ai_calls where not ok order by created_at desc limit 10`),
    q<{ id: string; kind: string; reason: string; note: string | null; context: Record<string, unknown>; at: string; who: string | null }>(sql`
      select r.id, r.kind, r.reason, r.note, r.context, ${lisbon("r.created_at")} as at, u.name as who
      from reports r left join users u on u.id = r.user_id
      where not r.resolved and r.kind <> 'feedback' order by r.created_at desc limit 40`),
    // Of students who studied in a given week, how many came back the week after.
    q<{ week: string; students: number; back: number }>(sql`
      with w as (select distinct user_id, date_trunc('week', created_at)::date as wk from study_sessions)
      select to_char(a.wk, 'DD/MM') as week, count(*)::int as students,
        count(b.user_id)::int as back
      from w a left join w b on b.user_id = a.user_id and b.wk = a.wk + 7
      group by a.wk order by a.wk desc limit 6`),
    q<{ id: string; reason: string; note: string | null; screenshot: string | null; context: Record<string, unknown>; resolved: boolean; at: string; who: string | null }>(sql`
      select r.id, r.reason, r.note, r.screenshot, r.context, r.resolved, ${lisbon("r.created_at")} as at, u.name as who
      from reports r left join users u on u.id = r.user_id
      where r.kind = 'feedback' order by r.resolved, r.created_at desc
      limit ${FEEDBACK_PAGE} offset ${fp * FEEDBACK_PAGE}`),
    q<{ n: number; open: number }>(sql`select count(*)::int as n, count(*) filter (where not resolved)::int as open from reports where kind = 'feedback'`),
    q<{ id: number; method: string | null; route: string | null; kind: string | null; message: string; stack: string | null; at: string; who: string | null }>(sql`
      select e.id, e.method, e.route, e.kind, e.message, e.stack, ${lisbon("e.created_at")} as at, u.name as who
      from app_errors e left join users u on u.id = e.user_id
      order by e.created_at desc limit ${ERRORS_PAGE} offset ${ep * ERRORS_PAGE}`),
    q<{ n: number; day: number }>(sql`select count(*)::int as n, count(*) filter (where created_at > now() - interval '1 day')::int as day from app_errors`),
    q<{ day: string; events: number; users: number; tutor: number; sessions: number; uploads: number }>(sql`
      select to_char(d, 'DD/MM') as day,
        count(e.id)::int as events, count(distinct e.user_id)::int as users,
        count(e.id) filter (where e.name in ('tutor.message_sent', 'tutor.refused'))::int as tutor,
        count(e.id) filter (where e.name = 'session.finished')::int as sessions,
        count(e.id) filter (where e.name = 'doc.uploaded')::int as uploads
      from generate_series((now() at time zone 'Europe/Lisbon')::date - 13, (now() at time zone 'Europe/Lisbon')::date, interval '1 day') d
      left join event_log e on (e.created_at at time zone 'Europe/Lisbon')::date = d::date
      group by d order by d desc`),
    // Funnel from the tables themselves (not the 90-day log), so it covers everyone since the start.
    q<{ entered: number; uploaded: number; studied: number; tutor: number }>(sql`
      select (select count(*)::int from users) as entered,
        (select count(distinct user_id)::int from documents where user_id is not null) as uploaded,
        (select count(distinct user_id)::int from study_sessions) as studied,
        (select count(distinct c.user_id)::int from conversations c where exists (select 1 from messages m where m.conversation_id = c.id and m.role = 'user')) as tutor`),
  ]);

  // Timeline per feedback: the student's last 5 minutes of events, saved with it.
  const timelines = new Map<string, TimelineEvent[]>();
  for (const f of feedback) {
    const saved = (Array.isArray(f.context.events) ? f.context.events : []) as { name: string; props: Record<string, unknown>; path: string | null; at: string }[];
    timelines.set(
      f.id,
      saved.map((e) => ({ ...e, at: new Date(e.at).toLocaleTimeString("pt-PT", { timeZone: "Europe/Lisbon" }) })),
    );
  }

  return (
    <div className="grid gap-8">
      <PageHeader icon={Shield} title="Admin" sub="Uso, retenção, feedback, erros e IA." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat k="Alunos" v={kpi.users} />
        <Stat k="Com email" v={kpi.withEmail} />
        <Stat k="Ativos hoje" v={kpi.active1} />
        <Stat k="Ativos 7 dias" v={kpi.active7} />
        <Stat k="Sessões 7 dias" v={kpi.sessions7} />
        <Stat k="Sebentas" v={kpi.docs} />
      </div>

      <Section title={`Feedback (${feedbackCount.open} por rever de ${feedbackCount.n})`} id="feedback">
        {feedback.length === 0 && <p className="text-sm text-ink-3">Ainda não chegou feedback.</p>}
        {feedback.map((f) => (
          <article key={f.id} className={`grid gap-2 rounded-2xl border-2 p-3 ${f.resolved ? "border-line opacity-60" : "border-edge"}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm font-black">
              <span className="chip bg-surface-2 px-2 py-0.5 text-xs">{f.reason}</span>
              <span className="text-xs font-bold text-ink-3">
                {f.at} · {f.who ?? "conta apagada"} · {String(f.context.route ?? "")} · {String(f.context.viewport ?? "")} · {String(f.context.commit ?? "")}
              </span>
              {!f.resolved && <ResolveButton id={f.id} />}
            </div>
            {f.note && <p className="text-sm whitespace-pre-wrap text-ink">{f.note}</p>}
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              {f.screenshot ? (
                <a href={`/api/admin/captura/${f.id}`} target="_blank" rel="noopener" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, admin-only image */}
                  <img src={`/api/admin/captura/${f.id}`} alt={`Captura enviada com o feedback de ${f.at}`} className="max-h-64 w-full rounded-xl border-2 border-line object-cover object-top" />
                </a>
              ) : (
                <p className="text-xs font-bold text-ink-3">Sem captura.</p>
              )}
              <Timeline events={timelines.get(f.id) ?? []} />
            </div>
            <details className="text-xs">
              <summary className="cursor-pointer font-bold text-ink-3">Navegador</summary>
              <p className="mt-1 break-all text-ink-2">{String(f.context.userAgent ?? "")}</p>
            </details>
          </article>
        ))}
        <Pager param="feedback" page={fp} total={feedbackCount.n} size={FEEDBACK_PAGE} sp={sp} />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        {TEST_PHASE && <Clicks sp={sp} />}
        <Section title="Atividade (14 dias)" id="atividade" wide>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Funnel k="Entraram" v={funnel.entered} of={funnel.entered} />
            <Funnel k="Carregaram sebenta" v={funnel.uploaded} of={funnel.entered} />
            <Funnel k="Fizeram sessão" v={funnel.studied} of={funnel.entered} />
            <Funnel k="Usaram o Tutor" v={funnel.tutor} of={funnel.entered} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="text-xs font-black text-ink-3 uppercase">
                <tr>
                  <th className="py-1 pr-2 font-black">Dia</th>
                  <th className="py-1 pr-2 font-black">Alunos</th>
                  <th className="py-1 pr-2 font-black">Ações</th>
                  <th className="py-1 pr-2 font-black">Sessões</th>
                  <th className="py-1 pr-2 font-black">Tutor</th>
                  <th className="py-1 font-black">Uploads</th>
                </tr>
              </thead>
              <tbody className="font-bold">
                {daily.map((d) => (
                  <tr key={d.day} className={d.events ? "" : "text-ink-3"}>
                    <td className="py-0.5 pr-2">{d.day}</td>
                    <td className="py-0.5 pr-2">{d.users}</td>
                    <td className="py-0.5 pr-2">{d.events}</td>
                    <td className="py-0.5 pr-2">{d.sessions}</td>
                    <td className="py-0.5 pr-2">{d.tutor}</td>
                    <td className="py-0.5">{d.uploads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Uso de IA (7 dias)" id="ia" wide>
          {ai.length === 0 && <p className="text-sm text-ink-3">Sem pedidos à IA.</p>}
          {ai.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="text-xs font-black text-ink-3 uppercase">
                  <tr>
                    <th className="py-1 pr-3 font-black">Tipo</th>
                    <th className="py-1 pr-3 font-black">Fornecedor</th>
                    <th className="py-1 pr-3 font-black">Pedidos</th>
                    <th className="py-1 pr-3 font-black">Falhas</th>
                    <th className="py-1 pr-3 font-black">Tempo médio</th>
                    <th className="py-1 font-black">Alunos</th>
                  </tr>
                </thead>
                <tbody className="font-bold">
                  {ai.map((r) => (
                    <tr key={`${r.kind}-${r.provider}`}>
                      <td className="py-0.5 pr-3">{r.kind}</td>
                      <td className="py-0.5 pr-3 text-ink-2">{r.provider}</td>
                      <td className="py-0.5 pr-3">{r.calls}</td>
                      <td className={`py-0.5 pr-3 ${r.fails ? "text-bad" : ""}`}>{r.fails}</td>
                      <td className="py-0.5 pr-3">{r.ms != null ? `${(r.ms / 1000).toFixed(1)} s` : "—"}</td>
                      <td className="py-0.5">{r.users}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {aiFails.length > 0 && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer font-bold">Últimas falhas</summary>
              {aiFails.map((e, i) => (
                <p key={i} className="mt-1 text-ink-2">
                  {e.at} · {e.kind}: {e.error}
                </p>
              ))}
            </details>
          )}
        </Section>

        <Section title={`Erros do servidor (${errorCount.day} nas últimas 24 h, ${errorCount.n} no total)`} id="erros" wide>
          {errors.length === 0 && <p className="text-sm text-ink-3">Sem erros registados.</p>}
          {errors.map((e) => (
            <details key={e.id} className="rounded-xl border-2 border-line px-3 py-2 text-sm">
              <summary className="cursor-pointer font-bold">
                <span className="text-xs text-ink-3">
                  {e.at} · {e.method} {e.route} · {e.kind} · {e.who ?? "sem sessão"}
                </span>
                <span className="block text-bad">{e.message}</span>
              </summary>
              {e.stack && <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-surface-2 p-2 text-xs whitespace-pre-wrap">{e.stack}</pre>}
            </details>
          ))}
          <Pager param="erros" page={ep} total={errorCount.n} size={ERRORS_PAGE} sp={sp} />
        </Section>

        <Section title="Retenção semanal" id="retencao">
          {retention.length === 0 && <p className="text-sm text-ink-3">Sem dados ainda.</p>}
          {retention.map((r) => (
            <div key={r.week} className="flex justify-between text-sm font-bold">
              <span>Semana de {r.week}</span>
              <span className="tabular-nums">
                {r.students} alunos · {r.back} voltaram na semana seguinte
              </span>
            </div>
          ))}
        </Section>
        <Section title="Por UC (30 dias)" id="ucs">
          {perUc.length === 0 && <p className="text-sm text-ink-3">Sem sessões de matéria ainda.</p>}
          {perUc.map((r) => (
            <div key={r.name} className="flex justify-between gap-3 text-sm font-bold">
              <span className="truncate">{r.name}</span>
              <span className="shrink-0 tabular-nums">
                {r.sessions} sessões · {r.students} alunos · {r.acc ?? "—"}% acertos
              </span>
            </div>
          ))}
        </Section>

        <Section title={`Problemas reportados (${reports.length})`} id="reportes" wide>
          {reports.length === 0 && <p className="text-sm text-ink-3">Nada por rever.</p>}
          {reports.map((r) => (
            <div key={r.id} className="grid gap-1 rounded-2xl border-2 border-line p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm font-black">
                <span className="chip bg-surface-2 px-2 py-0.5 text-xs">{r.kind}</span>
                {r.reason}
                <span className="text-xs font-bold text-ink-3">
                  {r.at} · {r.who ?? "anónimo"}
                </span>
                <ResolveButton id={r.id} />
              </div>
              {r.note && <p className="text-sm text-ink-2">“{r.note}”</p>}
              <details className="text-xs">
                <summary className="cursor-pointer font-bold text-ink-3">Contexto</summary>
                <pre className="mt-1 max-h-60 overflow-auto rounded-xl bg-surface-2 p-2 whitespace-pre-wrap">{JSON.stringify(r.context, null, 2)}</pre>
              </details>
            </div>
          ))}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, id, wide, children }: { title: string; id: string; wide?: boolean; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className={`card grid min-w-0 content-start gap-3 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 id={`${id}-t`} className="text-lg font-black">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** What the student did before sending feedback (actions and, with consent, clicks). */
function Timeline({ events }: { events: TimelineEvent[] }) {
  if (events.length === 0) return <p className="text-xs font-bold text-ink-3">Sem ações registadas nos 5 minutos antes.</p>;
  return (
    <ol className="max-h-64 overflow-auto rounded-xl bg-surface-2 p-2 text-xs" aria-label="Linha temporal antes do feedback">
      {events.map((e, i) => (
        <li key={i} className="flex gap-2 py-0.5">
          <span className="shrink-0 font-bold text-ink-3 tabular-nums">{e.at}</span>
          <span className="min-w-0">
            <span className="font-black">{e.name}</span> <span className="text-ink-2">{e.path ?? ""}</span>{" "}
            <span className="break-all text-ink-3">{describe(e.props)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

const describe = (p: Record<string, unknown>) =>
  Object.entries(p ?? {})
    .filter(([k]) => k !== "runId")
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(" ");

function Pager({ param, page, total, size, sp }: { param: string; page: number; total: number; size: number; sp: Record<string, string | string[] | undefined> }) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  const href = (p: number) => {
    const next = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    next.set(param, String(p));
    return `/admin?${next}#${param}`;
  };
  return (
    <nav className="flex items-center justify-between text-sm font-bold" aria-label="Páginas">
      {page > 0 ? <Link href={href(page - 1)} className="text-brand hover:underline">← Mais recentes</Link> : <span />}
      <span className="text-ink-3 tabular-nums">
        {page + 1} / {pages}
      </span>
      {page + 1 < pages ? <Link href={href(page + 1)} className="text-brand hover:underline">Mais antigos →</Link> : <span />}
    </nav>
  );
}

function Funnel({ k, v, of }: { k: string; v: number; of: number }) {
  return (
    <div className="rounded-xl border-2 border-line p-2.5">
      <div className="text-[11px] leading-tight font-black text-ink-3 uppercase">{k}</div>
      <div className="font-display text-2xl font-black tabular-nums">{v}</div>
      <div className="text-xs font-bold text-ink-3 tabular-nums">{of ? Math.round((100 * v) / of) : 0}%</div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: number | string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-black tracking-wider text-ink-3 uppercase">{k}</div>
      <div className="font-display text-3xl font-black tabular-nums">{v}</div>
    </div>
  );
}
