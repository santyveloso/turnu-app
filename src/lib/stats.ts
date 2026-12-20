import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export async function upcomingExams(userId: string) {
  const res = await db.execute<{ id: string; date: string; label: string; course: string; courseId: string; days: number }>(sql`
    select e.id, e.date::text as date, e.label, c.name as course, c.id as "courseId",
      (e.date - (now() at time zone 'Europe/Lisbon')::date)::int as days
    from exams e join courses c on c.id = e.course_id
    where e.user_id = ${userId} and e.date >= (now() at time zone 'Europe/Lisbon')::date
    order by e.date limit 6`);
  return res.rows;
}
