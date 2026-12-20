import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// A topic counts as weak after at least this many answers with under this share right.
const MIN_ANSWERS = 3;
const WEAK_BELOW = 0.6;

type TopicRow = { title: string; correct: number; total: number } & Record<string, unknown>;
type MissRow = { title: string; q: string | null } & Record<string, unknown>;

/**
 * What this student keeps getting wrong in one UC, from their own sessions and simulados:
 * weakest topics (topic_progress) and questions still waiting in their review queue (review_items).
 * Returns "" when there is nothing yet, so a new student's prompt is unchanged.
 */
export async function weakSpots(userId: string, courseId: string): Promise<string> {
  const [topics, misses] = await Promise.all([
    db.execute<TopicRow>(sql`
      select t.title, p.correct, p.total
      from topic_progress p join topics t on t.id = p.topic_id
      where p.user_id = ${userId} and t.course_id = ${courseId} and not t.archived
        and p.total >= ${MIN_ANSWERS} and p.correct::float / p.total < ${WEAK_BELOW}
      order by p.correct::float / p.total, p.total desc
      limit 3`),
    db.execute<MissRow>(sql`
      select t.title, coalesce(r.item->>'question', r.item->>'statement', r.item->>'prompt', r.item->>'text') as q
      from review_items r join topics t on t.id = r.topic_id
      where r.user_id = ${userId} and t.course_id = ${courseId} and not t.archived
      order by r.created_at desc
      limit 5`),
  ]);

  const lines: string[] = [];
  if (topics.rows.length) lines.push(`Tópicos com mais erros: ${topics.rows.map((t) => `${t.title} (${t.correct} de ${t.total} certas)`).join("; ")}.`);
  const qs = misses.rows.filter((m) => m.q).map((m) => `- [${m.title}] ${m.q!.length > 140 ? `${m.q!.slice(0, 137)}…` : m.q}`);
  if (qs.length) lines.push(`Perguntas que errou e ainda estão na revisão:\n${qs.join("\n")}`);
  return lines.length ? `Pontos fracos deste aluno nesta UC (das sessões e simulados dele):\n${lines.join("\n")}` : "";
}
