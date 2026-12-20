import { and, desc, eq } from "drizzle-orm";
import { ClipboardList } from "lucide-react";
import { IconBadge } from "@/components/ui";
import Link from "next/link";
import { createProcedure } from "@/app/actions";
import { db, schema } from "@/db";
import { GenerateForm } from "@/components/GenerateForm";
import { NoCourse, NoMaterials, PageHeader } from "@/components/ui";
import { activeCourse } from "@/lib/courses";
import { requireUser } from "@/lib/session";

export default async function EnsinoClinico() {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;

  const guides = await db
    .select({ id: schema.procedures.id, query: schema.procedures.query, guide: schema.procedures.guide })
    .from(schema.procedures)
    .where(and(eq(schema.procedures.userId, user.id), eq(schema.procedures.courseId, course.id)))
    .orderBy(desc(schema.procedures.createdAt))
    .limit(30);

  return (
    <div className="grid gap-8">
      <PageHeader icon={ClipboardList} title="Ensino clínico" sub="Prepara o procedimento antes do turno: material, passos e cuidados, das tuas sebentas." />
      {course.docs === 0 ? (
        <NoMaterials course={course.name} body={`Os guias de procedimento saem das tuas sebentas e protocolos de ${course.name}. Carrega o primeiro para preparar o turno.`} />
      ) : (
        <>
          <GenerateForm
            action={createProcedure}
            courseId={course.id}
            field="query"
            required
            question="Que procedimento tens no turno?"
            placeholder="Ex.: algaliação feminina, colheita de sangue venoso…"
            examples={["Algaliação feminina", "Colheita de sangue venoso", "Penso a úlcera por pressão"]}
            tone="block-sky"
            cta="Preparar guia"
            pending="A montar o guia…"
          />
          {guides.length > 0 && (
            <div className="grid gap-2 md:grid-cols-2">
              {guides.map((g) => (
                <Link key={g.id} href={`/ensino-clinico/${g.id}`} className="tile flex items-center gap-3">
                  <IconBadge icon={ClipboardList} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-extrabold">{g.guide.title || g.query}</span>
                    <span className="block text-xs text-ink-3">{g.guide.found ? `${g.guide.steps.length} passos` : "Não encontrado nos materiais"}</span>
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
