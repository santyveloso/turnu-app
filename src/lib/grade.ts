// Deterministic grading shared by the session UI (instant feedback) and the server (what actually counts).
import { check } from "./calc";
import type { SessionItem } from "./loop";

/** What the student did on one item. `null` response = "Não sei". */
export type Response =
  | { kind: "value"; value: string } // calc, cloze
  | { kind: "choice"; value: number } // mcq, tf (0 = verdadeiro)
  | { kind: "order"; value: number[] }
  | { kind: "self"; value: boolean } // flashcard: "sabia"
  | { kind: "recall" } // graded by the AI and stored on the run
  | null;

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9%,.\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const pieces = (s: string) =>
  s
    .split(/\s*(?:\||,|;|\s+e\s+|\s+ou\s+)\s*/i)
    .map(norm)
    .filter(Boolean);

/** true/false for objective items; null when the item needs the AI verdict (recall). */
export function gradeItem(item: SessionItem, r: Response): boolean | null {
  if (r === null) return false;
  switch (item.type) {
    case "calc":
      return r.kind === "value" && check(item.problem, r.value);
    case "mcq":
      return r.kind === "choice" && r.value === item.correct;
    case "tf":
      return r.kind === "choice" && (r.value === 0) === item.answer;
    case "cloze": {
      if (r.kind !== "value") return false;
      // Several blanks come joined with " | "; compare piece by piece so "a, b e c" matches "a | b | c".
      const got = pieces(r.value);
      return [item.answer, ...item.accept].some(
        (a) => norm(a) === norm(r.value) || (got.length > 1 && pieces(a).length === got.length && pieces(a).every((p, i) => p === got[i])),
      );
    }
    case "order":
      return r.kind === "order" && r.value.length === item.steps.length && r.value.every((p, i) => p === i);
    case "card":
      return r.kind === "self" && r.value;
    case "recall":
      return null;
  }
}
