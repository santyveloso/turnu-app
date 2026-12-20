import "server-only";
import { sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { DAILY_GOAL, level } from "./xp";

type Row = Record<string, unknown>;

const TODAY = sql`(now() at time zone 'Europe/Lisbon')::date`;
const DAY = (col: string) => sql.raw(`(${col} at time zone 'Europe/Lisbon')::date`);

async function one<T extends Row>(q: ReturnType<typeof sql>) {
  return (await db.execute<T>(q)).rows[0];
}

/** XP, level, today's progress and this week's streak dots — everything the header and Hoje need. */
export const profile = cache(async (userId: string, goal: number = DAILY_GOAL) => {
  const [totals, week] = await Promise.all([
    one<{ total: number; today: number }>(sql`
      select coalesce(sum(xp), 0)::int as total,
        coalesce(sum(xp) filter (where ${DAY("created_at")} = ${TODAY}), 0)::int as today
      from activity where user_id = ${userId}`),
    db.execute<{ d: string; xp: number }>(sql`
      select ${DAY("created_at")}::text as d, sum(xp)::int as xp
      from activity where user_id = ${userId} and created_at > now() - interval '400 days'
        and kind not in ('cards-generated', 'procedure', 'welcome', 'progresso') -- generating material or looking at stats isn't studying
      group by 1 order by 1 desc`),
  ]);

  const byDay = new Map(week.rows.map((r) => [r.d, r.xp]));
  const iso = (offset: number) =>
    new Date(Date.now() - offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

  const start = byDay.has(iso(0)) ? 0 : byDay.has(iso(1)) ? 1 : -1;
  let streak = 0;
  if (start >= 0) while (byDay.has(iso(start + streak))) streak++;

  // Monday → Sunday of the current week.
  const todayIdx = (new Date(iso(0) + "T12:00:00").getDay() + 6) % 7;
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = iso(todayIdx - i);
    return { label: "STQQSSD"[i], done: byDay.has(d), today: i === todayIdx, future: i > todayIdx };
  });

  return {
    xp: totals.total,
    today: totals.today,
    goal,
    level: level(totals.total),
    streak,
    studiedToday: start === 0,
    days,
  };
});

export type Quest = { id: string; label: string; done: number; target: number; href: string };

export async function quests(userId: string): Promise<Quest[]> {
  const r = await one<{ cards: number; calc: number; tutor: number; quiz: number }>(sql`
    select
      count(*) filter (where kind = 'flashcard')::int as cards,
      (select count(*)::int from calc_attempts where user_id = ${userId} and correct and ${DAY("created_at")} = ${TODAY}) as calc,
      count(*) filter (where kind = 'tutor')::int as tutor,
      count(*) filter (where kind in ('quiz', 'case'))::int as quiz
    from activity where user_id = ${userId} and ${DAY("created_at")} = ${TODAY}`);
  return [
    { id: "calc", label: "Acerta 5 cálculos", done: r.calc, target: 5, href: "/calculos" },
    { id: "cards", label: "Revê 10 cartas", done: r.cards, target: 10, href: "/cartas" },
    { id: "tutor", label: "Tira 1 dúvida ao tutor", done: r.tutor, target: 1, href: "/tutor" },
    { id: "quiz", label: "Faz 1 simulado ou caso", done: r.quiz, target: 1, href: "/simulados" },
  ];
}

export type Badge = { id: string; emoji: string; name: string; how: string; got: boolean; color: string };

export async function badges(userId: string, streak: number): Promise<Badge[]> {
  const r = await one<{
    tutor: number;
    calcOk: number;
    cards: number;
    perfect: number;
    bestCase: number | null;
    procedures: number;
  }>(sql`
    select
      (select count(*)::int from activity where user_id = ${userId} and kind = 'tutor') as tutor,
      (select count(*)::int from calc_attempts where user_id = ${userId} and correct)
        + (select coalesce(sum(correct), 0)::int from study_sessions where user_id = ${userId} and node_key like 'calc:%') as "calcOk",
      (select count(*)::int from activity where user_id = ${userId} and kind = 'flashcard') as cards,
      (select count(*)::int from quizzes where user_id = ${userId} and submitted_at is not null
         and score = jsonb_array_length(questions))
        + (select count(*)::int from study_sessions where user_id = ${userId} and correct = total) as perfect,
      (select max((feedback->>'score')::int) from clinical_cases where user_id = ${userId}) as "bestCase",
      (select count(*)::int from procedures where user_id = ${userId}) as procedures`);
  return [
    { id: "calc10", emoji: "💉", name: "Mão firme", how: "10 cálculos certos", got: r.calcOk >= 10, color: "yellow" },
    { id: "perfect", emoji: "🎯", name: "Na mouche", how: "Uma sessão ou simulado sem erros", got: r.perfect > 0, color: "green" },
    { id: "streak3", emoji: "🔥", name: "Em chamas", how: "3 dias seguidos", got: streak >= 3, color: "orange" },
    { id: "streak7", emoji: "🌙", name: "Semana de turnos", how: "7 dias seguidos", got: streak >= 7, color: "orange" },
    { id: "calc100", emoji: "🧮", name: "Calculadora humana", how: "100 cálculos certos", got: r.calcOk >= 100, color: "yellow" },
    { id: "cards50", emoji: "🧠", name: "Memória de elefante", how: "50 cartas revistas", got: r.cards >= 50, color: "pink" },
    { id: "hello", emoji: "👋", name: "Olá, tutor", how: "Faz a primeira pergunta", got: r.tutor > 0, color: "blue" },
    { id: "case16", emoji: "🩺", name: "Olho clínico", how: "Caso com 16+ valores", got: (r.bestCase ?? 0) >= 16, color: "purple" },
    { id: "proc", emoji: "🧤", name: "Pronto para o estágio", how: "Prepara 1 procedimento", got: r.procedures > 0, color: "blue" },
  ];
}

export { DAILY_GOAL };
