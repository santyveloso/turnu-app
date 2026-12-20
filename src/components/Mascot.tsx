import clsx from "clsx";

export type Mood = "happy" | "wow" | "sleepy" | "sad" | "wink";
export type Pose = "welcome" | "focus" | "cheer";

/** The capsule's name: a bolus is a single dose given at once. */
export const MASCOT_NAME = "Bolus";

export const MASCOT_COLORS = {
  blue: "#4a5bd4",
  pink: "#f2629a",
  green: "#22b573",
  purple: "#8b5cf6",
  orange: "#ff8a3d",
  yellow: "#f5b82e",
} as const;
export type MascotColor = keyof typeof MASCOT_COLORS;

const INK = "#22212b";
const capOf = (color?: string) => MASCOT_COLORS[color as MascotColor] ?? MASCOT_COLORS.blue;

/** Capsule body in a 100×100 box, upright. Eyes can look down for the focus pose. */
function Capsule({ mood, cap, look = 0, blink = true }: { mood: Mood; cap: string; look?: number; blink?: boolean }) {
  const ey = 60 + look;
  return (
    <>
      <rect x="24" y="8" width="52" height="84" rx="26" fill="#fff" stroke={INK} strokeWidth="4" />
      <path d="M24 50 V34 a26 26 0 0 1 52 0 V50 Z" fill={cap} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 50 H76" stroke={INK} strokeWidth="4" />
      <path d="M34 22 q4 -6 11 -7" stroke="#fff" strokeOpacity=".7" strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse cx="34" cy={68 + look / 2} rx="5" ry="3.2" fill="#ffb3cf" />
      <ellipse cx="66" cy={68 + look / 2} rx="5" ry="3.2" fill="#ffb3cf" />
      <g className={blink && (mood === "happy" || mood === "wow") ? "mascot-eyes" : undefined}>
        {mood === "sleepy" ? (
          <>
            <path d={`M36 ${ey + 1} q4 3 8 0`} stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none" />
            <path d={`M56 ${ey + 1} q4 3 8 0`} stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none" />
          </>
        ) : mood === "wink" ? (
          <>
            <circle cx="40" cy={ey} r="3.6" fill={INK} />
            <path d={`M56 ${ey + 1} q4 -3 8 0`} stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <circle cx="40" cy={ey} r={mood === "wow" ? 4.4 : 3.6} fill={INK} />
            <circle cx="60" cy={ey} r={mood === "wow" ? 4.4 : 3.6} fill={INK} />
            <circle cx="41.3" cy={ey - 1.4} r="1.2" fill="#fff" />
            <circle cx="61.3" cy={ey - 1.4} r="1.2" fill="#fff" />
          </>
        )}
      </g>
      {mood === "wow" ? (
        <ellipse cx="50" cy={73 + look / 2} rx="4" ry="5" fill={INK} />
      ) : mood === "sad" ? (
        <path d={`M44 ${76 + look / 2} q6 -6 12 0`} stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none" />
      ) : mood === "sleepy" ? (
        <path d={`M46 ${73 + look / 2} h8`} stroke={INK} strokeWidth="3.4" strokeLinecap="round" />
      ) : (
        <path d={`M43 ${70 + look / 2} q7 8 14 0`} stroke={INK} strokeWidth="3.4" strokeLinecap="round" fill="none" />
      )}
    </>
  );
}

/** Turnu's capsule, small and posture-free: logo, avatars, inline reactions. */
export function Mascot({
  mood = "happy",
  size = 64,
  color = "blue",
  className,
  blink = false,
}: {
  mood?: Mood;
  size?: number;
  color?: string;
  className?: string;
  blink?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={clsx("shrink-0", className)} aria-hidden>
      <g transform="rotate(-18 50 50)">
        <Capsule mood={mood} cap={capOf(color)} blink={blink} />
      </g>
    </svg>
  );
}

/**
 * Bolus with a body language of its own. Three registers, each tied to a real moment:
 * welcome (arriving / empty states), focus (studying with you), cheer (a result).
 */
export function Bolus({
  pose,
  mood,
  size = 120,
  color = "blue",
  className,
}: {
  pose: Pose;
  mood?: Mood;
  size?: number;
  color?: string;
  className?: string;
}) {
  const cap = capOf(color);
  const arm = { stroke: INK, strokeWidth: 4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  const hand = { fill: "#fff", stroke: INK, strokeWidth: 3.5 };
  return (
    <svg width={size} height={size} viewBox="0 0 140 140" className={clsx("shrink-0 overflow-visible", className)} aria-hidden data-pose={pose}>
      <ellipse cx="70" cy="131" rx={pose === "cheer" ? 20 : 26} ry="4" fill={INK} opacity=".08" />
      {pose === "welcome" && (
        <>
          <path d="M40 78 q-14 10 -14 26" {...arm} />
          <circle cx="26" cy="106" r="5" {...hand} />
          <g className="bolus-wave">
            <path d="M99 70 q16 -8 20 -30" {...arm} />
            <circle cx="119" cy="38" r="5.5" {...hand} />
          </g>
          <g transform="translate(20 22) rotate(-8 50 50)">
            <Capsule mood={mood ?? "happy"} cap={cap} />
          </g>
        </>
      )}
      {pose === "focus" && (
        <>
          <g transform="translate(18 14) rotate(12 50 50)">
            <Capsule mood={mood ?? "happy"} cap={cap} look={4} blink={false} />
          </g>
          {/* index card held in front, pencil in the other hand */}
          <g transform="rotate(-6 70 112)">
            <rect x="40" y="98" width="62" height="34" rx="5" fill="#fffdf9" stroke={INK} strokeWidth="3.5" />
            <path d="M48 109 h34 M48 117 h44 M48 125 h24" stroke="#4a5bd4" strokeOpacity=".55" strokeWidth="2.6" strokeLinecap="round" />
          </g>
          <path d="M44 82 q-8 12 0 20" {...arm} />
          <path d="M96 86 q12 6 10 18" {...arm} />
          <path d="M104 104 l12 -14" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <path d="M104 104 l12 -14" stroke="#f0cf94" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {pose === "cheer" && (
        <>
          <path d="M14 30 l8 6 M20 14 l4 10 M126 30 l-8 6 M120 14 l-4 10" stroke="#f5d06a" strokeWidth="4" strokeLinecap="round" className="bolus-spark" />
          <path d="M42 64 q-14 -10 -16 -30" {...arm} />
          <circle cx="26" cy="32" r="5.5" {...hand} />
          <path d="M98 64 q14 -10 16 -30" {...arm} />
          <circle cx="114" cy="32" r="5.5" {...hand} />
          <g transform="translate(20 22) rotate(-4 50 50)">
            <Capsule mood={mood ?? "happy"} cap={cap} blink={false} />
          </g>
        </>
      )}
    </svg>
  );
}

/** Speech bubble next to the mascot. */
export function Says({
  children,
  mood = "happy",
  size = 72,
  color,
}: {
  children: React.ReactNode;
  mood?: Mood;
  size?: number;
  color?: string;
}) {
  return (
    <div className="flex items-end gap-3">
      <Mascot mood={mood} size={size} color={color} />
      <div className="relative mb-3 rounded-2xl rounded-bl-md border-2 border-edge bg-surface px-4 py-2.5 text-[15px] font-bold text-ink">
        {children}
      </div>
    </div>
  );
}
