import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { topicVisible } from "./access";
import { CALC_KINDS } from "./calc";
import { isSolid, topicStats, type TopicRun, type TopicStat } from "./loop";

// Everything the Progresso screen shows, computed on the server from the session history (no extra tables).
// Days and weeks are Lisbon days; weeks start on Monday.

const DAY_MS = 86_400_000;
const WEEKS = 8;
const CAL_WEEKS = 12;
/** Below this much history the readiness forecast is noise, so it stays hidden. */
const MIN_HISTORY_DAYS = 14;
const OTHER_TITLE = "Outros tópicos";

const lisbon = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const addDays = (iso: string, n: number) => lisbon(new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * DAY_MS));
const mondayOf = (iso: string) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY_MS);

export type ProgressTopic = { id: string; title: string; stat?: TopicStat };
export type Chapter = { title: string; solid: number; topics: ProgressTopic[] };
export type Week = { start: string; solid: number; pct: number | null; sessions: number };
export type Readiness = {
  label: string;
  date: string;
  daysLeft: number;
  total: number;
  solid: number;
  learning: number;
  /** Topics newly mastered per week lately; null while there isn't enough history. */
  pace: number | null;
  /** Lisbon date when the scope would be all mastered at the current pace. */
  eta: string | null;
  /** Topics per week needed to finish before the exam. */
  needed: number;
};

