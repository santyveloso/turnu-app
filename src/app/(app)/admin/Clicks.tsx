import { sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";

type Row = Record<string, unknown>;
const q = async <T extends Row>(query: ReturnType<typeof sql>) => (await db.execute<T>(query)).rows;

const TRACKED = sql.raw(`('page.view','click','click.dead','click.rage','field.focus','field.blur')`);
const TIMELINE_PAGE = 100;

const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;

const LABEL: Record<string, string> = {
  "page.view": "abriu",
  click: "clicou",
  "click.dead": "clique sem efeito",
  "click.rage": "cliques repetidos",
  "field.focus": "entrou no campo",
  "field.blur": "saiu do campo",
};

/** Test-phase click analytics (14 days): consent, pages, dead/rage clicks, never-clicked controls and a timeline per student. */
export async function Clicks({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const who = typeof sp.u === "string" && /^[0-9a-f-]{36}$/.test(sp.u) ? sp.u : null;
  const tp = Math.max(0, Math.floor(Number(sp.cp) || 0));

  const [[consent], pages, trouble, hotspots, controls, clicked, people, timeline] = await Promise.all([
    q<{ yes: number; no: number; unanswered: number }>(sql`
      select count(*) filter (where click_consent = 'yes')::int as yes, count(*) filter (where click_consent = 'no')::int as no,
        count(*) filter (where click_consent is null)::int as unanswered from users`),
    q<{ path: string; views: number; users: number }>(sql`
      select path, count(*)::int as views, count(distinct user_id)::int as users from event_log
      where name = 'page.view' and created_at > now() - interval '14 days' group by path order by views desc limit 12`),
    q<{ path: string; clicks: number; dead: number; rage: number }>(sql`
      select path, count(*) filter (where name = 'click')::int as clicks, count(*) filter (where name = 'click.dead')::int as dead,
        count(*) filter (where name = 'click.rage')::int as rage
      from event_log where name in ('click', 'click.dead', 'click.rage') and created_at > now() - interval '14 days'
      group by path having count(*) filter (where name in ('click.dead', 'click.rage')) > 0
      order by count(*) filter (where name in ('click.dead', 'click.rage')) desc limit 12`),
    q<{ path: string; name: string; el: string; n: number }>(sql`
      select path, name, props->>'el' as el, count(*)::int as n from event_log
      where name in ('click.dead', 'click.rage') and created_at > now() - interval '14 days'
      group by 1, 2, 3 order by n desc limit 10`),
    q<{ path: string; controls: string }>(sql`
      select distinct on (path) path, props->>'controls' as controls from event_log
      where name = 'page.controls' and created_at > now() - interval '14 days' order by path, created_at desc`),
    q<{ path: string; key: string }>(sql`
      select distinct path, concat_ws(' ', props->>'el', props->>'href') as key from event_log
      where name = 'click' and created_at > now() - interval '14 days'`),
    q<{ id: string; name: string; n: number }>(sql`
      select u.id, u.name, count(*)::int as n from event_log e join users u on u.id = e.user_id
      where e.name in ${TRACKED} and e.created_at > now() - interval '14 days' group by u.id, u.name order by n desc limit 30`),
    who
      ? q<{ name: string; path: string | null; el: string | null; href: string | null; ms: number | null; at: string }>(sql`
          select name, path, props->>'el' as el, props->>'href' as href, (props->>'ms')::int as ms,
            to_char(created_at at time zone 'Europe/Lisbon', 'DD/MM HH24:MI:SS') as at
          from event_log where user_id = ${who} and (name in ${TRACKED} or name not like 'page.%')
            and created_at > now() - interval '14 days'
          order by created_at desc limit ${TIMELINE_PAGE} offset ${tp * TIMELINE_PAGE}`)
      : Promise.resolve([]),
  ]);

  const used = new Set(clicked.map((c) => `${c.path} ${c.key}`));
  const never = controls
    .map((p) => ({ path: p.path, list: (p.controls ?? "").split("|").filter((c) => c && !used.has(`${p.path} ${c.trim()}`)) }))
    .filter((p) => p.list.length)
    .slice(0, 10);

  const link = (params: Record<string, string | null>) => {
    const next = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(params)) if (v === null) next.delete(k); else next.set(k, v);
    return `/admin?${next}#cliques`;
  };

  return (
    <section id="cliques" aria-labelledby="cliques-t" className="card grid min-w-0 content-start gap-4 lg:col-span-2">
      <div>
        <h2 id="cliques-t" className="text-lg font-black">
          Cliques (14 dias, fase de testes)
        </h2>
        <p className="text-sm font-bold text-ink-3">
          Consentimento: {consent.yes} aceitaram · {consent.no} recusaram · {consent.unanswered} sem resposta
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <h3 className="text-sm font-black text-ink-2 uppercase">Páginas mais abertas</h3>
          {pages.length === 0 && <p className="text-sm text-ink-3">Ainda nada.</p>}
          {pages.map((p) => (
            <div key={p.path} className="flex justify-between gap-3 text-sm font-bold">
              <span className="truncate">{p.path}</span>
              <span className="shrink-0 tabular-nums">
                {n(p.views, "vez", "vezes")} · {n(p.users, "aluno", "alunos")}
              </span>
            </div>
          ))}
        </div>
        <div className="grid content-start gap-1.5">
          <h3 className="text-sm font-black text-ink-2 uppercase">Cliques sem efeito e repetidos</h3>
          {trouble.length === 0 && <p className="text-sm text-ink-3">Nenhum.</p>}
          {trouble.map((p) => (
            <div key={p.path} className="flex justify-between gap-3 text-sm font-bold">
              <span className="truncate">{p.path}</span>
              <span className="shrink-0 tabular-nums">
                <span className={p.dead ? "text-bad" : ""}>{p.dead} sem efeito</span> · <span className={p.rage ? "text-bad" : ""}>{p.rage} repetidos</span> · {n(p.clicks, "clique", "cliques")}
              </span>
            </div>
          ))}
          {hotspots.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-bold">Onde</summary>
              {hotspots.map((h, i) => (
                <p key={i} className="mt-1 text-ink-2">
                  {h.n}× {LABEL[h.name]} · {h.path} · {h.el}
                </p>
              ))}
            </details>
          )}
        </div>
      </div>

      <div className="grid gap-1.5">
        <h3 className="text-sm font-black text-ink-2 uppercase">Nunca clicados</h3>
        {never.length === 0 && <p className="text-sm text-ink-3">Ainda sem páginas registadas.</p>}
        {never.map((p) => (
          <details key={p.path} className="text-sm">
            <summary className="cursor-pointer font-bold">
              {p.path} <span className="text-ink-3">· {p.list.length}</span>
            </summary>
            <p className="mt-1 text-xs break-words text-ink-2">{p.list.join(" · ")}</p>
          </details>
        ))}
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-black text-ink-2 uppercase">Linha temporal por aluno</h3>
        {people.length === 0 && <p className="text-sm text-ink-3">Ainda ninguém com cliques registados.</p>}
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <Link
              key={p.id}
              href={link({ u: p.id === who ? null : p.id, cp: null })}
              aria-current={p.id === who ? "true" : undefined}
              className={`chip border-2 px-3 py-1 text-sm font-bold ${p.id === who ? "border-brand bg-brand-soft" : "border-line bg-surface"}`}
            >
              {p.name} <span className="text-ink-3 tabular-nums">{p.n}</span>
            </Link>
          ))}
        </div>
        {who && (
          <>
            <ol className="max-h-96 overflow-auto rounded-xl bg-surface-2 p-2 text-xs" aria-label="Linha temporal do aluno">
              {timeline.map((e, i) => (
                <li key={i} className="flex gap-2 py-0.5">
                  <span className="shrink-0 font-bold text-ink-3 tabular-nums">{e.at}</span>
                  <span className="min-w-0 break-words">
                    <span className={`font-black ${e.name.startsWith("click.") ? "text-bad" : ""}`}>{LABEL[e.name] ?? e.name}</span>{" "}
                    <span className="text-ink-2">{e.path}</span> {e.el && <span className="text-ink">{e.el}</span>} {e.href && <span className="text-ink-3">→ {e.href}</span>}
                    {e.ms != null && <span className="text-ink-3"> ({Math.round(e.ms / 1000)} s)</span>}
                  </span>
                </li>
              ))}
            </ol>
            <nav className="flex justify-between text-sm font-bold" aria-label="Páginas da linha temporal">
              {tp > 0 ? <Link href={link({ cp: String(tp - 1) })} className="text-brand hover:underline">← Mais recentes</Link> : <span />}
              {timeline.length === TIMELINE_PAGE ? <Link href={link({ cp: String(tp + 1) })} className="text-brand hover:underline">Mais antigos →</Link> : <span />}
            </nav>
          </>
        )}
      </div>
    </section>
  );
}
