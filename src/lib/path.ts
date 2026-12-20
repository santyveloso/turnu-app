import type { Tone } from "@/components/nav-items";
import type { CalcKind } from "./calc";

// The learning path. Calculation units work offline (no AI, no materials);
// sebenta units are derived from the UC's documents at request time.

export type NodeDef = {
  key: string;
  title: string;
  kind: "calc" | "doc" | "topic";
  topicId?: string;
  calcKinds?: CalcKind[];
  level?: number;
  docId?: string;
  pages?: [number, number];
  emoji: string;
};

export type Unit = { id: string; title: string; subtitle: string; tone: Tone; nodes: NodeDef[] };

const calc = (kinds: CalcKind[], level: number, title: string, emoji: string): NodeDef => ({
  key: `calc:${kinds.join("+")}:${level}`,
  kind: "calc",
  calcKinds: kinds,
  level,
  title,
  emoji,
});

export const CALC_UNITS: Unit[] = [
  {
    id: "u1",
    title: "Primeiras doses",
    subtitle: "Volume a administrar e dose por peso",
    tone: "yellow",
    nodes: [
      calc(["volume"], 1, "Ampolas simples", "💉"),
      calc(["volume"], 2, "Doses partidas", "💉"),
      calc(["peso"], 1, "mg/kg", "⚖️"),
      calc(["peso"], 2, "Pesos com decimais", "⚖️"),
      calc(["volume", "peso"], 2, "Revisão da unidade", "⭐"),
    ],
  },
  {
    id: "u2",
    title: "Soros e perfusões",
    subtitle: "Bomba infusora e gotas por minuto",
    tone: "blue",
    nodes: [
      calc(["bomba"], 1, "ml/h na bomba", "🧪"),
      calc(["gotas"], 1, "Macrogotas", "💧"),
      calc(["bomba"], 2, "Tempos esquisitos", "⏱️"),
      calc(["gotas"], 2, "Microgotas", "💧"),
      calc(["bomba", "gotas"], 2, "Revisão da unidade", "⭐"),
    ],
  },
  {
    id: "u3",
    title: "Preparar medicação",
    subtitle: "Reconstituição de pós e diluições",
    tone: "pink",
    nodes: [
      calc(["reconstituicao"], 1, "Do pó ao ml", "🧴"),
      calc(["reconstituicao"], 2, "Doses fracionadas", "🧴"),
      calc(["reconstituicao", "volume", "peso"], 2, "Revisão da unidade", "⭐"),
    ],
  },
  {
    id: "u4",
    title: "Cuidados intensivos",
    subtitle: "Aminas em µg/kg/min",
    tone: "purple",
    nodes: [
      calc(["perfusao"], 1, "µg/kg/min", "❤️‍🩹"),
      calc(["perfusao"], 2, "Pesos reais", "❤️‍🩹"),
      calc(["volume", "peso", "bomba", "gotas", "reconstituicao", "perfusao"], 2, "Exame final", "🏆"),
    ],
  },
];

const DOC_TONES: Tone[] = ["green", "orange", "blue", "pink", "purple", "yellow"];
const PAGES_PER_NODE = 6;

export function docUnits(docs: { id: string; title: string; pages: number }[]): Unit[] {
  return docs.map((d, i) => {
    const nodes: NodeDef[] = [];
    for (let p = 1; p <= Math.max(1, d.pages) && nodes.length < 10; p += PAGES_PER_NODE) {
      const end = Math.min(d.pages || 1, p + PAGES_PER_NODE - 1);
      nodes.push({ key: `doc:${d.id}:${p}-${end}`, kind: "doc", docId: d.id, pages: [p, end], title: `Páginas ${p}–${end}`, emoji: "📖" });
    }
    return { id: d.id, title: d.title, subtitle: `${d.pages} páginas · ${nodes.length} sessões`, tone: DOC_TONES[i % DOC_TONES.length], nodes };
  });
}

