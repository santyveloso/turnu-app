// Pure gamification rules, shared by server and client.

export const XP = {
  welcome: 10,
  tutor: 5,
  cardReview: 2,
  cardsGenerated: 5,
  calcRight: 10,
  calcWrong: 2,
  quizPerRight: 8,
  quizDone: 10,
  caseDone: 15, // + nota /20
  procedure: 10,
} as const;

export const DAILY_GOAL = 60;

const TITLES = [
  "Primeiro turno",
  "Mãos bem lavadas",
  "Sinais vitais em dia",
  "Rei das perfusões",
  "Braço direito do turno",
  "Chefe de equipa",
  "Lenda do turno da noite",
];

/** Level n needs 100 + 60·(n-1) XP to clear; titles cap at the last one. */
export function level(totalXp: number) {
  let n = 1;
  let floor = 0;
  let need = 100;
  while (totalXp >= floor + need) {
    floor += need;
    n += 1;
    need = 100 + 60 * (n - 1);
  }
  return {
    n,
    title: TITLES[Math.min(n - 1, TITLES.length - 1)],
    into: totalXp - floor,
    need,
    pct: Math.round(((totalXp - floor) / need) * 100),
  };
}
