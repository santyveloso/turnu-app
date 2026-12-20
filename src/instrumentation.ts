import type { Instrumentation } from "next";

// Runs once per server start. Warms the local embedding model without delaying startup (not awaited),
// and drops action logs and server errors older than 90 days.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // TURNU_LAZY_EMBEDDINGS=1: load the model (~700 MB) only when a search or upload needs it, so a small
  // instance (Render free, 512 MB) can still boot and serve the pages that don't use it.
  if (process.env.TURNU_LAZY_EMBEDDINGS !== "1") {
    const { warmEmbeddings } = await import("./lib/embed");
    warmEmbeddings();
  }
  const { pruneLogs } = await import("./lib/events");
  void pruneLogs();
}

// Every server error goes to app_errors (route, message, stack; never the request body or query).
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logServerError } = await import("./lib/events");
  await logServerError(err, request, context);
};
