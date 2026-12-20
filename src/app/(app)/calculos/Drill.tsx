"use client";

import clsx from "clsx";
import { Check, Flame, Lightbulb, X } from "lucide-react";
import { useRef, useState } from "react";
import { recordCalc } from "@/app/actions";
import { confetti } from "@/components/Celebrate";
import { Mascot } from "@/components/Mascot";
import { CALC_KINDS, check, generateProblem, type CalcKind, type CalcProblem } from "@/lib/calc";

type Result = { ok: boolean; given: string };

const CHEERS = ["Boa!", "Certíssimo!", "Mão firme!", "Isso mesmo!", "Nem pestanejaste."];
const OOPS = ["Quase! Vê os passos.", "Acontece aos melhores", "Bora ver onde escorregou"];

export function Drill({ first, color }: { first: CalcProblem; color: string }) {
  const [kind, setKind] = useState<CalcKind | null>(null);
  // First problem comes from the server so SSR and hydration render the same numbers.
  const [problem, setProblem] = useState<CalcProblem>(first);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [score, setScore] = useState({ ok: 0, n: 0 });
  const [combo, setCombo] = useState(0);
  const [line, setLine] = useState("");
  const input = useRef<HTMLInputElement>(null);

  function next() {
    setProblem(generateProblem(kind));
    setValue("");
    setResult(null);
    setTimeout(() => input.current?.focus(), 0);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (result) return next();
    if (!value.trim()) return;
    const ok = check(problem, value);
    setResult({ ok, given: value });
    setScore((s) => ({ ok: s.ok + (ok ? 1 : 0), n: s.n + 1 }));
    const c = ok ? combo + 1 : 0;
    setCombo(c);
    setLine(ok ? CHEERS[Math.floor(Math.random() * CHEERS.length)] : OOPS[Math.floor(Math.random() * OOPS.length)]);
    await recordCalc(problem.kind, ok);
    if (ok && c > 0 && c % 5 === 0) confetti();
  }

  const label = CALC_KINDS.find((k) => k.kind === problem.kind);

  return (
    <div className="grid gap-5">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 md:mx-0 md:flex-wrap md:px-0">
        {[{ kind: null, label: "Misto" } as const, ...CALC_KINDS].map((k) => (
          <button
            key={k.label}
            onClick={() => {
              setKind(k.kind);
              setProblem(generateProblem(k.kind));
              setValue("");
              setResult(null);
            }}
            className={clsx(
              "chip shrink-0 px-4 py-1.5 transition",
              kind === k.kind ? "block-ochre shadow-[0_3px_0_var(--edge)]" : "bg-surface text-ink-2 hover:text-ink",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className={clsx("card grid gap-5 p-6 md:p-8", result && !result.ok && "animate-shake")}>
        <div className="flex items-center justify-between gap-3">
          <span className="chip block-ochre">{label?.label}</span>
          <div className="flex items-center gap-2">
            {combo >= 2 && (
              <span key={combo} className="chip block-ochre animate-bounce-in">
                <Flame size={14} strokeWidth={2.4} className="text-coral" aria-hidden="true" /> {combo} seguidas
              </span>
            )}
            <span className="text-sm font-extrabold text-ink-3 tabular-nums">
              {score.ok}/{score.n}
            </span>
          </div>
        </div>

        <p key={problem.statement} className="animate-slide-in min-h-16 text-lg leading-relaxed font-semibold md:text-xl">
          {problem.statement}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-64">
            <input
              ref={input}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="A tua resposta"
              readOnly={!!result}
              className={clsx(
                "input py-3.5 pr-24 text-xl font-black tabular-nums",
                result && (result.ok ? "!border-ok bg-ok-soft" : "!border-bad bg-bad-soft"),
              )}
            />
            <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm font-bold text-ink-3">{problem.unit}</span>
          </div>
          <button type="submit" className={clsx("px-7 py-3.5", result?.ok ? "btn-ok" : "btn-primary")}>
            {result ? "Próximo →" : "Verificar"}
          </button>
        </div>

        {result && (
          <div className={clsx("animate-bounce-in rounded-3xl p-4", result.ok ? "bg-ok-soft" : "bg-bad-soft")}>
            <div className="mb-3 flex items-center gap-3">
              <Mascot mood={result.ok ? "wow" : "sad"} color={color} size={52} />
              <div>
                <div className={clsx("flex items-center gap-1.5 font-display text-lg font-black", result.ok ? "text-ok" : "text-bad")}>
                  {result.ok ? <Check size={20} strokeWidth={3.5} /> : <X size={20} strokeWidth={3.5} />}
                  {line}
                </div>
                {!result.ok && (
                  <div className="text-sm font-bold text-ink-2">
                    Resposta certa: {problem.answer.toLocaleString("pt-PT")} {problem.unit}
                  </div>
                )}
              </div>
            </div>
            <ol className="grid gap-1.5">
              {problem.steps.map((s, i) => (
                <li key={s} className="flex gap-2.5 rounded-2xl bg-surface/70 px-3 py-2 text-[15px] font-semibold">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-black text-ink-3">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
        )}
        {!result && label && <p className="flex gap-1.5 text-sm font-semibold text-ink-2"><Lightbulb size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{label.hint}</p>}
      </form>
    </div>
  );
}
