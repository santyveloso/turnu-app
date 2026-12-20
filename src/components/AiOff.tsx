import { AI_OFF, AI_READY } from "@/lib/claude";

/** Shown where the AI is needed while there is no API key (test phase online). */
export function AiOff() {
  if (AI_READY) return null;
  return (
    <p role="status" className="rounded-2xl border-2 border-line bg-surface-2 px-4 py-3 text-sm font-bold text-ink-2">
      {AI_OFF} Podes carregar sebentas, fazer cálculos e explorar o resto da app.
    </p>
  );
}
