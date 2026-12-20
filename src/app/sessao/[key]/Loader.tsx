import { Lightbulb } from "lucide-react";
import { Bolus } from "@/components/Mascot";

/** Shown while the AI writes a topic session (first open only; later opens come from the cache). */
export function Loader({ title, basis, color }: { title?: string; basis?: "sebenta" | "programa"; color?: string }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <Bolus pose="focus" color={color} size={120} />
        <p className="font-study text-[2.2rem] leading-none">A preparar a tua sessão…</p>
        <p className="font-semibold text-ink-2">
          {basis === "sebenta"
            ? "Estou a ler a tua sebenta e a escrever as perguntas."
            : basis === "programa"
              ? "Ainda não há sebenta desta UC: estou a escrever as perguntas a partir do programa oficial."
              : "Estou a escrever as perguntas deste tópico."}{" "}
          Da primeira vez demora uns segundos.
        </p>
        <div className="card mt-1 flex gap-3 px-5 py-3 text-left text-[15px] font-bold text-ink-2">
          <Lightbulb size={20} className="mt-0.5 shrink-0 text-ink" aria-hidden="true" />
          <span>Enquanto esperas: lembra-te de 3 coisas que já sabes sobre {title ? <span className="text-ink">{title}</span> : "este tópico"}. Puxar pela memória antes das perguntas ajuda a fixar.</span>
        </div>
        <div className="h-3 w-56 overflow-hidden rounded-full border-2 border-edge bg-surface" role="progressbar" aria-label="A preparar a sessão">
          <div className="h-full w-1/3 animate-[loadbar_1.4s_ease-in-out_infinite] rounded-full bg-brand" />
        </div>
      </div>
    </main>
  );
}
