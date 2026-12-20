import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/session";
import { SummaryView } from "./SummaryView";

export default async function Resumo(props: PageProps<"/resumos/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [s] = await db
    .select()
    .from(schema.summaries)
    .where(and(eq(schema.summaries.id, id), eq(schema.summaries.userId, user.id)));
  if (!s) notFound();
  return <SummaryView id={s.id} title={s.title} content={s.content} sources={s.sources} />;
}