export async function progress(userId: string, courseId: string) {
  const today = lisbon(new Date());
  const firstWeek = addDays(mondayOf(today), -7 * (WEEKS - 1));
  const calStart = addDays(mondayOf(today), -7 * (CAL_WEEKS - 1));

  const [topicRows, stats, runRows, dayRows, calcRows, examRows] = await Promise.all([
    db.execute<{ id: string; title: string; unit: string | null }>(sql`
      select t.id, t.title, t.unit_title as unit from topics t
      left join documents d on d.id = t.document_id
      where t.course_id = ${courseId} and ${topicVisible(userId)}
      order by (t.source = 'programa'), d.created_at nulls last, t.position`),
    topicStats(userId, courseId),
    db.execute<TopicRun & { id: string; at: string }>(sql`
      select substr(s.node_key, 7) as id, s.correct, coalesce(s.graded, s.total) as graded, s.variant,
        (s.created_at at time zone 'Europe/Lisbon')::date::text as day, s.created_at::text as at
      from study_sessions s join topics t on 'topic:' || t.id = s.node_key
      where s.user_id = ${userId} and t.course_id = ${courseId}
      order by s.created_at`),
    db.execute<{ day: string; n: number }>(sql`
      select (created_at at time zone 'Europe/Lisbon')::date::text as day, count(*)::int as n
      from study_sessions where user_id = ${userId}
      group by 1 order by 1`),
    db.execute<{ kind: string; ok: number; n: number }>(sql`
      select kind, count(*) filter (where correct)::int as ok, count(*)::int as n
      from calc_attempts where user_id = ${userId} and created_at > now() - interval '60 days'
      group by kind`),
    db.execute<{ label: string; date: string; topic_ids: string[] | null }>(sql`
      select label, date::text as date, topic_ids from exams
      where user_id = ${userId} and course_id = ${courseId} and date >= (now() at time zone 'Europe/Lisbon')::date
      order by date limit 1`),
  ]);

  const topics: ProgressTopic[] = topicRows.rows.map((t) => ({ id: t.id, title: t.title, stat: stats.get(t.id) }));
  const known = new Set(topics.map((t) => t.id));
  const runs = runRows.rows.filter((r) => known.has(r.id));

  // --- mastery over time: replay each topic's sessions and check the rule at the end of every week ---
  const byTopic = new Map<string, typeof runs>();
  for (const r of runs) (byTopic.get(r.id) ?? byTopic.set(r.id, []).get(r.id)!).push(r);
  const solidBy = (lastDay: string) => {
    let n = 0;
    for (const list of byTopic.values()) {
      const upTo = list.filter((r) => r.day <= lastDay);
      if (isSolid(upTo.at(-1), upTo.at(-2))) n++;
    }
    return n;
  };

  const weeks: Week[] = Array.from({ length: WEEKS }, (_, i) => {
    const start = addDays(firstWeek, 7 * i);
    const end = addDays(start, 6);
    const inWeek = runs.filter((r) => r.day >= start && r.day <= end);
    const graded = inWeek.reduce((s, r) => s + r.graded, 0);
    return {
      start,
      solid: solidBy(end),
      pct: graded ? Math.round((100 * inWeek.reduce((s, r) => s + r.correct, 0)) / graded) : null,
      sessions: inWeek.length,
    };
  });

  // --- accuracy: last 14 days vs the 14 before ---
  const window = (from: number, to: number) => {
    const a = addDays(today, -from);
    const b = addDays(today, -to);
    const rows = runs.filter((r) => r.day > a && r.day <= b);
    const graded = rows.reduce((s, r) => s + r.graded, 0);
    return graded ? Math.round((100 * rows.reduce((s, r) => s + r.correct, 0)) / graded) : null;
  };
  const recentPct = window(14, 0);
  const previousPct = window(28, 14);

  // --- streaks (any study session counts, like the flame) ---
  const studied = new Set(dayRows.rows.map((r) => r.day));
  let best = 0;
  let run = 0;
  let prev = "";
  for (const { day } of dayRows.rows) {
    run = prev && daysBetween(prev, day) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }

  // --- calendar: sessions per day for the last CAL_WEEKS weeks, Monday-first columns ---
  const perDay = new Map(dayRows.rows.map((r) => [r.day, r.n]));
  const calendar = Array.from({ length: CAL_WEEKS * 7 }, (_, i) => {
    const day = addDays(calStart, i);
    return { day, n: perDay.get(day) ?? 0, future: day > today };
  });

  // --- chapters ---
  const chapterMap = new Map<string, ProgressTopic[]>();
  for (const t of topicRows.rows) {
    const key = t.unit ?? OTHER_TITLE;
    (chapterMap.get(key) ?? chapterMap.set(key, []).get(key)!).push(topics.find((x) => x.id === t.id)!);
  }
  // Topics without a chapter go last, after the real chapters.
  const OTHER = OTHER_TITLE;
  const chapters: Chapter[] = [...chapterMap].sort(([a], [b]) => Number(a === OTHER) - Number(b === OTHER)).map(([title, list]) => ({
    title,
    solid: list.filter((t) => t.stat?.solid).length,
    topics: list,
  }));

  const weak = topics
    .filter((t) => t.stat && !t.stat.solid && t.stat.pct < 80)
    .sort((a, b) => a.stat!.pct - b.stat!.pct)
    .slice(0, 3);

  // --- readiness for the next exam of this course ---
  const solidNow = topics.filter((t) => t.stat?.solid).length;
  const firstDay = runs[0]?.day;
  const history = firstDay ? daysBetween(firstDay, today) : 0;
  // Topics newly mastered per week over the last 3 weeks.
  const pace = history >= MIN_HISTORY_DAYS ? Math.max(0, (solidNow - solidBy(addDays(today, -21))) / 3) : null;
  const exam = examRows.rows[0];
  let readiness: Readiness | null = null;
  if (exam) {
    const scope = exam.topic_ids?.length ? topics.filter((t) => exam.topic_ids!.includes(t.id)) : topics;
    const solid = scope.filter((t) => t.stat?.solid).length;
    const remaining = scope.length - solid;
    const daysLeft = daysBetween(today, exam.date);
    readiness = {
      label: exam.label,
      date: exam.date,
      daysLeft,
      total: scope.length,
      solid,
      learning: scope.filter((t) => t.stat && !t.stat.solid).length,
      pace: pace === null ? null : Math.round(pace * 10) / 10,
      eta: pace && remaining > 0 ? addDays(today, Math.ceil((remaining / pace) * 7)) : null,
      needed: remaining > 0 ? Math.ceil(remaining / Math.max(daysLeft / 7, 1)) : 0,
    };
  }

  const calc = CALC_KINDS.flatMap(({ kind, label }) => {
    const r = calcRows.rows.find((x) => x.kind === kind);
    return r ? [{ kind, label, pct: Math.round((100 * r.ok) / r.n), n: r.n }] : [];
  });

  return {
    sessions: runs.length,
    totalTopics: topics.length,
    solid: solidNow,
    recentPct,
    delta: recentPct !== null && previousPct !== null ? recentPct - previousPct : null,
    best,
    studiedToday: studied.has(today),
    weeks,
    calendar,
    chapters,
    weak,
    readiness,
    calc,
  };
}

export type Progress = Awaited<ReturnType<typeof progress>>;

