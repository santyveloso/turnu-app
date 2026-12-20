/** Small helpers shared by the animated card backgrounds. */

export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Deterministic PRNG (mulberry32), so server and client draw the same first frame. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calls `cb(true/false)` as the element enters or leaves the viewport. Returns the cleanup. */
export function onScreen(el: Element, cb: (on: boolean) => void) {
  if (typeof IntersectionObserver === "undefined") {
    cb(true);
    return () => {};
  }
  const io = new IntersectionObserver(([e]) => cb(e.isIntersecting));
  io.observe(el);
  return () => io.disconnect();
}
