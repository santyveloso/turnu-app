// Everything built for the student test phase (feedback button, click log, consent banner, admin test login)
// only exists while TURNU_TEST_PHASE=1. Server-side: pass the flag down to client components as a prop.
export const TEST_PHASE = process.env.TURNU_TEST_PHASE === "1";

/** The deployed commit, for feedback context (Render sets RENDER_GIT_COMMIT). */
export const COMMIT = (process.env.RENDER_GIT_COMMIT ?? process.env.TURNU_COMMIT ?? "dev").slice(0, 12);