export function parseKey(key: string): NodeDef | null {
  const [kind, a, b] = key.split(":");
  if (kind === "calc") {
    for (const u of CALC_UNITS) for (const n of u.nodes) if (n.key === key) return n;
    return null;
  }
  if (kind === "doc" && /^[0-9a-f-]{36}$/.test(a) && /^\d+-\d+$/.test(b)) {
    const [p, e] = b.split("-").map(Number);
    return { key, kind: "doc", docId: a, pages: [p, e], title: `Páginas ${p}–${e}`, emoji: "📖" };
  }
  if (kind === "topic" && /^[0-9a-f-]{36}$/.test(a)) return { key, kind: "topic", topicId: a, title: "Tópico", emoji: "📖" };
  if (key === "review") return { key, kind: "doc", title: "Revisão do dia", emoji: "🧠" };
  return null;
}

export type NodeState = "done" | "current" | "locked";

/** Sequential unlocking across the given units: everything up to the first unfinished node is open. */
export function states(units: Unit[], done: Set<string>): Map<string, NodeState> {
  const out = new Map<string, NodeState>();
  let current = false;
  for (const u of units)
    for (const n of u.nodes) {
      if (done.has(n.key)) out.set(n.key, "done");
      else if (!current) {
        out.set(n.key, "current");
        current = true;
      } else out.set(n.key, "locked");
    }
  return out;
}

export function nextKey(units: Unit[], done: Set<string>, after?: string) {
  const all = units.flatMap((u) => u.nodes);
  const i = after ? all.findIndex((n) => n.key === after) : -1;
  return all.slice(i + 1).find((n) => !done.has(n.key))?.key ?? all.find((n) => !done.has(n.key))?.key ?? null;
}

export type TopicRow = {
  id: string;
  title: string;
  documentId: string | null;
  docTitle: string | null;
  source: "doc" | "programa";
  examWeight: number;
  pageStart: number | null;
  pageEnd: number | null;
  unitTitle: string | null;
};

const TOPIC_EMOJI = ["📖", "🫀", "🧠", "🫁", "🧪", "🦠", "💊", "🩺", "🧬", "📋"];

/** One unit per sebenta (its extracted topics), then the official programme as a final unit. */
export function topicUnits(rows: TopicRow[], courseName: string): Unit[] {
  const byDoc = new Map<string, TopicRow[]>();
  const programa: TopicRow[] = [];
  for (const r of rows) {
    if (r.source === "programa" || !r.documentId) programa.push(r);
    else byDoc.set(r.documentId, [...(byDoc.get(r.documentId) ?? []), r]);
  }
  const node = (r: TopicRow, i: number): NodeDef => ({
    key: `topic:${r.id}`,
    kind: "topic",
    topicId: r.id,
    title: r.title,
    emoji: r.examWeight > 1 ? "⭐" : TOPIC_EMOJI[i % TOPIC_EMOJI.length],
  });
  const units: Unit[] = [...byDoc.values()].map((list, i) => ({
    id: list[0].documentId!,
    title: list[0].docTitle ?? "Sebenta",
    subtitle: `${list.length} tópicos extraídos da tua sebenta`,
    tone: DOC_TONES[i % DOC_TONES.length],
    nodes: list.map(node),
  }));
  // Official programme: one unit per chapter of the UC's ficha.
  const chapters = new Map<string, TopicRow[]>();
  for (const r of programa) chapters.set(r.unitTitle ?? `Programa de ${courseName}`, [...(chapters.get(r.unitTitle ?? `Programa de ${courseName}`) ?? []), r]);
  let i = units.length;
  for (const [title, list] of chapters) {
    units.push({
      id: `programa:${title}`,
      title,
      subtitle: "Programa oficial da UC",
      tone: DOC_TONES[i++ % DOC_TONES.length],
      nodes: list.map(node),
    });
  }
  return units;
}
