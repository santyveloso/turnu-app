"use client";

import clsx from "clsx";
import { Flag } from "lucide-react";
import { useState, useTransition } from "react";
import { reportProblem } from "@/app/actions-outputs";

type Kind = "question" | "grading" | "tutor" | "source" | "other";

const REASONS: Record<Kind, string[]> = {
  question: ["A resposta certa está errada", "Pergunta confusa ou ambígua", "Não é matéria desta UC", "Outra coisa"],
  grading: ["Correção injusta", "Deu errado mas eu disse isso", "Pontos-chave errados", "Outra coisa"],
  tutor: ["Informação errada", "A fonte não diz isto", "Não respondeu ao que perguntei", "Outra coisa"],
  source: ["A fonte não diz isto", "Página errada", "Outra coisa"],
  other: ["Algo está mal", "Outra coisa"],
};

/** Small "Reportar" link that opens a one-tap reason picker. Reports land on /admin. */
export function ReportButton({ kind, context, className }: { kind: Kind; context: Record<string, unknown>; className?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (done) return <span className={clsx("text-xs font-bold text-ink-3", className)}>✓ {done}</span>;
  return (
    <span className={clsx("relative", className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 text-xs font-bold text-ink-3 hover:text-ink hover:underline">
        <Flag size={12} /> Reportar
      </button>
      {open && (
        <span className="animate-bounce-in absolute right-0 bottom-7 z-30 grid w-72 gap-2 panel rounded-2xl p-3 text-left text-ink">
          <span className="text-sm font-black">O que está mal?</span>
          {REASONS[kind].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={clsx("rounded-xl border-2 px-3 py-1.5 text-left text-sm font-bold", reason === r ? "border-brand bg-brand-soft" : "border-line hover:bg-surface-2")}
            >
              {r}
            </button>
          ))}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Detalhe (opcional)" className="input py-2 text-sm" />
          <button
            type="button"
            disabled={!reason || pending}
            onClick={() =>
              start(async () => {
                const r = await reportProblem({ kind, reason: reason!, note, context });
                setDone(r?.ok ? "Reportado" : (r?.error ?? "Falhou"));
                setOpen(false);
              })
            }
            className="btn-primary py-2 text-sm"
          >
            {pending ? "A enviar…" : "Enviar"}
          </button>
        </span>
      )}
    </span>
  );
}
