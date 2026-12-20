"use client";

import clsx from "clsx";
import { useEffect, useMemo, useRef } from "react";
import { onScreen, prefersReducedMotion, seeded } from "./motion";

// The palette of the approved prototype (stronger than the soft block-* fills on purpose: this is a reward).
const COLORS = ["#f5d06a", "#ef8a6f", "#b9b3f0", "#7fd3a6", "#4a5bd4", "#fbefc9", "#ffffff", "#e6e8fb"];

/** One tile: background colour, a shape in a second colour, and a starting quarter-turn. */
type Tile = { bg: string; fg: string; shape: number; turn: number };

/** Only the quarter-circle curve, filled on either side of the arc: the azulejo the wall is made of. */
function Shape({ shape, fg }: { shape: number; fg: string }) {
  return shape === 0 ? <path d="M0 0H100A100 100 0 0 1 0 100Z" fill={fg} /> : <path d="M0 100A100 100 0 0 1 100 0V100Z" fill={fg} />;
}

/**
 * A wall of Bauhaus tiles. Every `every` ms one visible tile turns 90° on its own centre, left or right,
 * like an azulejo being turned in place; hovering a tile turns it too. Static with reduced motion,
 * and paused while off screen or in a background tab.
 */
export function Bauhaus({ count = 30, every = 600, tile = 76, seed = 3, className }: { count?: number; every?: number; tile?: number; seed?: number; className?: string }) {
  const wall = useRef<HTMLDivElement>(null);
  // Seeded, so the server and the first client render draw the same wall.
  const tiles = useMemo<Tile[]>(() => {
    const r = seeded(seed);
    return Array.from({ length: count }, () => {
      const bg = COLORS[Math.floor(r() * COLORS.length)];
      let fg = COLORS[Math.floor(r() * COLORS.length)];
      while (fg === bg) fg = COLORS[Math.floor(r() * COLORS.length)];
      return { bg, fg, shape: Math.floor(r() * 2), turn: Math.floor(r() * 4) * 90 };
    });
  }, [count, seed]);

  useEffect(() => {
    const el = wall.current;
    if (!el) return;
    const reduce = prefersReducedMotion();
    const angle = new WeakMap<Element, number>();
    const busy = new WeakSet<Element>();

    const turn = (t: HTMLElement, dir: 1 | -1) => {
      if (busy.has(t) || reduce) return;
      busy.add(t);
      const from = angle.get(t) ?? 0;
      const to = from + 90 * dir;
      angle.set(t, to);
      t.style.zIndex = "1";
      // Shrinks mid-turn so its corners don't cover the neighbours, then settles with a small overshoot.
      const a = t.animate(
        [
          { transform: `rotate(${from}deg) scale(1)` },
          { transform: `rotate(${from + 45 * dir}deg) scale(.78)`, offset: 0.45 },
          { transform: `rotate(${to + 6 * dir}deg) scale(1.02)`, offset: 0.8 },
          { transform: `rotate(${to}deg) scale(1)` },
        ],
        { duration: 620, easing: "cubic-bezier(.45,0,.25,1)" },
      );
      t.style.transform = `rotate(${to}deg)`;
      a.onfinish = a.oncancel = () => {
        t.style.zIndex = "";
        busy.delete(t);
      };
    };

    const visible = () => {
      const box = el.getBoundingClientRect();
      return [...el.children].filter((c): c is HTMLElement => {
        const r = c.getBoundingClientRect();
        return r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom;
      });
    };

    const onEnter = (e: PointerEvent) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tile]");
      if (!t) return;
      const r = t.getBoundingClientRect();
      turn(t, e.clientX < r.left + r.width / 2 ? 1 : -1);
    };
    el.addEventListener("pointerover", onEnter);

    let timer: ReturnType<typeof setInterval> | undefined;
    const stopWatching = onScreen(el, (on) => {
      clearInterval(timer);
      if (!on || reduce) return;
      timer = setInterval(() => {
        if (document.hidden) return;
        const list = visible();
        if (list.length) turn(list[Math.floor(Math.random() * list.length)], Math.random() < 0.5 ? -1 : 1);
      }, every);
    });
    return () => {
      clearInterval(timer);
      stopWatching();
      el.removeEventListener("pointerover", onEnter);
    };
  }, [every]);

  return (
    <div
      ref={wall}
      aria-hidden="true"
      className={clsx("absolute inset-0 isolate grid content-center overflow-hidden bg-edge", className)}
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${tile}px, 1fr))` }}
    >
      {tiles.map((t, i) => (
        <div key={i} data-tile className="aspect-square will-change-transform">
          <svg viewBox="0 0 100 100" className="block size-full">
            <rect width="100" height="100" fill={t.bg} />
            <g transform={`rotate(${t.turn} 50 50)`}>
              <Shape shape={t.shape} fg={t.fg} />
            </g>
          </svg>
        </div>
      ))}
    </div>
  );
}
