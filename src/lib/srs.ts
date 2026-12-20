// SM-2 spaced repetition. Grades: 1 = de novo, 3 = difícil, 4 = bom, 5 = fácil.

export type Grade = 1 | 3 | 4 | 5;
export type CardState = { ease: number; intervalDays: number; reps: number };

export function review(card: CardState, grade: Grade, now = new Date()) {
  let { ease, intervalDays, reps } = card;
  if (grade < 3) {
    reps = 0;
    intervalDays = 0;
  } else {
    reps += 1;
    intervalDays = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(intervalDays * ease);
    if (grade === 5) intervalDays = Math.round(intervalDays * 1.3);
  }
  ease = Math.max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  // Failed cards come back in 10 minutes, within the same session.
  const dueAt = new Date(now.getTime() + (intervalDays === 0 ? 10 * 60_000 : intervalDays * 86_400_000));
  return { ease, intervalDays, reps, dueAt };
}
