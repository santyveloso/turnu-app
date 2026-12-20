import clsx from "clsx";

const INK = "var(--edge)";

type Face = "ask" | "lines" | "check" | "blank";
const DECK: { x: number; turn: number; fill: string; face: Face; delay: string }[] = [
  { x: 40, turn: -9, fill: "var(--block-lavender)", face: "lines", delay: "-.4s" },
  { x: 118, turn: 7, fill: "#fffdf9", face: "check", delay: "-1.9s" },
  { x: 196, turn: -5, fill: "var(--mint)", face: "blank", delay: "-1.1s" },
  { x: 274, turn: 9, fill: "var(--block-ochre)", face: "lines", delay: "-2.6s" },
  { x: 350, turn: -3, fill: "#fffdf9", face: "ask", delay: "0s" },
  { x: 426, turn: 8, fill: "var(--block-lavender)", face: "lines", delay: "-1.5s" },
  { x: 504, turn: -8, fill: "var(--block-rose)", face: "check", delay: "-.8s" },
  { x: 582, turn: 6, fill: "var(--mint)", face: "lines", delay: "-2.2s" },
  { x: 660, turn: -6, fill: "#fffdf9", face: "ask", delay: "-1.2s" },
];

function Face({ face }: { face: Face }) {
  if (face === "ask") return <text x="0" y="-38" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="34" fill="var(--brand)">?</text>;
  if (face === "check") return <path d="M-11 -52 l8 8 l15 -17" fill="none" stroke="var(--ok)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />;
  if (face === "lines") return <path d="M-18 -66 h36 M-18 -55 h26 M-18 -44 h32" stroke="var(--brand)" strokeOpacity=".45" strokeWidth="3" strokeLinecap="round" />;
  return null;
}

/**
 * Banner for the review card: a spread deck of flashcards rising from the bottom edge, each rocking gently.
 * Fills any width (the sides crop on narrow screens). Pure SVG + CSS; still with reduced motion.
 */
export function CardFan({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 700 100" preserveAspectRatio="xMidYMax slice" aria-hidden="true" className={clsx("absolute inset-0 size-full", className)}>
      <defs>
        <pattern id="fan-dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.4" fill={INK} opacity=".13" />
        </pattern>
      </defs>
      <rect width="700" height="100" fill="var(--block-clay)" />
      <rect width="700" height="100" fill="url(#fan-dots)" />

      {DECK.map((c) => (
        <g key={c.x} transform={`translate(${c.x} 124) rotate(${c.turn})`}>
          <g className="card-sway" style={{ animationDelay: c.delay }}>
            <rect x="-28" y="-96" width="56" height="94" rx="8" fill={c.fill} stroke={INK} strokeWidth="3" />
            <Face face={c.face} />
          </g>
        </g>
      ))}

      <path d="M157 20 l0 12 M151 26 l12 0" stroke="var(--sun)" strokeWidth="3.5" strokeLinecap="round" className="animate-float" />
      <circle cx="312" cy="18" r="5" fill="var(--mint)" stroke={INK} strokeWidth="2.2" className="animate-float" style={{ animationDelay: "-1.3s" }} />
      <path d="M465 16 l0 12 M459 22 l12 0" stroke="var(--brand)" strokeWidth="3.5" strokeLinecap="round" className="animate-float" style={{ animationDelay: "-2.1s" }} />
      <circle cx="622" cy="20" r="5" fill="var(--sun)" stroke={INK} strokeWidth="2.2" className="animate-float" style={{ animationDelay: "-.7s" }} />
    </svg>
  );
}
