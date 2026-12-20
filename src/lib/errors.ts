/**
 * What a failed action may show the student. Our own errors carry a message written for them; database and
 * driver errors (Drizzle "Failed query: …", pg errors with a SQLSTATE code) would leak SQL, ids and params,
 * so they are logged on the server and replaced by a generic line.
 */
export function publicMessage(e: unknown): string {
  const generic = "Algo correu mal. Tenta outra vez.";
  if (!(e instanceof Error)) return generic;
  const internal =
    e.name === "DrizzleQueryError" ||
    e.message.startsWith("Failed query") ||
    typeof (e as { code?: unknown }).code === "string" ||
    (e.cause instanceof Error && typeof (e.cause as { code?: unknown }).code === "string");
  if (internal) {
    console.error("[turnu]", e);
    return generic;
  }
  return e.message;
}
