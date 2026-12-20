import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logEvent } from "./events";

// Every AI call is logged (who, what, how long, ok/error) for the admin page and cost control.
const DAILY_LIMIT = Number(process.env.TURNU_DAILY_AI_LIMIT ?? 150);

export class QuotaError extends Error {
  constructor() {
    super(`Chegaste ao limite de ${DAILY_LIMIT} pedidos à IA por hoje. Amanhã há mais; entretanto as revisões e os cálculos funcionam.`);
  }
}

/** Logs a finished call. With `id` (from reserveQuota) it fills in the reserved row instead of adding one. */
export async function logAiCall(row: { id?: number | null; userId?: string | null; kind: string; provider: string; ms: number; ok: boolean; error?: string }) {
  const { id, ...data } = row;
  const values = { ...data, userId: data.userId ?? null, ms: Math.round(data.ms), error: data.error?.slice(0, 500) ?? null };
  try {
    if (id) await db.update(schema.aiCalls).set(values).where(eq(schema.aiCalls.id, id));
    else await db.insert(schema.aiCalls).values(values);
    if (!values.ok) await logEvent(values.userId, "ai.error", { kind: values.kind, provider: values.provider, ms: values.ms });
  } catch (e) {
    console.error("logAiCall", e);
  }
}

/**
 * Takes one unit of this student's daily AI budget before the call starts, or throws QuotaError.
 * Count and reservation run under a per-user lock, so parallel requests can't all pass the check at once.
 * Returns the reserved ai_calls row id; pass it to logAiCall when the call ends.
 */
export async function reserveQuota(userId: string, kind: string, provider: string): Promise<number> {
  const since = new Date(Date.now() - 86_400_000);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
    const [r] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.aiCalls)
      .where(and(eq(schema.aiCalls.userId, userId), gt(schema.aiCalls.createdAt, since)));
    if (r.n >= DAILY_LIMIT) throw new QuotaError();
    const [row] = await tx.insert(schema.aiCalls).values({ userId, kind, provider, ms: 0, ok: true }).returning({ id: schema.aiCalls.id });
    return row.id;
  });
}
