import { and, eq } from "drizzle-orm";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/session";
import { Checklist } from "./Checklist";

export default async function Guia(props: PageProps<"/ensino-clinico/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [row] = await db
    .select()
    .from(schema.procedures)
    .where(and(eq(schema.procedures.id, id), eq(schema.procedures.userId, user.id)));
  if (!row) notFound();
  const g = row.guide;

  return (
    <div className="grid gap-5">
      <Link href="/ensino-clinico" className="flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink">
        <ArrowLeft size={16} /> Ensino clínico
      </Link>
      <h1 className="h1">{g.title || row.query}</h1>

      {!g.found ? (
        <div className="card flex gap-3 border-accent/40 bg-accent-soft">
          <AlertTriangle className="shrink-0 text-accent" />
          <div>
            <p className="font-semibold">Este procedimento não está nos materiais desta UC.</p>
            <p className="mt-1 text-sm text-ink-2">Carrega o protocolo ou a sebenta que o descreve em Materiais. O Turnu não inventa protocolos.</p>
          </div>
        </div>
      ) : (
        <>
          {g.materials.length > 0 && (
            <section className="card">
              <div className="label">Material</div>
              <ul className="grid gap-1 text-[15px] md:grid-cols-2">
                {g.materials.map((m) => (
                  <li key={m} className="flex gap-2">
                    <span className="text-brand">•</span>
                    {m}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Checklist id={row.id} steps={g.steps} />
          {g.precautions.length > 0 && (
            <section className="card border-accent/30">
              <div className="label text-accent">Cuidados e sinais de alerta</div>
              <ul className="grid list-disc gap-1 pl-5 text-[15px]">
                {g.precautions.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <p className="text-xs text-ink-3">Guia de estudo. No serviço, segue sempre o protocolo local e o teu enfermeiro orientador.</p>
    </div>
  );
}
