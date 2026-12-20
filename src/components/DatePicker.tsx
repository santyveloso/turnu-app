"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Month grid in the app's style (Monday-first), only future dates selectable. */
export function DatePicker({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [view, setView] = useState(() => {
    const d = value ? new Date(`${value}T12:00:00`) : today;
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const lead = (view.getDay() + 6) % 7;
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => new Date(view.getFullYear(), view.getMonth(), i + 1))];
  const canBack = view > new Date(today.getFullYear(), today.getMonth(), 1);

  return (
    <div className="rounded-3xl border-2 border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          disabled={!canBack}
          onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}
          className="grid size-9 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30"
          aria-label="Mês anterior"
        >
          <ChevronLeft size={18} strokeWidth={3} />
        </button>
        <span className="font-display text-lg font-black capitalize">
          {MONTHS[view.getMonth()]} {view.getFullYear()}
        </span>
        <button
          type="button"
          onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}
          className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
          aria-label="Mês seguinte"
        >
          <ChevronRight size={18} strokeWidth={3} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
          <span key={i} className="pb-1 text-xs font-black text-ink-3">
            {d}
          </span>
        ))}
        {cells.map((d, i) =>
          d ? (
            <button
              key={i}
              type="button"
              disabled={d < today}
              onClick={() => onChange(iso(d))}
              className={clsx(
                "aspect-square rounded-xl text-sm font-extrabold transition",
                iso(d) === value
                  ? "animate-bounce-in bg-brand text-white shadow-[0_3px_0_var(--brand-deep)]"
                  : iso(d) === iso(today)
                    ? "border-2 border-brand text-brand"
                    : "hover:bg-surface-2 disabled:text-ink-3/40 disabled:hover:bg-transparent",
              )}
            >
              {d.getDate()}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </div>
  );
}
