import { and, asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { getCourse } from "@/lib/courses";
import { requireUser } from "@/lib/session";
import { personaId } from "@/lib/personas";
import { Chat } from "./Chat";

export default async function Conversation(props: PageProps<"/tutor/[id]">) {
  const { id } = await props.params;
  const q = (await props.searchParams).q;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, user.id)));
  if (!conv) notFound();

  const [course, msgs] = await Promise.all([
    getCourse(conv.courseId),
    db.select().from(schema.messages).where(eq(schema.messages.conversationId, id)).orderBy(asc(schema.messages.createdAt)),
  ]);

  return (
    <Chat
      conversationId={id}
      courseName={course?.name ?? ""}
      persona={personaId(conv.persona ?? user.persona)}
      initial={msgs.map((m) => ({ id: m.id, role: m.role, content: m.content, segments: m.segments ?? null }))}
      ask={msgs.length === 0 && typeof q === "string" ? q : undefined}
    />
  );
}
