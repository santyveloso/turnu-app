import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { topicVisible } from "./access";
import { reviewedToday, reviewSessionSize, sessionsToday, topicStats, type TopicStat } from "./loop";

export type PlanItem =
  | { kind: "topic"; key: string; topicId: string; title: string; course: string; exam: string; step: "aprender" | "confirmar" | "reforçar" }
  | { kind: "review"; key: "review"; title: string; count: number }
  | { kind: "simulado"; examId: string; courseId: string; title: string; exam: string };

export type PlanDay = { date: string; label: string; items: PlanItem[]; today: boolean };

export type ExamPlan = {
  id: string;
  courseId: string;
  course: string;
  label: string;
  date: string;
  days: number;
  scoped: boolean;
  topics: { id: string; title: string; weight: number; stat: TopicStat | null }[];
  solid: number;
  needed: number; // sessions still needed to get every topic of the scope to "dominado"
  capacity: number; // sessions available until the exam at the student's daily goal
  leftOut: number; // topics of the scope that get no session before the exam at this pace
};

const iso = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const label = (isoDate: string, i: number) => {
  if (i === 0) return "Hoje";
  if (i === 1) return "Amanhã";
  const s = new Date(`${isoDate}T12:00:00`).toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "short" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Sessions a topic still needs to become "dominado" (two good sessions on different days). */
function need(s: TopicStat | null) {
  if (!s) return 2;
  if (s.solid) return 0;
  return s.pct >= 80 ? 1 : 2;
}

/** Most urgent first: weak topics already tried, then "costuma sair", then new ones in course order. */
function priority(t: ExamPlan["topics"][number], i: number) {
  const s = t.stat;
  const weak = s && s.pct < 60 ? 0 : 1;
  return weak * 1000 + (t.weight > 1 ? 0 : 500) + (s ? 0 : 100) + i;
}

/**
 * Builds the study plan for every upcoming exam: which topics are in scope (chosen by the student,
 * or the whole UC), how far from "dominado" each one is, and a day-by-day schedule at the student's
 * daily goal. Recomputed on every visit from real results, so it re-plans itself after each session.
 */
export async function buildPlan(userId: string, goal: number, horizon = 14): Promise<{ exams: ExamPlan[]; days: PlanDay[] }> {
  const examRows = await db.execute<{ id: string; courseId: string; course: string; label: string; date: string; days: number; topicIds: string[] | null }>(sql`
    select e.id, e.course_id as "courseId", c.name as course, e.label, e.date::text as date, e.topic_ids as "topicIds",
      (e.date - (now() at time zone 'Europe/Lisbon')::date)::int as days
    from exams e join courses c on c.id = e.course_id
    where e.user_id = ${userId} and e.date >= (now() at time zone 'Europe/Lisbon')::date
    order by e.date limit 6`);

  const exams: ExamPlan[] = [];
  for (const e of examRows.rows) {
    const topics = await db.execute<{ id: string; title: string; weight: number }>(sql`
      select t.id, t.title, t.exam_weight as weight
      from topics t left join documents d on d.id = t.document_id
      where t.course_id = ${e.courseId} and not t.archived and ${topicVisible(userId)}
        ${e.topicIds?.length ? sql`and t.id in ${e.topicIds}` : sql``}
      order by (t.source = 'programa'), d.created_at nulls last, t.position`);
    const stats = await topicStats(userId, e.courseId);
    const list = topics.rows.map((t) => ({ ...t, stat: stats.get(t.id) ?? null }));
    exams.push({
      ...e,
      scoped: !!e.topicIds?.length,
      topics: list,
      solid: list.filter((t) => t.stat?.solid).length,
      needed: list.reduce((s, t) => s + need(t.stat), 0),
      capacity: Math.max(0, e.days) * goal,
      leftOut: 0,
    });
  }

  // Tasks per exam, most urgent first; the second session of a topic waits at least a day (spacing).
  type Task = { exam: ExamPlan; topic: ExamPlan["topics"][number]; step: "aprender" | "confirmar" | "reforçar"; notBefore: number };
  const queues = exams.map((ex) =>
    ex.topics
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => need(t.stat) > 0)
      .sort((a, b) => priority(a.t, a.i) - priority(b.t, b.i))
      .flatMap(({ t }): Task[] => {
        const n = need(t.stat);
        const firstStep = t.stat ? (t.stat.pct >= 80 ? "confirmar" : "reforçar") : "aprender";
        return n === 2
          ? [
              { exam: ex, topic: t, step: firstStep, notBefore: 0 },
              { exam: ex, topic: t, step: "confirmar", notBefore: -1 },
            ]
          : [{ exam: ex, topic: t, step: "confirmar", notBefore: 0 }];
      }),
  );

  // Same rule as Hoje: one capped review a day, then the day goes to new material.
  const [reviewSize, doneToday, reviewed] = await Promise.all([reviewSessionSize(userId), sessionsToday(userId), reviewedToday(userId)]);
  const dueNow = reviewed ? 0 : reviewSize;
  const firstDay = new Map<string, number>(); // topicId → day index of its first planned session
  const days: PlanDay[] = [];
  for (let d = 0; d < horizon; d++) {
    const date = iso(new Date(Date.now() + d * 86_400_000));
    let slots = d === 0 ? Math.max(0, goal - doneToday) : goal;
    const items: PlanItem[] = [];
    if (d === 0 && dueNow > 0) {
      items.push({ kind: "review", key: "review", title: "Revisão do dia", count: dueNow });
      slots = Math.max(0, slots - 1);
    }
    // The day before an exam is for a full simulado, not new material.
    for (const ex of exams)
      if (ex.days === d + 1) {
        items.push({ kind: "simulado", examId: ex.id, courseId: ex.courseId, title: `Simulado de ${ex.course}`, exam: ex.label });
        slots = Math.max(0, slots - 1);
      }
    // Round-robin across exams, nearest exam first, skipping exams already past.
    let progressed = true;
    while (slots > 0 && progressed) {
      progressed = false;
      for (const q of queues) {
        if (slots === 0) break;
        const idx = q.findIndex((t) => {
          if (t.exam.days <= d) return false;
          if (t.notBefore === -1) {
            const f = firstDay.get(t.topic.id);
            return f !== undefined && f < d;
          }
          return true;
        });
        if (idx < 0) continue;
        const [t] = q.splice(idx, 1);
        if (t.notBefore !== -1) firstDay.set(t.topic.id, d);
        items.push({ kind: "topic", key: `topic:${t.topic.id}`, topicId: t.topic.id, title: t.topic.title, course: t.exam.course, exam: t.exam.label, step: t.step });
        slots--;
        progressed = true;
      }
    }
    days.push({ date, label: label(date, d), items, today: d === 0 });
  }
  // What doesn't fit: within the horizon, topics that never got a session; beyond it, the session shortfall
  // spread over two sessions per topic. The student is told, instead of topics silently dropping off the plan.
  for (const ex of exams) {
    const pending = ex.topics.filter((t) => need(t.stat) > 0);
    ex.leftOut =
      ex.days <= horizon
        ? pending.filter((t) => !firstDay.has(t.id)).length
        : Math.min(pending.length, Math.ceil(Math.max(0, ex.needed - ex.capacity) / 2));
  }
  return { exams, days };
}
