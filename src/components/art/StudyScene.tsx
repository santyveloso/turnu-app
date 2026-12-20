import clsx from "clsx";

const INK = "var(--edge)";

/**
 * Backdrop behind Bolus on the "next study" card: a dotted desk with an open sebenta, a stack of books,
 * floating sparks and, for a topic the student has already tried, a ring with their recent score.
 * Pure SVG + CSS (still with reduced motion).
 */
export function StudyScene({ pct, tone, className }: { pct?: number; tone?: "review"; className?: string }) {
  const ring = 2 * Math.PI * 22;
  const back = tone === "review" ? "var(--block-clay)" : "var(--block-lavender)";
  return (
    <>
      {/* The dotted backdrop fills the panel; the drawing below always fits whole and centred. */}
      <div
        className={clsx("absolute inset-0", className)}
        style={{ backgroundColor: back, backgroundImage: "radial-gradient(color-mix(in srgb, var(--edge) 13%, transparent) 1.4px, transparent 1.6px)", backgroundSize: "16px 16px" }}
      />
      <svg viewBox="0 0 260 260" preserveAspectRatio="xMidYMid meet" aria-hidden="true" className="absolute inset-0 size-full">
      {/* sun behind the mascot (Bolus is centred on top of it) */}
      <circle cx="130" cy="130" r="84" fill="#fffdf9" stroke={INK} strokeWidth="3" />
      <circle cx="130" cy="130" r="84" fill="var(--sun)" opacity=".35" />

      {/* stack of books, bottom left */}
      <g transform="translate(6 196)">
        <rect x="0" y="30" width="64" height="13" rx="3" fill="var(--coral)" stroke={INK} strokeWidth="3" />
        <rect x="6" y="17" width="56" height="13" rx="3" fill="var(--mint)" stroke={INK} strokeWidth="3" />
        <rect x="2" y="4" width="52" height="13" rx="3" fill="var(--brand)" stroke={INK} strokeWidth="3" />
        <path d="M10 10.5 h18" stroke="#fffdf9" strokeWidth="2.5" strokeLinecap="round" />
      </g>

      {/* open sebenta, bottom right */}
      <g transform="translate(184 210)">
        <path d="M0 6 q17 -10 34 0 v24 q-17 -10 -34 0 Z" fill="#fffdf9" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M34 6 q17 -10 34 0 v24 q-17 -10 -34 0 Z" fill="#fffdf9" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M7 12 q10 -4 20 0 M7 19 q10 -4 20 0 M41 12 q10 -4 20 0 M41 19 q10 -4 20 0" stroke="var(--brand)" strokeOpacity=".5" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>

      {/* sparks */}
      <path d="M26 30 l0 16 M18 38 l16 0" stroke="var(--sun)" strokeWidth="4.5" strokeLinecap="round" className="animate-float" />
      <circle cx="240" cy="160" r="7" fill="var(--mint)" stroke={INK} strokeWidth="2.5" className="animate-float" style={{ animationDelay: "-1.4s" }} />
      <path d="M22 122 l0 12 M16 128 l12 0" stroke="var(--brand)" strokeWidth="3.5" strokeLinecap="round" className="animate-float" style={{ animationDelay: "-2.2s" }} />

      {pct != null ? (
        // Recent score on this topic.
        <g transform="translate(224 38)">
          <g className="animate-float" style={{ animationDelay: "-.6s" }}>
          <circle r="30" fill="#fffdf9" stroke={INK} strokeWidth="3" />
          <circle r="22" fill="none" stroke="var(--line)" strokeWidth="7" />
          <circle
            r="22"
            fill="none"
            stroke={pct >= 80 ? "var(--ok)" : pct >= 60 ? "var(--sun)" : "var(--coral)"}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${(ring * Math.min(100, Math.max(0, pct))) / 100} ${ring}`}
            transform="rotate(-90)"
          />
          <text y="5" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="15" fill={INK}>{pct}%</text>
          </g>
        </g>
      ) : (
        // Something new: a light bulb.
        <g transform="translate(224 38)">
          <g className="animate-float" style={{ animationDelay: "-.6s" }}>
          <circle r="30" fill="#fffdf9" stroke={INK} strokeWidth="3" />
          <path d="M0 -16 a11 11 0 0 1 7 19.5 v5 h-14 v-5 a11 11 0 0 1 7 -19.5 Z" fill="var(--sun)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M-5 13 h10" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
          </g>
        </g>
      )}
      </svg>
    </>
  );
}
