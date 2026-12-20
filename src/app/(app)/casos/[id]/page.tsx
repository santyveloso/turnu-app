import { and, eq } from "drizzle-orm";
import { ArrowLeft, User } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { Md } from "@/components/Md";
import { SourceChip } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { AnswerForm } from "./AnswerForm";

export default async function Caso(props: PageProps<"/casos/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [row] = await db
    .select()
    .from(schema.clinicalCases)
    .where(and(eq(schema.clinicalCases.id, id), eq(schema.clinicalCases.userId, user.id)));
  if (!row) notFound();
  const { scenario: s, feedback: f } = row;

  return (
    <div className="grid gap-5">
      <Link href="/casos" className="flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink">
        <ArrowLeft size={16} /> Casos
      </Link>

      <article className="card grid gap-4 p-6">
        <h1 className="font-display text-2xl font-semibold">{s.title}</h1>
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-2">
          <User size={16} /> {s.patient}
        </p>
        <p className="leading-relaxed">{s.context}</p>
        <div className="rounded-xl bg-surface-2 p-4">
          <div className="label">Dados</div>
          <ul className="grid gap-1 text-[15px]">
            {s.data.map((d) => (
              <li key={d} className="flex gap-2">
                <span className="text-brand">•</span>
                {d}
              </li>
            ))}
          </ul>
        </div>
        <p className="rounded-xl border-l-4 border-brand bg-brand-soft px-4 py-3 font-medium">{s.prompt}</p>
      </article>

      {f ? (
        <>
          <section className="card grid gap-3">
            <div className="label">A tua resposta</div>
            <p className="text-[15px] whitespace-pre-wrap text-ink-2">{row.answer}</p>
          </section>

          <section className="card grid gap-5">
            <div className="flex items-baseline gap-3">
              <span className={`font-display text-5xl font-semibold tabular-nums ${f.score >= 10 ? "text-ok" : "text-bad"}`}>{f.score}</span>
              <span className="text-ink-3">/ 20</span>
            </div>
            <div className="grid gap-2">
              {f.criteria.map((c) => (
                <div key={c.name} className="rounded-xl border border-line p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{c.name}</span>
                    <span className="flex gap-0.5" aria-label={`${c.score} de 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className={`h-2 w-5 rounded-full ${n <= c.score ? "bg-brand" : "bg-surface-2"}`} />
                      ))}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-ink-2">{c.comment}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="label text-ok">Pontos fortes</div>
                <ul className="grid list-disc gap-1 pl-5 text-sm">
                  {f.strengths.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="label text-bad">A melhorar</div>
                <ul className="grid list-disc gap-1 pl-5 text-sm">
                  {f.gaps.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <details className="card" open={f.score < 10}>
            <summary className="cursor-pointer font-semibold text-brand">Ver resposta-modelo</summary>
            <Md className="mt-3">{f.modelAnswer}</Md>
            {f.sources.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {f.sources.map((src, i) => (
                  <SourceChip key={`${src.chunkId}-${i}`} source={src} />
                ))}
              </div>
            )}
          </details>
        </>
      ) : (
        <AnswerForm id={row.id} />
      )}
    </div>
  );
}
