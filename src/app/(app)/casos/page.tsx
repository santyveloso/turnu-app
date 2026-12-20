import { and, desc, eq } from "drizzle-orm";
import { Stethoscope } from "lucide-react";
import Link from "next/link";
import { createCase } from "@/app/actions";
import { db, schema } from "@/db";
import { GenerateForm } from "@/components/GenerateForm";
import { NoCourse, NoMaterials, PageHeader } from "@/components/ui";
import { activeCourse } from "@/lib/courses";
import { requireUser } from "@/lib/session";

export default async function Casos() {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;

  const cases = await db
    .select()
    .from(schema.clinicalCases)
    .where(and(eq(schema.clinicalCases.userId, user.id), eq(schema.clinicalCases.courseId, course.id)))
    .orderBy(desc(schema.clinicalCases.createdAt))
    .limit(20);

  return (
    <div className="grid gap-8">
      <PageHeader icon={Stethoscope} title="Casos clínicos" sub="Um utente fictício, tu fazes o plano de cuidados, eu corrijo com carinho (e rigor)." />
      {course.docs === 0 ? (
        <NoMaterials course={course.name} body={`Os casos clínicos partem das tuas sebentas de ${course.name}. Carrega a primeira e escrevo um utente para planeares.`} />
      ) : (
        <>
          <GenerateForm
            action={createCase}
            courseId={course.id}
            question="Que doente queres tratar hoje?"
            placeholder="Tema (opcional): insuficiência cardíaca, pós-operatório, diabetes…"
            cta="Gerar caso"
            pending="A escrever o caso (~30 s)…"
            examples={["Pós-operatório de apendicectomia", "Idoso com insuficiência cardíaca", "Diabetes tipo 2 descompensada"]}
            tone="block-clay"
          />
          {cases.length > 0 && (
            <div className="grid gap-2.5">
              {cases.map((c) => (
                <Link key={c.id} href={`/casos/${c.id}`} className="tile flex items-center gap-4">
                  <span
                    className={`grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-edge font-display text-base font-extrabold tabular-nums ${
                      c.feedback ? (c.feedback.score >= 10 ? "block-sage" : "block-clay") : "block-lavender"
                    }`}
                  >
                    {c.feedback ? c.feedback.score : <Stethoscope size={20} strokeWidth={1.8} aria-label="Por responder" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-extrabold">{c.scenario.title}</span>
                    <span className="block truncate text-xs text-ink-3">{c.feedback ? "Corrigido · nota /20" : "Por responder"}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
