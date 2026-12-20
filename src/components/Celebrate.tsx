"use client";

import { useEffect, useState } from "react";

// Tiny event bus: any client component calls celebrate(xp) after an action; <XpLayer/> renders the pop.
const EVENT = "turnu:xp";

export const confetti = () => celebrate(0, { confetti: true });

export function celebrate(xp: number | undefined, opts: { confetti?: boolean } = {}) {
  if (!opts.confetti) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { xp, confetti: opts.confetti ?? false } }));
}

type Burst = { id: number; bits: { dx: number; dy: number; rot: number; color: string; delay: number }[] };

const COLORS = ["var(--brand)", "var(--flame)", "var(--gold)", "var(--pink-deep)", "var(--green-deep)", "var(--purple-deep)"];

export function XpLayer() {
  const [bursts, setBursts] = useState<Burst[]>([]);

  useEffect(() => {
    const on = (e: Event) => {
      const { xp, confetti } = (e as CustomEvent<{ xp: number; confetti: boolean }>).detail;
      const id = Date.now() + Math.random();
      // Points are intentionally not shown; `xp` only gates whether anything happened.
      void xp;
      if (confetti) {
        const bits = Array.from({ length: 28 }, (_, i) => ({
          dx: (Math.random() - 0.5) * 520,
          dy: -120 - Math.random() * 360,
          rot: (Math.random() - 0.5) * 720,
          color: COLORS[i % COLORS.length],
          delay: Math.random() * 120,
        }));
        setBursts((b) => [...b, { id, bits }]);
        setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 1600);
      }
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-50 h-0 md:bottom-16">
      {bursts.map((b) => (
        <div key={b.id} className="absolute left-1/2">
          {b.bits.map((bit, i) => (
            <span
              key={i}
              className="absolute block size-2.5 rounded-[3px]"
              style={
                {
                  background: bit.color,
                  "--dx": `${bit.dx}px`,
                  "--dy": `${bit.dy}px`,
                  "--rot": `${bit.rot}deg`,
                  animation: `confetti 1.2s cubic-bezier(.2,.7,.4,1) ${bit.delay}ms forwards`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      ))}
    </div>
  );
}
