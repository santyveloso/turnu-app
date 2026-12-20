import { and, desc, eq, sql } from "drizzle-orm";
import { FileText } from "lucide-react";
import Link from "next/link";
import { db, schema } from "@/db";
import { NoCourse, NoMaterials, PageHeader } from "@/components/ui";
import { topicVisible } from "@/lib/access";
import { activeCourse } from "@/lib/courses";
import { requireUser } from "@/lib/session";
import { NewSummary } from "./NewSummary";

export default async function Resumos() {
  const user = await requireUser();
  const course = await activeCourse();
  if (!course) return <NoCourse />;

  const [list, topics] = await Promise.all([
    db
      .select({ id: schema.summaries.id, title: schema.summaries.title, updatedAt: schema.summaries.updatedAt })
      .from(schema.summaries)
      .where(and(eq(schema.summaries.userId, user.id), eq(schema.summaries.courseId, course.id)))
      .orderBy(desc(schema.summaries.updatedAt)),
    db.execute<{ id: string; title: string }>(sql`
      select t.id, t.title from topics t
      where t.course_id = ${course.id} and not t.archived and t.document_id is not null and ${topicVisible(user.id)}
      order by t.position`),
  ]);

  return (
    <div className="grid gap-8">
      <PageHeader icon={FileText} title="Resumos" sub={`${course.name} · resumos das tuas sebentas, com as fontes. Podes editar e exportar.`} />
      {course.docs === 0 ? (
        <NoMaterials course={course.name} body={`Resumo o que está nas tuas sebentas de ${course.name}, com as páginas. Carrega a primeira para começar.`} />
      ) : (
        <>
          <NewSummary courseId={course.id} topics={topics.rows} />
          {list.length > 0 && (
            <div className="grid gap-2.5 md:grid-cols-2">
              {list.map((s) => (
                <Link key={s.id} href={`/resumos/${s.id}`} className="tile flex items-center gap-4">
                  <span className="block-sage grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-edge">
                    <FileText size={19} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-extrabold">{s.title}</span>
                    <span className="block text-xs font-bold text-ink-3">
                      atualizado {s.updatedAt.toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}
                    </span>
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
