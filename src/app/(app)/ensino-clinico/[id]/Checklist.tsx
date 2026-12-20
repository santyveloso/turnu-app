"use client";

import clsx from "clsx";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import type { ProcedureGuide } from "@/db/schema";
import { SourceChip } from "@/components/ui";

export function Checklist({ id, steps }: { id: string; steps: ProcedureGuide["steps"] }) {
  const key = `turnu:check:${id}`;
  const [done, setDone] = useState<boolean[]>(() => steps.map(() => false));
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      // Restoring from localStorage after hydration is intentional (no server copy of this state).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved) && saved.length === steps.length) setDone(saved);
    } catch {}
  }, [key, steps.length]);

  function toggle(i: number) {
    setDone((d) => {
      const next = d.map((x, k) => (k === i ? !x : x));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  const n = done.filter(Boolean).length;
  return (
    <section className="card grid gap-3">
      <div className="flex items-center justify-between">
        <div className="label mb-0">Passos</div>
        <span className="text-xs text-ink-3 tabular-nums">
          {n}/{steps.length}
        </span>
      </div>
      <ol className="grid gap-2">
        {steps.map((s, i) => (
          <li key={i} className={clsx("rounded-xl border transition", done[i] ? "border-ok/40 bg-ok-soft/50" : "border-line")}>
            <div className="flex items-start gap-3 p-3">
              <button
                onClick={() => toggle(i)}
                aria-label={done[i] ? "Desmarcar" : "Marcar como feito"}
                className={clsx(
                  "mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-2 transition",
                  done[i] ? "border-ok bg-ok text-white" : "border-line hover:border-brand",
                )}
              >
                {done[i] && <Check size={14} strokeWidth={3} />}
              </button>
              <button onClick={() => setOpen(open === i ? null : i)} className="flex-1 text-left">
                <span className={clsx("text-[15px]", done[i] && "text-ink-2 line-through decoration-ink-3/40")}>
                  <span className="mr-1.5 font-semibold text-ink-3 tabular-nums">{i + 1}.</span>
                  {s.step}
                </span>
                {open === i && (
                  <span className="mt-2 block text-sm text-ink-2">
                    <span className="font-semibold">Porquê: </span>
                    {s.why}
                    {s.source && (
                      <span className="mt-2 block">
                        <SourceChip source={s.source} />
                      </span>
                    )}
                  </span>
                )}
              </button>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink-3">Toca num passo para ver a fundamentação e a fonte.</p>
    </section>
  );
}
