import "server-only";
import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { db, schema } from "@/db";
import { courseVisible, docUsable } from "./access";
import { currentUser } from "./session";

export const COURSE_COOKIE = "turnu_uc";

type CourseRow = { id: string; name: string; year: number; semester: number; docs: number; mine: boolean };

/** UCs this student can see: the shared catalogue plus the ones they created. `docs` counts materials they can use. */
export const listCourses = cache(async (): Promise<CourseRow[]> => {
  const user = await currentUser();
  const uid = user?.id ?? "00000000-0000-0000-0000-000000000000";
  const r = await db.execute<CourseRow>(sql`
    select c.id, c.name, c.year, c.semester, (c.user_id is not null) as mine,
      (select count(*)::int from documents d where d.course_id = c.id and d.status = 'ready' and ${docUsable(uid)}) as docs
    from courses c
    where ${courseVisible(uid)}
    order by c.year, c.semester, c.name`);
  return r.rows;
});

/** The UC the student is studying right now (cookie), falling back to the first one with materials. */
export const activeCourse = cache(async () => {
  const courses = await listCourses();
  const id = (await cookies()).get(COURSE_COOKIE)?.value;
  return courses.find((c) => c.id === id) ?? courses.find((c) => c.docs > 0) ?? courses[0] ?? null;
});

export async function getCourse(id: string) {
  const [c] = await db.select().from(schema.courses).where(eq(schema.courses.id, id));
  return c ?? null;
}
