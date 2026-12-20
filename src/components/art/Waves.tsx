"use client";

import clsx from "clsx";
import { useEffect, useRef } from "react";
import { onScreen, prefersReducedMotion } from "./motion";

const W = 400;
const H = 300;

/** Smooth path through the points (Catmull-Rom turned into cubic Béziers). */
function smooth(pts: [number, number][]) {
  let d = `M${pts[0][0]} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0]} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/** One frame of every band at time `t` (seconds). */
function frame(n: number, t: number) {
  const gap = H / (n + 0.4);
  return Array.from({ length: n }, (_, k) => {
    const seed = k * 1.7 + 0.4;
    const y0 = gap * (k + 0.7);
    const par = 0.35 + k * 0.18; // nearer bands move faster
    const amp = 22 + 8 * Math.sin(t * 0.4 + seed); // and their height breathes
    const pts: [number, number][] = [];
    for (let x = -40; x <= W + 40; x += 40) {
      pts.push([x, y0 + amp * Math.sin(x / 70 + seed + t * par) + amp * 0.35 * Math.sin(x / 31 - t * par * 1.3 + seed * 2)]);
    }
    return `${smooth(pts)} L${W + 40} ${H + 40} L-40 ${H + 40}Z`;
  });
}

/**
 * Layered wavy bands with ink edges. `colors[0]` is the sky, the rest are bands from back to front.
 * Moves only while on screen, never with reduced motion.
 */
export function Waves({ colors, speed = 1, className }: { colors: string[]; speed?: number; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const bands = colors.slice(1);
  const first = frame(bands.length, 0);

  useEffect(() => {
    const el = svg.current;
    if (!el || prefersReducedMotion()) return;
    const paths = [...el.querySelectorAll("path")];
    let raf = 0;
    let t0 = 0;
    const draw = (now: number) => {
      t0 ||= now;
      const d = frame(paths.length, ((now - t0) / 1000) * speed);
      paths.forEach((p, i) => p.setAttribute("d", d[i]));
      raf = requestAnimationFrame(draw);
    };
    const stop = onScreen(el, (on) => {
      cancelAnimationFrame(raf);
      if (on) raf = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(raf);
      stop();
    };
  }, [speed]);

  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={clsx("absolute inset-0 size-full", className)}>
      <rect width={W} height={H} fill={colors[0]} />
      {bands.map((c, i) => (
        <path key={i} d={first[i]} fill={c} stroke="var(--edge)" strokeWidth="2.5" strokeLinejoin="round" />
      ))}
    </svg>
  );
}
