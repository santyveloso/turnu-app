"use client";

import { useEffect, useRef, useState } from "react";
import type { Week } from "@/lib/progress";

const W = 640;
const H = 220;
const PAD = { top: 16, right: 16, bottom: 30, left: 34 };

const fmt = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-PT", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Weekly evolution: topics mastered so far (mint area, left scale) and that week's accuracy (blue line, 0–100%).
 * Hand-drawn SVG, no chart library. Pointer or keyboard picks a week and shows its numbers below.
 */
export function Chart({ weeks, total }: { weeks: Week[]; total: number }) {
  // Start on the latest week that has sessions (the current week is often still empty on Monday).
  const lastWithData = weeks.findLastIndex((w) => w.pct !== null);
  const [sel, setSel] = useState(lastWithData >= 0 ? lastWithData : weeks.length - 1);
  const scroller = useRef<HTMLDivElement>(null);
  // On narrow screens the chart scrolls sideways: open it on the latest weeks, not the oldest.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, []);
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const maxSolid = Math.max(4, total, ...weeks.map((w) => w.solid));
  const x = (i: number) => PAD.left + (iw * i) / Math.max(weeks.length - 1, 1);
  const ySolid = (v: number) => PAD.top + ih - (ih * v) / maxSolid;
  const yPct = (v: number) => PAD.top + ih - (ih * v) / 100;

  const area = `M${x(0)},${ySolid(0)} ${weeks.map((w, i) => `L${x(i)},${ySolid(w.solid)}`).join(" ")} L${x(weeks.length - 1)},${ySolid(0)} Z`;
  const solidLine = weeks.map((w, i) => `${i ? "L" : "M"}${x(i)},${ySolid(w.solid)}`).join(" ");
  // The accuracy line skips weeks without sessions instead of dropping to zero.
  let pctLine = "";
  let pen = false;
  weeks.forEach((w, i) => {
    if (w.pct === null) return void (pen = false);
    pctLine += `${pen ? "L" : "M"}${x(i)},${yPct(w.pct)} `;
    pen = true;
  });

  const s = weeks[sel];
  return (
    <figure className="grid gap-3">
      <div ref={scroller} className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="min-w-[480px] w-full touch-none select-none"
          role="img"
          aria-label={`Evolução nas últimas ${weeks.length} semanas: ${weeks.at(-1)?.solid ?? 0} tópicos dominados agora.`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            setSel(Math.max(0, Math.min(weeks.length - 1, Math.round(((px - PAD.left) / iw) * (weeks.length - 1)))));
          }}
        >
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={yPct(v)} y2={yPct(v)} stroke="var(--line)" strokeWidth={1.5} strokeDasharray={v ? "4 5" : undefined} />
              <text x={PAD.left - 6} y={yPct(v) + 4} textAnchor="end" className="fill-ink-3 text-[11px] font-bold">
                {v}%
              </text>
            </g>
          ))}
          <path d={area} fill="var(--block-sage)" />
          <path d={solidLine} fill="none" stroke="var(--ok)" strokeWidth={3} strokeLinejoin="round" />
          <path d={pctLine} fill="none" stroke="var(--brand)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          <line x1={x(sel)} x2={x(sel)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--edge)" strokeWidth={1.5} strokeDasharray="3 4" />
          {weeks.map((w, i) => (
            <g key={w.start}>
              <circle cx={x(i)} cy={ySolid(w.solid)} r={i === sel ? 6 : 4} fill="var(--surface)" stroke="var(--ok)" strokeWidth={2.5} />
              {w.pct !== null && <circle cx={x(i)} cy={yPct(w.pct)} r={i === sel ? 6 : 4} fill="var(--surface)" stroke="var(--brand)" strokeWidth={2.5} />}
              {(weeks.length - 1 - i) % 2 === 0 && (
                <text x={x(i)} y={H - 8} textAnchor={i === weeks.length - 1 ? "end" : "middle"} className="fill-ink-3 text-[11px] font-bold">
                  {i === weeks.length - 1 ? "esta semana" : fmt(w.start)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-bold">
        <label className="sr-only" htmlFor="semana">Semana</label>
        <input
          id="semana"
          type="range"
          min={0}
          max={weeks.length - 1}
          value={sel}
          onChange={(e) => setSel(Number(e.target.value))}
          className="sr-only"
        />
        <span className="text-ink-2" aria-live="polite">
          {sel === weeks.length - 1 ? "Esta semana" : `Semana de ${fmt(s.start)}`}:
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-3 rounded-full border-2 border-ok bg-surface" aria-hidden="true" />
          {s.solid} {s.solid === 1 ? "tópico dominado" : "tópicos dominados"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-3 rounded-full border-2 border-brand bg-surface" aria-hidden="true" />
          {s.pct === null ? "sem sessões desta cadeira" : `${s.pct}% de acerto em ${s.sessions} ${s.sessions === 1 ? "sessão" : "sessões"}`}
        </span>
      </figcaption>
    </figure>
  );
}
