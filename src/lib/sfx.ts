"use client";

// Tiny synthesized sound effects (no audio files). Muted state lives in localStorage.

let ctx: AudioContext | null = null;
const KEY = "turnu:muted";

export function isMuted() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(v: boolean) {
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {}
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.18) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime + start);
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

function play(fn: () => void) {
  if (isMuted() || typeof window === "undefined") return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") ctx.resume();
    fn();
  } catch {}
}

export const sfx = {
  right: () =>
    play(() => {
      tone(880, 0, 0.14, "triangle");
      tone(1318.5, 0.09, 0.22, "triangle");
    }),
  wrong: () =>
    play(() => {
      tone(220, 0, 0.18, "square", 0.07);
      tone(164.8, 0.12, 0.26, "square", 0.07);
    }),
  combo: (n: number) => play(() => tone(660 + Math.min(n, 10) * 60, 0, 0.12, "triangle", 0.12)),
  finish: () =>
    play(() => {
      [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, i * 0.11, 0.3, "triangle", 0.16));
    }),
  flame: () =>
    play(() => {
      tone(392, 0, 0.12, "sine", 0.14);
      tone(587.3, 0.1, 0.12, "sine", 0.14);
      tone(784, 0.2, 0.35, "sine", 0.16);
    }),
  tap: () => play(() => tone(1200, 0, 0.04, "sine", 0.05)),
};
