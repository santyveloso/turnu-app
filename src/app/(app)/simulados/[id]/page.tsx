import { and, eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import type { Source } from "@/db/schema";
import { requireUser } from "@/lib/session";
import { Quiz } from "./Quiz";

export default async function SimuladoPage(props: PageProps<"/simulados/[id]">) {
  const { id } = await props.params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [quiz] = await db
    .select()
    .from(schema.quizzes)
    .where(and(eq(schema.quizzes.id, id), eq(schema.quizzes.userId, user.id)));
  if (!quiz) notFound();

  const submitted = quiz.submittedAt != null;
  // Answers and explanations only leave the server after submission.
  let sources: Record<string, Source> = {};
  if (submitted) {
    const ids = quiz.questions.map((q) => q.chunkId).filter((x): x is string => !!x);
    if (ids.length) {
      const rows = await db
        .select({ id: schema.chunks.id, page: schema.chunks.page, title: schema.documents.title })
        .from(schema.chunks)
        .innerJoin(schema.documents, eq(schema.documents.id, schema.chunks.documentId))
        .where(inArray(schema.chunks.id, ids));
      sources = Object.fromEntries(rows.map((r) => [r.id, { chunkId: r.id, title: r.title, page: r.page, quote: "" }]));
    }
  }

  return (
    <Quiz
      id={quiz.id}
      topic={quiz.topic}
      questions={quiz.questions.map((q) => ({
        type: q.type ?? "mcq",
        question: q.question,
        options: q.options,
        ...(submitted
          ? {
              correct: q.correct,
              explanation: q.explanation,
              modelAnswer: q.modelAnswer,
              source: q.chunkId ? (sources[q.chunkId] ?? null) : null,
            }
          : {}),
      }))}
      answers={quiz.answers as (number | string)[] | null}
      grades={submitted ? (quiz.openGrades ?? {}) : {}}
      score={quiz.score}
      durationSec={quiz.durationSec}
      limitMin={quiz.durationLimit}
      startedAt={quiz.createdAt.getTime()}
    />
  );
}
