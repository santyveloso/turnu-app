import { z } from "zod";
import { logEvents } from "@/lib/events";
import { currentUser } from "@/lib/session";
import { TEST_PHASE } from "@/lib/testphase";

// Batches from the click tracker (test phase, with consent). Only descriptors of the interface:
// the browser never sends what the student typed, and short strings are capped again here.
const short = (n: number) => z.string().max(n + 200).transform((s) => s.slice(0, n));
const Event = z.object({
  name: z.enum(["page.view", "page.controls", "click", "click.dead", "click.rage", "field.focus", "field.blur"]),
  path: short(200),
  at: z.number().int().positive(),
  el: short(120).optional(),
  href: short(120).optional(),
  count: z.number().int().min(0).max(50).optional(),
  ms: z.number().int().min(0).max(3_600_000).optional(),
  controls: short(4000).optional(),
});
const Batch = z.array(Event).max(100);

export async function POST(req: Request) {
  if (!TEST_PHASE) return new Response(null, { status: 404 });
  const user = await currentUser();
  if (!user || user.clickConsent !== "yes") return new Response(null, { status: 204 });
  const parsed = Batch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const now = Date.now();
  await logEvents(
    user.id,
    parsed.data.map(({ name, path, at, ...props }) => ({
      name,
      path,
      props,
      // The browser's clock, kept only if plausible (the batch is at most a few minutes old).
      at: new Date(at > now - 30 * 60_000 && at <= now + 60_000 ? at : now),
    })),
  );
  return new Response(null, { status: 204 });
}
