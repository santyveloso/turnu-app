import { eq } from "drizzle-orm";
import { extractText, getDocumentProxy } from "unpdf";
import { db, schema } from "@/db";
import { embedPassages } from "./embed";

const TARGET = 1100; // chars per chunk
const OVERLAP = 180;

/** Text per page. PDFs keep real page numbers; text files are split into pseudo-pages. */
export async function extractPages(fileName: string, data: Uint8Array): Promise<string[]> {
  if (fileName.toLowerCase().endsWith(".pdf")) {
    const pdf = await getDocumentProxy(data);
    const { text } = await extractText(pdf, { mergePages: false });
    return text;
  }
  const raw = new TextDecoder().decode(data);
  const pages: string[] = [];
  let buf = "";
  for (const para of raw.split(/\n{2,}/)) {
    if (buf.length + para.length > 3000 && buf) {
      pages.push(buf);
      buf = "";
    }
    buf += (buf ? "\n\n" : "") + para;
  }
  if (buf) pages.push(buf);
  return pages;
}

function clean(s: string) {
  return s.replace(/[ \t]+/g, " ").replace(/-\n(\w)/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}

/** Paragraph-aware chunking inside a single page, so every chunk maps to exactly one page. */
export function chunkPage(text: string): string[] {
  const paras = clean(text).split(/\n{2,}|\n(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9•\-–])/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length > TARGET) {
      chunks.push(cur);
      cur = cur.slice(-OVERLAP).replace(/^\S*\s/, "") + "\n" + p;
    } else {
      cur += (cur ? "\n" : "") + p;
    }
    while (cur.length > TARGET * 1.6) {
      const cut = cur.lastIndexOf(". ", TARGET) > TARGET / 2 ? cur.lastIndexOf(". ", TARGET) + 1 : TARGET;
      chunks.push(cur.slice(0, cut).trim());
      cur = cur.slice(Math.max(0, cut - OVERLAP)).trim();
    }
  }
  if (cur.trim().length > 40) chunks.push(cur.trim());
  return chunks;
}

export async function ingestDocument(documentId: string, courseId: string, fileName: string, data: Uint8Array) {
  try {
    // Idempotent: a retry starts from a clean slate.
    await db.update(schema.documents).set({ status: "processing", error: null }).where(eq(schema.documents.id, documentId));
    await db.delete(schema.chunks).where(eq(schema.chunks.documentId, documentId));
    const pages = await extractPages(fileName, data);
    const rows: { page: number; position: number; content: string }[] = [];
    pages.forEach((text, i) => chunkPage(text).forEach((content, j) => rows.push({ page: i + 1, position: j, content })));
    if (rows.length === 0) throw new Error("Não foi possível extrair texto (PDF digitalizado sem OCR?)");

    const vectors = await embedPassages(rows.map((r) => r.content));
    for (let i = 0; i < rows.length; i += 200) {
      await db.insert(schema.chunks).values(
        rows.slice(i, i + 200).map((r, k) => ({ ...r, documentId, courseId, embedding: vectors[i + k] })),
      );
    }
    await db.update(schema.documents).set({ status: "ready", pages: pages.length }).where(eq(schema.documents.id, documentId));
    return { pages: pages.length, chunks: rows.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.update(schema.documents).set({ status: "failed", error: message }).where(eq(schema.documents.id, documentId));
    throw err;
  }
}
