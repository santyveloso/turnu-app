import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { extractTopics } from "./extract";
import { ingestDocument } from "./ingest";
import { warmTopic } from "./loop";
import { readOriginal } from "./storage";
import { looksOffTopic } from "./topicality";
import { logEvent } from "./events";

/**
 * Upload pipeline, in separate recorded phases so a failure is visible and retryable:
 * 1. read + chunk + embed (documents.status), 2. topic extraction (documents.topics_status),
 * 3. pre-generate the first topic session. Re-running from the stored original is safe.
 * Between 1 and 2, a document that doesn't look like nursing material waits for the student to confirm it
 * (off_topic = 'pending'): no topics, no AI spent, and it feeds nothing until they choose Manter.
 */
export async function processDocument(documentId: string, opts: { userId: string; persona: string; skipIngest?: boolean }) {
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, documentId));
  if (!doc) return;
  if (!opts.skipIngest || doc.status !== "ready") {
    const bytes = await readOriginal(documentId);
    if (!bytes) {
      await db.update(schema.documents).set({ status: "failed", error: "O ficheiro original não está guardado. Carrega-o outra vez." }).where(eq(schema.documents.id, documentId));
      return;
    }
    await ingestDocument(documentId, doc.courseId, doc.fileName, bytes);
    const [read] = await db.select({ status: schema.documents.status, pages: schema.documents.pages }).from(schema.documents).where(eq(schema.documents.id, documentId));
    await logEvent(opts.userId, "doc.uploaded", { ok: read?.status === "ready", pages: read?.pages ?? 0, kb: Math.round(bytes.length / 1024), type: doc.fileName.split(".").pop()?.toLowerCase() ?? null }, "/materiais");
  }
  if (doc.offTopic !== "kept" && (await looksOffTopic(documentId))) {
    await db.update(schema.documents).set({ offTopic: "pending" }).where(eq(schema.documents.id, documentId));
    await logEvent(opts.userId, "doc.off_topic", {}, "/materiais");
    return;
  }
  await extractTopics(documentId, opts.userId);
  const [first] = await db
    .select({ id: schema.topics.id })
    .from(schema.topics)
    .where(eq(schema.topics.documentId, documentId))
    .orderBy(asc(schema.topics.position))
    .limit(1);
  await warmTopic(first?.id, opts.persona, opts.userId);
}
