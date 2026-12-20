import { and, asc, eq, sql } from "drizzle-orm";
import { FolderOpen } from "lucide-react";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/ui";
import { docVisible, topicVisible } from "@/lib/access";
import { activeCourse, listCourses } from "@/lib/courses";
import { requireUser } from "@/lib/session";
import { CourseList, DocumentList, NewCourse, Upload } from "./client";

export default async function Materiais() {
  const user = await requireUser();
  const [course, courses] = await Promise.all([activeCourse(), listCourses()]);

  const docs = course
    ? (
        await db.execute<{
          id: string;
          title: string;
          fileName: string;
          pages: number;
          status: string;
          error: string | null;
          topicsStatus: string;
          topicsError: string | null;
          coverage: number | null;
          stored: boolean;
          owner: "me" | "uc";
          chunks: number;
          offTopic: "pending" | "kept" | null;
        }>(sql`
          select d.id, d.title, d.file_name as "fileName", d.pages, d.status, d.error, d.topics_status as "topicsStatus",
            d.topics_error as "topicsError", d.coverage, d.stored, d.off_topic as "offTopic",
            case when d.user_id = ${user.id} then 'me' else 'uc' end as owner,
            (select count(*)::int from chunks c where c.document_id = d.id) as chunks
          from documents d
          where d.course_id = ${course.id} and ${docVisible(user.id)}
          order by (d.user_id = ${user.id}) desc nulls last, d.created_at desc`)
      ).rows
    : [];

  const topicRows = course
    ? await db
        .select({
          id: schema.topics.id,
          documentId: schema.topics.documentId,
          title: schema.topics.title,
          pageStart: schema.topics.pageStart,
          pageEnd: schema.topics.pageEnd,
          examWeight: schema.topics.examWeight,
        })
        .from(schema.topics)
        .where(and(eq(schema.topics.courseId, course.id), eq(schema.topics.archived, false), topicVisible(user.id, "topics")))
        .orderBy(asc(schema.topics.position))
    : [];
  const topicsByDoc: Record<string, typeof topicRows> = {};
  for (const t of topicRows) if (t.documentId) (topicsByDoc[t.documentId] ??= []).push(t);

  const totalTopics = docs.reduce((sum, d) => sum + (topicsByDoc[d.id]?.length ?? 0), 0);

  return (
    <div>
      <PageHeader
        icon={FolderOpen}
        title="Sebentas"
        sub={
          course ? (
            <>
              O que me dás de <strong className="text-ink">{course.name}</strong> é o que eu sei. As tuas sebentas são só tuas: mais ninguém as vê.
            </>
          ) : (
            "Começa por criar uma unidade curricular."
          )
        }
        action={
          course && docs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-surface text-xs tabular-nums">
                {docs.length === 1 ? "1 sebenta" : `${docs.length} sebentas`}
              </span>
              {totalTopics > 0 && (
                <span className="chip block-lavender text-xs tabular-nums">
                  {totalTopics === 1 ? "1 tópico" : `${totalTopics} tópicos`}
                </span>
              )}
            </div>
          ) : undefined
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_328px]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
          {course && <Upload courseId={course.id} empty={docs.length === 0} />}
          {course && <DocumentList docs={docs} topics={topicsByDoc} />}
        </div>
        <aside className="flex h-fit min-w-0 flex-col gap-4 xl:sticky xl:top-8">
          <div className="panel overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b-2 border-dashed border-line px-4 pt-4 pb-3">
              <h2 className="font-display text-xl leading-none font-extrabold tracking-tight">As tuas cadeiras</h2>
              <span className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-extrabold text-ink-2 tabular-nums">
                {courses.length}
              </span>
            </div>
            <div className="p-2.5">
              {course && <CourseList courses={courses} activeId={course.id} />}
            </div>
            <div className="border-t-2 border-dashed border-line bg-surface-2/40 p-3">
              <NewCourse />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
