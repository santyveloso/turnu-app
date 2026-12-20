import "server-only";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";

// Who can see what:
// - documents: the UC library (no owner) and your own. Students never see each other's sebentas
//   (the old `shared` column is kept in the database but no longer read);
// - courses: the shared catalogue (no owner) and the ones you created.

/** SQL predicate on a `documents` row aliased as `alias`. */
export const docVisible = (userId: string, alias = "d"): SQL => {
  const a = sql.raw(alias);
  return sql`(${a}.user_id is null or ${a}.user_id = ${userId})`;
};

/** Visible and allowed to feed sessions, quizzes and the Tutor: not waiting for the "is this nursing?" confirmation. */
export const docUsable = (userId: string, alias = "d"): SQL => {
  const a = sql.raw(alias);
  return sql`(${docVisible(userId, alias)} and ${a}.off_topic is distinct from 'pending')`;
};

export const courseVisible = (userId: string, alias = "c"): SQL => {
  const a = sql.raw(alias);
  return sql`(${a}.user_id is null or ${a}.user_id = ${userId})`;
};

/** Topics from the official programme, or extracted from a document the user can see. */
export const topicVisible = (userId: string, alias = "t"): SQL => {
  const a = sql.raw(alias);
  return sql`(${a}.document_id is null or exists (select 1 from documents d2 where d2.id = ${a}.document_id and ${docVisible(userId, "d2")}))`;
};

export class Forbidden extends Error {
  constructor(msg = "Não tens permissão para isso.") {
    super(msg);
  }
}

/** The document, only if this user owns it (rename, delete, reanalyse, keep). */
export async function ownDocument(userId: string, id: string) {
  const [doc] = await db
    .select()
    .from(schema.documents)
    .where(and(eq(schema.documents.id, id), eq(schema.documents.userId, userId)));
  if (!doc) throw new Forbidden("Só quem carregou esta sebenta a pode alterar.");
  return doc;
}

export async function canSeeDocument(userId: string, id: string) {
  const r = await db.execute(sql`select 1 from documents d where d.id = ${id} and ${docVisible(userId)}`);
  return r.rows.length > 0;
}

export async function canSeeCourse(userId: string, id: string) {
  const r = await db.execute(sql`select 1 from courses c where c.id = ${id} and ${courseVisible(userId)}`);
  return r.rows.length > 0;
}

export async function canSeeTopic(userId: string, id: string) {
  const r = await db.execute(sql`select 1 from topics t where t.id = ${id} and ${topicVisible(userId)}`);
  return r.rows.length > 0;
}
