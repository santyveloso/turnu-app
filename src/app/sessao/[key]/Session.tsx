"use client";

import clsx from "clsx";
import { ArrowRight, BookOpen, CalendarDays, Check, Flame, HelpCircle, Hourglass, Lightbulb, Loader2, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { completeSession, gradeRecall, reviewFlashcard, sessionStarted } from "@/app/actions";
import { confetti } from "@/components/Celebrate";
import { Bauhaus } from "@/components/art/Bauhaus";
import { Bolus } from "@/components/Mascot";
import { ReportButton } from "@/components/ReportButton";
import { MdLazy as Md } from "@/components/MdLazy";
import { SourceChip } from "@/components/ui";
import { diagnose } from "@/lib/calc";
import { gradeItem, type Response } from "@/lib/grade";
import type { SessionItem } from "@/lib/loop";
import { parseKey } from "@/lib/path";
import { isMuted, setMuted, sfx } from "@/lib/sfx";

type Q = SessionItem & { uid: number; ix: number; retry?: boolean; practiceCard?: boolean };
type Verdict = { ok: boolean; skipped?: boolean; partial?: boolean; ungraded?: boolean };
type Recall = { verdict: "certo" | "parcial" | "errado"; covered: string[]; missing: string[]; feedback: string };
type Outcome = { ix: number; response: Response; ok: boolean; partial?: boolean; ungraded?: boolean; label: string; item: SessionItem };
type Week = { label: string; done: boolean; today: boolean; future: boolean }[];
type Result = Awaited<ReturnType<typeof completeSession>> & {
  best: number;
  seconds: number;
  missed: string[];
  missedItems?: SessionItem[];
  title: string;
  practice?: boolean;
};

const CHEERS = ["Boa!", "Isso mesmo!", "Certíssimo!", "Impecável!", "Sabes isto!"];
const OOPS = ["Não foi desta", "Quase", "Vamos ver porquê"];

function labelOf(it: SessionItem) {
  if (it.label) return it.label;
  if (it.type === "calc") return it.problem.statement.match(/de ([a-zà-ú ]+?)[.,]/i)?.[1]?.trim() ?? "cálculo";
  if (it.type === "card") return it.front;
  return "pergunta";
}

/** Stable shuffle per item so re-renders don't reorder the tiles. */
function shuffled<T>(xs: T[], seed: number) {
  const a = xs.map((x, i) => ({ x, k: Math.sin(seed * 9301 + i * 49297) }));
  a.sort((p, q) => p.k - q.k);
  return a.map((p) => p.x);
}

/**
 * Extra practice asks the missed idea from another angle instead of repeating the exact question
 * the student just saw answered: open questions become "recall the key points" cards.
 */
function practiceVersion(it: SessionItem, i: number): Q {
  if (it.type === "recall")
    return {
      type: "card",
      id: `practice-${i}`,
      front: `Sem espreitar: quais são os pontos-chave de “${it.label ?? it.prompt}”?`,
      back: it.keyPoints.map((k) => `- ${k}`).join("\n"),
      source: it.source,
      label: it.label,
      topicId: it.topicId,
      uid: 5000 + i,
      ix: -1,
      practiceCard: true,
    };
  return { ...it, uid: 5000 + i, ix: -1 };
}

const PROMPT: Record<SessionItem["type"], string> = {
  calc: "Calcula",
  mcq: "Escolhe a resposta certa",
  tf: "Verdadeiro ou falso?",
  cloze: "Completa a frase",
  order: "Põe os passos pela ordem certa",
  recall: "Pergunta de frequência",
  card: "Lembras-te?",
};

export function Session({
  runId,
  sessionKey,
  title,
  items,
  color,
  week,
}: {
  runId: string;
  sessionKey: string;
  title: string;
  items: SessionItem[];
  color: string;
  week: Week;
}) {
  const router = useRouter();
  const [queue, setQueue] = useState<Q[]>(() => items.map((it, i) => ({ ...it, uid: i, ix: i })));
  const [pos, setPos] = useState(0);
  const [value, setValue] = useState("");
  // Cloze with several ___: one box per blank; `value` holds them joined (empty until every blank is filled).
  const [blanks, setBlanks] = useState<string[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [grading, setGrading] = useState(false);
  const [gradeFailed, setGradeFailed] = useState<string | null>(null);
  const [recall, setRecall] = useState<Recall | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [combo, setCombo] = useState(0);
  const [best, setBest] = useState(0);
  const [line, setLine] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [muted, setMute] = useState(false);
  const [why, setWhy] = useState(false);
  // "Repetir o que falhaste": replays the missed ideas without saving a second session.
  const [practice, setPractice] = useState(false);
  const [first, setFirst] = useState<Result | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const started = useRef(0);
  const feedback = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    started.current = Date.now();
    // Counted here, when the session is really on screen (pages are also rendered by prefetches and reloads).
    if (runId) void sessionStarted(runId).catch(() => {});
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the persisted mute pref after hydration
    setMute(isMuted());
  }, [runId]);

  // After a verdict: drop the focus ring from the answered field and bring the explanation into view.
  useEffect(() => {
    if (!verdict) return;
    input.current?.blur();
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    const el = feedback.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "end", behavior: smooth ? "smooth" : "auto" });
    }
  }, [verdict]);

  const item = queue[pos];
  const tiles = useMemo(() => (item?.type === "order" ? shuffled(item.steps.map((_, i) => i), item.uid + 1) : []), [item]);
  // MCQ display order (original indexes). A question that comes back gets its options reshuffled, so it can't be
  // answered by position; choice and grading always use the original index.
  const mcqOrder = useMemo(() => {
    if (item?.type !== "mcq") return [];
    const ids = item.options.map((_, i) => i);
    if (!item.retry) return ids;
    const order = shuffled(ids, item.uid + 7);
    return order.every((v, i) => v === i) ? [...order.slice(1), order[0]] : order;
  }, [item]);

  const ready =
    item?.type === "calc" || item?.type === "cloze" || item?.type === "recall"
      ? value.trim() !== ""
      : item?.type === "mcq" || item?.type === "tf"
        ? choice !== null
        : item?.type === "order"
          ? picked.length === item.steps.length
          : revealed;

  const judge = useCallback(
    (ok: boolean, response: Response, opts: { skipped?: boolean; partial?: boolean; ungraded?: boolean } = {}) => {
      if (!item || verdict) return;
      const { skipped = false, partial = false, ungraded = false } = opts;
      setVerdict({ ok, skipped, partial, ungraded });
      if (!item.retry) {
        const { uid, retry, ix, practiceCard, ...clean } = item;
        void uid;
        void retry;
        void practiceCard;
        setOutcomes((o) => [...o, { ix, response, ok, partial, ungraded, label: labelOf(item), item: clean }]);
      }
      if (ungraded) {
        // The AI couldn't grade it: not a mistake, no requeue, doesn't count.
        setLine("Fica por corrigir");
        sfx.tap();
      } else if (partial) {
        // Half-right is not an error: no requeue now, but it comes back tomorrow to consolidate.
        setCombo(0);
        setLine("Meio caminho");
        sfx.right();
      } else if (ok && item.retry) {
        // Second tries don't feed the streak: it only counts real first-attempt answers.
        setLine("Agora sim");
        sfx.right();
      } else if (ok) {
        const c = combo + 1;
        setCombo(c);
        setBest((b) => Math.max(b, c));
        setLine(CHEERS[Math.floor(Math.random() * CHEERS.length)]);
        if (c >= 3) sfx.combo(c);
        else sfx.right();
      } else {
        setCombo(0);
        setLine(skipped ? "Fica para a próxima volta" : OOPS[Math.floor(Math.random() * OOPS.length)]);
        sfx.wrong();
        // Mistakes come back at the end of this session (and on later days via the review queue).
        if (!item.retry) setQueue((q) => [...q, { ...item, uid: q.length + 1000, retry: true }]);
      }
      // Real flashcards (from the review queue) move on their own SRS schedule.
      if (item.type === "card" && !item.practiceCard && !practice) reviewFlashcard(item.id, ok ? 4 : 1);
    },
    [item, verdict, combo, practice],
  );

  const gradeOpen = useCallback(async () => {
    if (!item || item.type !== "recall") return;
    setGrading(true);
    setGradeFailed(null);
    try {
      // Practice replays aren't on the server run; grade them against the retry's original index.
      const g = await gradeRecall({ runId, ix: item.ix >= 0 ? item.ix : 0, answer: value });
      if ("error" in g) setGradeFailed(g.error);
      else {
        setRecall(g);
        judge(g.verdict === "certo", { kind: "recall" }, { partial: g.verdict === "parcial" });
      }
    } catch {
      setGradeFailed("Não consegui corrigir agora. Não conta como erro.");
    } finally {
      setGrading(false);
    }
  }, [item, runId, value, judge]);

  const submit = useCallback(async () => {
    if (!item || verdict || !ready) return;
    let response: Response = null;
    if (item.type === "calc" || item.type === "cloze") response = { kind: "value", value };
    else if (item.type === "mcq" || item.type === "tf") response = { kind: "choice", value: choice! };
    else if (item.type === "order") response = { kind: "order", value: picked };
    if (item.type === "recall") return gradeOpen();
    const ok = gradeItem(item, response) === true;
    if (item.type === "calc") {
      setHint(ok ? null : diagnose(item.problem, value));
      judge(ok, response);
      // Order-of-magnitude dose errors are the ones that kill: never soften them.
      const r = Number(value.replace(/\s/g, "").replace(",", ".")) / item.problem.answer;
      if (!ok && Number.isFinite(r) && (r >= 9 || (r > 0 && r <= 0.11)))
        setLine(r > 1 ? `Erro de ${Math.round(r) >= 900 ? "1000" : Math.round(r) >= 90 ? "100" : "10"}× · sobredosagem` : "Erro de ordem de grandeza · subdosagem");
    } else judge(ok, response);
  }, [item, verdict, ready, value, choice, picked, judge, gradeOpen]);

  const finish = useCallback(async () => {
    const seconds = (Date.now() - started.current) / 1000;
    const missedOutcomes = outcomes.filter((o) => !o.ok && !o.ungraded);
    const missed = [...new Set(missedOutcomes.map((o) => o.label))];
    if (practice && first) {
      const counted = outcomes.filter((o) => !o.ungraded);
      setResult({ ...first, practice: true, extended: false, total: counted.length, correct: counted.filter((o) => o.ok).length, best, seconds, missed, mastery: null });
      sfx.finish();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const r = await completeSession({
        runId,
        bestCombo: best,
        durationSec: seconds,
        answers: outcomes.filter((o) => o.ix >= 0).map((o) => ({ ix: o.ix, response: o.response })),
      });
      const res = { ...r, title, best, seconds, missed, missedItems: missedOutcomes.map((o) => o.item) };
      setFirst(res);
      setResult(res);
      sfx.finish();
      confetti();
    } catch {
      setSaveError("Não consegui guardar a sessão. Verifica a ligação e tenta outra vez.");
    } finally {
      setSaving(false);
    }
  }, [runId, outcomes, best, title, practice, first]);

  const retry = useCallback(() => {
    const missed = first?.missedItems ?? [];
    if (!missed.length) return;
    setQueue(missed.map(practiceVersion));
    setPos(0);
    setValue("");
    setBlanks([]);
    setChoice(null);
    setPicked([]);
    setRevealed(false);
    setVerdict(null);
    setRecall(null);
    setHint(null);
    setWhy(false);
    setGradeFailed(null);
    setOutcomes([]);
    setCombo(0);
    setBest(0);
    setPractice(true);
    setResult(null);
    started.current = Date.now();
  }, [first]);

  const advance = useCallback(() => {
    if (pos + 1 >= queue.length) return finish();
    setPos((p) => p + 1);
    setValue("");
    setBlanks([]);
    setChoice(null);
    setPicked([]);
    setRevealed(false);
    setVerdict(null);
    setRecall(null);
    setHint(null);
    setWhy(false);
    setGradeFailed(null);
    setTimeout(() => input.current?.focus(), 30);
  }, [pos, queue.length, finish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (result || saving || grading) return;
      const typing = (e.target as HTMLElement).closest("textarea");
      if (e.key === "Enter" && !(typing && e.shiftKey)) {
        if (typing && !verdict && !(e.metaKey || e.ctrlKey)) return; // Enter in textarea = new line; ⌘↵ submits
        e.preventDefault();
        if (verdict) advance();
        else if (item?.type === "card" && !revealed) setRevealed(true);
        else submit();
        return;
      }
      if (verdict || typing || (e.target as HTMLElement).closest("input")) return;
      if (item?.type === "mcq" && mcqOrder[Number(e.key) - 1] !== undefined) {
        setChoice(mcqOrder[Number(e.key) - 1]);
        sfx.tap();
      }
      if (item?.type === "tf" && (e.key === "1" || e.key === "2")) {
        setChoice(Number(e.key) - 1);
        sfx.tap();
      }
      if (item?.type === "card") {
        if (e.code === "Space" && !revealed) {
          e.preventDefault();
          setRevealed(true);
        } else if (revealed && (e.key === "1" || e.key === "2")) judge(e.key === "2", { kind: "self", value: e.key === "2" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, mcqOrder, verdict, revealed, submit, advance, judge, result, saving, grading]);

  if (result)
    return <End r={result} color={color} week={week} onRetry={first?.missedItems?.length ? retry : null} onNext={(k) => router.push(k ? `/sessao/${encodeURIComponent(k)}` : "/")} />;

  const progress = (pos + (verdict ? 1 : 0)) / queue.length;
  const hintKeys =
    item.type === "mcq" ? "Teclas 1–4 · " : item.type === "tf" ? "1 verdadeiro · 2 falso · " : item.type === "recall" ? "⌘↵ para " : "";

  return (
    <main className="flex min-h-dvh flex-col bg-bg">
      <header className="mx-auto flex w-full max-w-5xl items-center gap-5 px-6 pt-8">
        <button
          onClick={() => confirm("Sair da sessão? O progresso desta sessão perde-se.") && router.push("/")}
          className="btn-ghost size-11 shrink-0 rounded-xl p-0"
          aria-label="Sair"
        >
          <X size={21} strokeWidth={1.8} />
        </button>
        <div className="relative flex flex-1 items-center gap-3">
          <div className="h-4 flex-1 overflow-hidden rounded-full border-2 border-edge bg-surface" role="progressbar" aria-label="Progresso da sessão" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={pos + (verdict ? 1 : 0)}>
            <div
              className={clsx("relative h-full rounded-full transition-all duration-500 ease-out", combo >= 3 ? "bg-sun" : "bg-mint")}
              style={{ width: `${Math.max(3, progress * 100)}%` }}
            />
          </div>
          <span className="shrink-0 text-sm font-extrabold text-ink-2 tabular-nums">{Math.min(pos + 1, queue.length)} / {queue.length}</span>
          {combo >= 2 && (
            <span key={combo} className="chip animate-bounce-in absolute -top-8 right-10 block-ochre px-2.5 text-xs">
              <Flame size={13} strokeWidth={2.4} className="text-coral" aria-hidden="true" />{combo} seguidas
            </span>
          )}
        </div>
        <button
          onClick={() => {
            setMuted(!muted);
            setMute(!muted);
          }}
          className="btn-ghost size-11 shrink-0 rounded-xl p-0"
          aria-label={muted ? "Ligar som" : "Desligar som"}
        >
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      </header>

      <div className="mx-auto w-full max-w-3xl flex-1 px-4 pt-8 pb-8 sm:px-6 sm:pt-[7vh] sm:pb-10">
      <div className="relative">
      <section key={item.uid} className="animate-sheet-rise relative z-10 flex min-w-0 flex-col">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm font-extrabold text-ink-2">
          <span className="chip bg-surface text-[13px]">{(practice || item.retry || item.reviewId) && <RotateCcw size={14} strokeWidth={2.4} aria-hidden="true" />}{practice ? "Treino extra" : item.retry ? "Outra vez, agora vai" : item.reviewId ? "Erraste isto noutro dia" : title}</span>
          {item.type !== "calc" && <span className="chip block-lavender text-xs">{PROMPT[item.type]}</span>}
          {item.basis === "programa" && (
            <span className="chip block-sky text-xs" title="Ainda não há sebenta desta UC: pergunta baseada no programa oficial. Carrega a sebenta para perguntas iguais às das aulas.">
              <BookOpen size={12} strokeWidth={2.4} className="mr-1 inline" aria-hidden="true" />Programa oficial
            </span>
          )}
        </div>

        {item.type === "calc" && (
          <>
            <Prescription text={item.problem.statement} />
            <div className={clsx("relative mt-6 max-w-sm", verdict && !verdict.ok && "animate-shake")}>
              <input
                ref={input}
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                readOnly={!!verdict}
                inputMode="decimal"
                autoComplete="off"
                placeholder="A tua resposta"
                className={clsx(
                  "input py-4 pr-28 text-2xl font-black tabular-nums",
                  verdict && (verdict.ok ? "!border-ok bg-ok-soft" : "!border-bad bg-bad-soft"),
                )}
              />
              <span className="pointer-events-none absolute top-1/2 right-5 -translate-y-1/2 font-bold text-ink-3">{item.problem.unit}</span>
            </div>
          </>
        )}

        {item.type === "mcq" && (
          <>
            <Title>{item.question}</Title>
            <div className="mt-7 grid gap-3">
              {mcqOrder.map((i, n) => (
                <Option key={i} n={n + 1} text={item.options[i]} picked={choice === i} right={!!verdict && i === item.correct} wrong={!!verdict && choice === i && !verdict.ok} disabled={!!verdict} onClick={() => { setChoice(i); sfx.tap(); }} />
              ))}
            </div>
          </>
        )}

        {item.type === "tf" && (
          <>
            <div className="panel p-5 sm:p-7">
              <p className="font-study text-[clamp(1.5rem,3vw,2rem)] leading-snug">
                “{item.statement}”
              </p>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              {["Verdadeiro", "Falso"].map((o, i) => (
                <Option key={o} n={i + 1} text={o} picked={choice === i} right={!!verdict && (i === 0) === item.answer} wrong={!!verdict && choice === i && !verdict.ok} disabled={!!verdict} onClick={() => { setChoice(i); sfx.tap(); }} />
              ))}
            </div>
          </>
        )}

        {item.type === "cloze" && (
          <div>
            <p className="text-[clamp(1.15rem,2.4vw,1.4rem)] leading-relaxed font-bold">
              {item.text.split("___").map((part, i, arr) => (
                <span key={i}>
                  {part}
                  {i < arr.length - 1 && (
                    <input
                      ref={i === 0 ? input : undefined}
                      autoFocus={i === 0}
                      value={arr.length > 2 ? (blanks[i] ?? "") : value}
                      onChange={(e) => {
                        if (arr.length <= 2) return setValue(e.target.value);
                        const next = Array.from({ length: arr.length - 1 }, (_, j) => (j === i ? e.target.value : (blanks[j] ?? "")));
                        setBlanks(next);
                        setValue(next.every((b) => b.trim()) ? next.join(" | ") : "");
                      }}
                      aria-label={arr.length > 2 ? `Lacuna ${i + 1}` : "Resposta"}
                      readOnly={!!verdict}
                      autoComplete="off"
                      className={clsx(
                        "mx-1 my-1 inline-block w-56 max-w-full rounded-xl border-2 border-b-4 bg-surface px-3 py-1 text-center font-black outline-none focus:border-brand",
                        verdict ? (verdict.ok ? "border-ok bg-ok-soft" : "border-bad bg-bad-soft") : "border-edge",
                      )}
                    />
                  )}
                </span>
              ))}
            </p>
          </div>
        )}

        {item.type === "order" && (
          <>
            <Title>{item.prompt}</Title>
            <ol className="mt-6 grid min-h-16 gap-2 rounded-3xl border-2 border-dashed border-edge/40 p-3">
              {picked.length === 0 && <li className="py-3 text-center text-sm font-bold text-ink-3">Clica nos passos pela ordem em que os fazes</li>}
              {picked.map((p, i) => (
                <li key={p}>
                  <button
                    disabled={!!verdict}
                    onClick={() => setPicked((xs) => xs.filter((x) => x !== p))}
                    className={clsx(
                      "animate-bounce-in flex w-full items-center gap-3 rounded-2xl border-2 bg-surface px-4 py-3 text-left font-bold shadow-[0_3px_0_var(--edge)]",
                      verdict ? (p === i ? "border-ok bg-ok-soft" : "border-bad bg-bad-soft") : "border-edge",
                    )}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border-2 border-edge bg-sun text-sm font-black">{i + 1}</span>
                    {item.steps[p]}
                  </button>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              {tiles
                .filter((t) => !picked.includes(t))
                .map((t) => (
                  <button
                    key={t}
                    disabled={!!verdict}
                    onClick={() => {
                      setPicked((xs) => [...xs, t]);
                      sfx.tap();
                    }}
                    className="rounded-2xl border-2 border-edge bg-surface px-4 py-2.5 text-left font-bold shadow-[0_3px_0_var(--edge)] transition hover:-translate-y-0.5"
                  >
                    {item.steps[t]}
                  </button>
                ))}
            </div>
          </>
        )}

        {item.type === "recall" && (
          <>
            <Title>{item.prompt}</Title>
            <textarea
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              readOnly={!!verdict || grading}
              rows={6}
              placeholder="Escreve como explicarias num teste. Não precisas de ser perfeito."
              className="input mt-6 text-lg leading-relaxed font-semibold"
            />
          </>
        )}

        {item.type === "card" && (
          <div className="[perspective:1400px]">
            <div className={clsx("relative grid min-h-72 transition-transform duration-500 [transform-style:preserve-3d]", revealed && "[transform:rotateY(180deg)]")}>
              <button
                onClick={() => setRevealed(true)}
                className="panel block-rose col-start-1 row-start-1 flex flex-col items-center justify-center gap-3 rounded-[28px] p-10 text-center [backface-visibility:hidden]"
              >
                <span className="font-display text-[26px] leading-snug font-black">{item.front}</span>
                <span className="text-sm font-bold opacity-60">Espaço para virar</span>
              </button>
              <div className="card col-start-1 row-start-1 flex flex-col justify-center gap-3 p-8 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                <p className="text-sm font-extrabold text-ink-3">{item.front}</p>
                <Md className="text-lg">{item.back}</Md>
                {item.source && <SourceChip source={item.source} />}
              </div>
            </div>
          </div>
        )}

        {verdict && (
          // The verdict sits right under the answer, where the eyes already are, instead of in the footer.
          <div
            ref={feedback}
            role="status"
            className={clsx(
              "animate-sheet-rise mt-6 scroll-mb-36 rounded-2xl border-2 border-edge p-4 shadow-[0_3px_0_var(--edge)] sm:p-5",
              verdict.ungraded ? "bg-surface-2" : verdict.partial ? "bg-warn-soft" : verdict.ok ? "bg-ok-soft" : "bg-bad-soft",
            )}
          >
            <div className="flex items-start gap-4">
              <span className="relative -my-1 shrink-0 max-sm:hidden">
                <Buddy color={color} verdict={verdict} combo={combo} />
              </span>
              <div className={clsx("min-w-0 flex-1", verdict.ungraded ? "text-ink-2" : verdict.partial ? "text-warn" : verdict.ok ? "text-ok" : "text-bad")}>
                <div className="flex flex-wrap items-center gap-2">
                  <span aria-hidden="true" className={clsx("grid size-7 shrink-0 place-items-center rounded-full text-white sm:hidden", verdict.ungraded ? "bg-ink-3" : verdict.partial ? "bg-warn" : verdict.ok ? "bg-ok" : "bg-bad")}>
                    {verdict.ungraded ? "…" : verdict.partial ? "½" : verdict.ok ? <Check size={16} strokeWidth={3.5} /> : <X size={16} strokeWidth={3.5} />}
                  </span>
                  <span className="font-display text-xl font-black sm:text-2xl">{line}</span>
                  {verdict.ok && combo >= 3 && (
                    <span key={combo} className="chip animate-bounce-in block-ochre text-[13px] text-ink">
                      <Flame size={14} strokeWidth={2.4} className="text-coral" aria-hidden="true" /> {combo} seguidas
                    </span>
                  )}
                  {verdict.partial && !item.retry && <span className="chip bg-surface text-[13px] text-ink-2"><RotateCcw size={13} strokeWidth={2.4} aria-hidden="true" /> volta amanhã para consolidar</span>}
                  {!verdict.ok && !verdict.partial && !verdict.ungraded && !item.retry && !practice && <span className="chip bg-surface text-[13px] text-ink-2"><RotateCcw size={13} strokeWidth={2.4} aria-hidden="true" /> volta no fim e amanhã</span>}
                  {verdict.ungraded && <span className="chip bg-surface text-[13px] text-ink-2">não conta para os teus acertos</span>}
                  <ReportButton
                    kind={item.type === "recall" && recall ? "grading" : "question"}
                    context={{ runId, ix: item.ix, sessionKey, question: item.type === "calc" ? item.problem.statement : undefined, item }}
                    className="ml-auto"
                  />
                </div>
                {hint && <div className="mt-1 mb-2 flex gap-1.5 text-[15px] font-extrabold text-ink"><Lightbulb size={17} className="mt-0.5 shrink-0" aria-hidden="true" />{hint}</div>}
                {saveError && <div className="mt-1 text-[15px] font-extrabold text-bad">{saveError}</div>}
                <Feedback item={item} verdict={verdict} recall={recall} why={why} onWhy={() => setWhy(true)} />
              </div>
            </div>
          </div>
        )}
      </section>
      </div>
      </div>

      {/* Pinned to the bottom so "Verificar" and "Continuar" are always in reach on short phone screens. */}
      <footer className="sticky bottom-0 z-20 border-t-2 border-edge bg-bg">
        <div className="mx-auto flex min-h-24 w-full max-w-5xl items-center gap-3 px-4 py-4 sm:min-h-28 sm:gap-5 sm:px-6 sm:py-5">
          {!verdict ? (
            item.type === "card" && revealed ? (
              <>
                <span className="font-extrabold text-ink-2">Sabias?</span>
                <div className="ml-auto flex gap-3">
                  <button onClick={() => judge(false, { kind: "self", value: false })} className="btn block-clay px-7 py-3.5">
                    <kbd className="text-xs opacity-60">1</kbd> Não sabia
                  </button>
                  <button onClick={() => judge(true, { kind: "self", value: true })} className="btn-ok px-7 py-3.5">
                    <kbd className="text-xs opacity-70">2</kbd> Sabia
                  </button>
                </div>
              </>
            ) : gradeFailed ? (
              <>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-xl font-black text-ink">Não consegui corrigir agora</div>
                  <div className="text-sm font-bold text-ink-2">{gradeFailed} A tua resposta está guardada aqui em cima.</div>
                </div>
                <button onClick={() => judge(false, { kind: "recall" }, { ungraded: true })} className="btn-ghost px-6 py-3.5">
                  Seguir sem contar
                </button>
                <button onClick={gradeOpen} disabled={grading} className="btn-primary px-8 py-3.5">
                  {grading ? <Loader2 size={18} className="animate-spin" /> : "Tentar outra vez"}
                </button>
              </>
            ) : (
              <>
                <button onClick={() => judge(false, null, { skipped: true })} disabled={grading} className="btn-ghost px-6 py-3.5">
                  Não sei
                </button>
                <span className="ml-auto hidden text-sm font-bold text-ink-3 lg:block">
                  {hintKeys}
                  {item.type === "recall" ? "corrigir" : "Enter ↵ para verificar"}
                </span>
                <button
                  disabled={(!ready && item.type !== "card") || grading}
                  onClick={() => (item.type === "card" ? setRevealed(true) : submit())}
                  className="btn-primary px-10 py-3.5 text-base disabled:!bg-surface-3 disabled:!text-ink-3 disabled:!opacity-100 disabled:!shadow-none"
                >
                  {grading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" /> A corrigir…
                    </>
                  ) : item.type === "card" ? (
                    "Mostrar resposta"
                  ) : (
                    "Verificar"
                  )}
                </button>
              </>
            )
          ) : (
            <>
              <span className="hidden text-sm font-bold text-ink-3 lg:block">Enter ↵ para continuar</span>
              <button onClick={advance} disabled={saving} className="btn-primary ml-auto shrink-0 px-10 py-3.5 text-base max-sm:w-full">
                {saving ? "A guardar…" : saveError ? "Tentar guardar" : "Continuar"}
              </button>
            </>
          )}
        </div>
      </footer>
    </main>
  );
}

/** Bolus reacts to each verdict beside the feedback: cheers when right, leans in when not. */
function Buddy({ color, verdict, combo }: { color: string; verdict: Verdict; combo: number }) {
  if (verdict.ok && !verdict.ungraded) return <Bolus key="cheer" pose="cheer" mood={combo >= 3 ? "wink" : "happy"} color={color} size={84} className="animate-hop" />;
  const mood = verdict.ungraded ? "happy" : verdict.partial ? "wink" : "sad";
  return <Bolus key={`focus-${mood}`} pose="focus" mood={mood} color={color} size={84} className="animate-lean" />;
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h1 className="h1 !text-[clamp(1.7rem,3.4vw,2.5rem)] !leading-tight">
      {children}
    </h1>
  );
}

function Option(props: { n: number; text: string; picked: boolean; right: boolean; wrong: boolean; disabled: boolean; onClick: () => void }) {
  const { n, text, picked, right, wrong } = props;
  return (
    <button
      disabled={props.disabled}
      onClick={props.onClick}
      className={clsx(
        "flex items-center gap-3 rounded-2xl border-2 border-edge px-4 py-3.5 text-left text-base font-bold transition",
        right
          ? "animate-bounce-in bg-ok-soft shadow-[0_4px_0_var(--edge)]"
          : wrong
            ? "animate-shake bg-bad-soft shadow-[0_4px_0_var(--edge)]"
            : picked
              ? "bg-brand-soft shadow-[0_4px_0_var(--edge)]"
              : props.disabled
                ? "bg-surface opacity-55"
                : "bg-surface shadow-[0_3px_0_var(--edge)] hover:-translate-y-px hover:bg-surface-2",
      )}
    >
      <span className={clsx("grid size-8 shrink-0 place-items-center rounded-[10px] border-2 border-edge text-sm font-black", right ? "bg-mint" : wrong ? "bg-coral text-white" : picked ? "bg-brand text-white" : "bg-bg")}>
        {n}
      </span>
      {text}
    </button>
  );
}

/** Socratic persona: the guiding question first, the explanation only when asked for. */
function Why({ item, why, onWhy, children }: { item: SessionItem; why: boolean; onWhy: () => void; children: React.ReactNode }) {
  if (!item.guide) return <>{children}</>;
  return (
    <>
      <span className="font-bold"><HelpCircle size={16} strokeWidth={2.2} className="mr-1 inline -translate-y-px" aria-hidden="true" />{item.guide}</span>{" "}
      {why ? (
        <span className="animate-slide-in mt-1 block">{children}</span>
      ) : (
        <button onClick={onWhy} className="ml-1 text-sm font-extrabold text-brand underline-offset-2 hover:underline">
          Ver porquê
        </button>
      )}
    </>
  );
}

function Feedback({ item, verdict, recall, why, onWhy }: { item: SessionItem; verdict: Verdict; recall: Recall | null; why: boolean; onWhy: () => void }) {
  const body = "mt-1.5 text-[15px] font-semibold text-ink";
  switch (item.type) {
    case "calc":
      return (
        <>
          {!verdict.ok && (
            <div className="font-bold">
              Resposta certa: {item.problem.answer.toLocaleString("pt-PT")} {item.problem.unit}
            </div>
          )}
          <details className="mt-1 text-ink" open={!verdict.ok}>
            <summary className="cursor-pointer text-sm font-extrabold opacity-70">Ver resolução</summary>
            <ol className="mt-1.5 grid gap-1 text-base font-semibold">
              {item.problem.steps.map((s, i) => (
                <li key={i}>
                  {i + 1}. {s}
                </li>
              ))}
            </ol>
          </details>
        </>
      );
    case "mcq":
      return (
        <div className={body}>
          {!verdict.ok && <div className="font-bold text-bad">Certa: {item.options[item.correct]}</div>}
          <Why item={item} why={why} onWhy={onWhy}>
            {item.explanation} {item.source && <SourceChip source={item.source} />}
          </Why>
        </div>
      );
    case "tf":
      return (
        <div className={body}>
          <span className="font-bold">É {item.answer ? "verdadeiro" : "falso"}.</span>{" "}
          <Why item={item} why={why} onWhy={onWhy}>
            {item.explanation} {item.source && <SourceChip source={item.source} />}
          </Why>
        </div>
      );
    case "cloze":
      return (
        <div className={body}>
          {!verdict.ok && <span className="font-bold text-bad">Resposta: {item.answer}. </span>}
          <Why item={item} why={why} onWhy={onWhy}>
            {item.explanation} {item.source && <SourceChip source={item.source} />}
          </Why>
        </div>
      );
    case "order":
      return (
        <div className={body}>
          {!verdict.ok && (
            <ol className="mb-1 grid gap-0.5">
              {item.steps.map((s, i) => (
                <li key={i}>
                  <span className="font-black">{i + 1}.</span> {s}
                </li>
              ))}
            </ol>
          )}
          {item.explanation}
        </div>
      );
    case "recall":
      return (
        <div className={body}>
          {recall && (
            <>
              <p>{recall.feedback}</p>
              <ul className="mt-1 grid gap-0.5">
                {recall.covered.map((c) => (
                  <li key={c} className="text-ok">
                    ✓ {c}
                  </li>
                ))}
                {recall.missing.map((c) => (
                  <li key={c} className={verdict.partial ? "text-warn" : "text-bad"}>
                    ✗ {c}
                  </li>
                ))}
              </ul>
            </>
          )}
          <details className="mt-1" open={!recall}>
            <summary className="cursor-pointer text-sm font-extrabold opacity-70">Resposta-modelo</summary>
            <p className="mt-1">{item.modelAnswer}</p>
          </details>
        </div>
      );
    default:
      return null;
  }
}

function useCount(to: number, ms = 900, delay = 0) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, delay]);
  return n;
}

function End({ r, color, week, onNext, onRetry }: { r: Result; color: string; week: Week; onNext: (key: string | null) => void; onRetry: (() => void) | null }) {
  const pct = r.total ? Math.round((r.correct / r.total) * 100) : 0;
  const acc = useCount(pct, 900, 250);
  const [phase, setPhase] = useState<"summary" | "flame">("summary");
  const [lit, setLit] = useState(false);
  const nextTitle = r.nextTitle ?? (r.next ? parseKey(r.next)?.title : null);
  const nextLabel = nextTitle && nextTitle !== "Tópico" ? `Próxima: ${nextTitle}` : "Próxima sessão";

  const toFlame = useCallback(() => {
    setPhase("flame");
    setTimeout(() => {
      setLit(true);
      sfx.flame();
    }, 700);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (phase === "summary" && r.extended) toFlame();
      else onNext(r.next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, r, onNext, toFlame]);

  const mins = Math.floor(r.seconds / 60);
  const secs = Math.round(r.seconds % 60);
  const struggled = pct < 50;
  const title = r.practice
    ? pct === 100
      ? "Agora sim, todas certas!"
      : "Treino extra feito"
    : pct === 100
      ? "Sessão perfeita!"
      : pct >= 70
        ? "Sessão completa!"
        : struggled
          ? "Este custou. É aqui que se aprende."
          : "Sessão feita!";
  const errs = (n: number) => `${n} ${n === 1 ? "erro" : "erros"}`;
  const tomorrow = [nextTitle && nextTitle !== "Tópico" ? nextTitle : null, r.reviewsAdded > 0 ? errs(r.reviewsAdded) : null].filter(Boolean).join(" + ");

  const actions = (
    <>
      <button onClick={() => onNext(null)} className="btn-ghost px-7 py-3.5">
        Voltar ao caminho
      </button>
      {onRetry && (struggled || r.practice) ? (
        <>
          {r.next && !r.practice && (
            <button onClick={() => onNext(r.next)} className="btn-ghost ml-auto px-6 py-3.5">
              {nextLabel}
            </button>
          )}
          <button onClick={onRetry} className={clsx("btn-primary px-10 py-3.5 text-base", (!r.next || r.practice) && "ml-auto")}>
            <RotateCcw size={17} aria-hidden="true" /> Repetir os que falhaste ({r.missedItems?.length ?? r.missed.length})
          </button>
        </>
      ) : r.reviewsLeft > 0 && r.today >= r.goal ? (
        <button onClick={() => onNext("review")} className="btn block-clay ml-auto px-8 py-3.5">
          <RotateCcw size={17} aria-hidden="true" /> {r.reviewsLeft <= 8 ? `Rever ${r.reviewsLeft === 1 ? "1 erro" : `${r.reviewsLeft} erros`}` : "Mais uma revisão"}
        </button>
      ) : (
        r.next && (
          <button onClick={() => onNext(r.next)} className="btn-primary ml-auto px-10 py-3.5 text-base">
            {nextLabel} →
          </button>
        )
      )}
    </>
  );

  if (phase === "flame") {
    const days = week.map((d) => (d.today ? { ...d, done: lit } : d));
    return (
      <main className="flex min-h-dvh flex-col bg-bg">
        <section className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
          <Flame size={84} strokeWidth={1.6} aria-hidden="true" className={clsx("text-flame transition-transform duration-300", lit ? "scale-105 fill-flame/20" : "scale-75 opacity-40 grayscale")} />
          <div key={lit ? "a" : "b"} className="h1 !text-[clamp(3rem,8vw,4.5rem)] tabular-nums">
            {lit ? r.streakAfter : r.streakBefore}
          </div>
          <div className="h2">{r.streakAfter === 1 ? "Primeiro dia!" : `${r.streakAfter} dias seguidos!`}</div>
          <div className="mt-2 grid grid-cols-7 gap-1.5 sm:gap-3">
            {days.map((d, i) => (
              <div key={i} className="flex flex-col items-center gap-1.5">
                <span
                  className={clsx(
                    "grid size-8 place-items-center rounded-[10px] border-2 border-edge sm:size-11",
                    d.done ? "bg-sun" : d.today ? "bg-surface" : "bg-surface opacity-50",
                    d.today && lit && "animate-bounce-in",
                  )}
                >
                  {d.done && <Check size={18} strokeWidth={2} />}
                </span>
                <span className={clsx("text-sm font-black", d.today ? "text-ink" : "text-ink-3")}>{d.label}</span>
              </div>
            ))}
          </div>
          <p className="max-w-md text-base text-ink-2">Amanhã basta 1 sessão para a chama continuar.</p>
          {tomorrow && <p className="chip bg-surface text-sm"><CalendarDays size={15} aria-hidden="true" /> Amanhã: {tomorrow}</p>}
        </section>
        <footer className="border-t-2 border-edge bg-surface">
          <div className="mx-auto flex w-full max-w-5xl flex-col-reverse gap-3 px-5 py-5 sm:flex-row sm:flex-wrap sm:items-center sm:px-6 sm:py-6 [&>button]:max-sm:w-full [&>button]:max-sm:ml-0">{actions}</div>
        </footer>
      </main>
    );
  }

  const doneLine = r.mastery
    ? r.mastery.solid
      ? `${r.title} está dominado.`
      : `${r.title} está a ${r.mastery.after}% de acertos recentes.`
    : r.title;

  return (
    <main className="flex min-h-dvh flex-col bg-bg">
      <section className="mx-auto grid w-full max-w-3xl flex-1 content-center gap-4 px-4 py-8 sm:px-6">
        <div className="panel animate-sheet-rise grid overflow-hidden sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="grid content-center justify-items-start gap-3 p-6 sm:p-8">
            <span className="chip block-sage text-[13px]">{r.practice ? "Treino extra" : "Sessão feita"}</span>
            <h1 className="h1">{title}</h1>
            <p className="text-base leading-relaxed text-ink-2">{doneLine}</p>
          </div>
          <div className="relative grid min-h-44 place-items-center overflow-hidden border-b-2 border-edge block-ochre max-sm:order-first sm:border-b-0 sm:border-l-2" aria-hidden="true">
            {pct >= 70 && <Bauhaus tile={58} every={380} count={48} />}
            {pct >= 70 ? (
              <span className="relative grid size-32 place-items-center rounded-full border-2 border-edge bg-surface shadow-[0_4px_0_var(--edge)]">
                <Bolus pose="cheer" color={color} size={100} className="animate-hop" />
              </span>
            ) : (
              <Bolus pose="focus" mood={struggled ? "sad" : "happy"} color={color} size={136} />
            )}
          </div>
        </div>

        <div className="animate-sheet-rise grid grid-cols-3 gap-3 [animation-delay:200ms]">
          <Stat tone="block-sage" value={<span className="tabular-nums">{r.correct}/{r.total}</span>} label={`certas à primeira · ${acc}%`} />
          <Stat tone="block-ochre" value={<span className="tabular-nums">{r.streakAfter} {r.streakAfter === 1 ? "dia" : "dias"}</span>} label="seguidos" />
          {r.mastery ? (
            <Stat tone="block-lavender" value={<span className="tabular-nums">{r.mastery.after}%</span>} label={r.mastery.before > 0 && r.mastery.after > r.mastery.before ? `no tópico · era ${r.mastery.before}%` : "no tópico"} />
          ) : (
            <Stat tone="block-lavender" value={<span className="tabular-nums">{mins}:{String(secs).padStart(2, "0")}</span>} label="minutos" />
          )}
        </div>

        <div className="animate-sheet-rise grid gap-3 [animation-delay:400ms] sm:grid-cols-2">
          {r.missed.length > 0 && (
            <div className="card grid content-start gap-2">
              <h2 className="h2 text-lg">O que falhaste</h2>
              <p className="text-sm text-ink-2">{r.reviewsAdded > 0 ? "Volta amanhã na revisão, com a explicação." : "Vale a pena voltar a isto."}</p>
              <ul className="grid gap-2">
                {r.missed.slice(0, 3).map((m) => (
                  <li key={m} className="rounded-xl border-2 border-edge block-clay px-3 py-2 text-sm font-bold">
                    {m.startsWith(`${r.title} · `) ? m.slice(r.title.length + 3) : m}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className={clsx("card grid content-start gap-3", r.missed.length === 0 && "sm:col-span-2")}>
            <div className="flex items-center gap-3">
              <div className="flex gap-1.5" aria-hidden="true">
                {Array.from({ length: r.goal }, (_, i) => (
                  <span key={i} className={clsx("grid size-8 place-items-center rounded-[10px] border-2 border-edge", i < r.today ? "bg-mint" : "bg-surface")}>
                    {i < r.today && <Check size={16} strokeWidth={3.5} />}
                  </span>
                ))}
              </div>
              <h2 className="h2 text-lg">{r.today >= r.goal ? "Meta de hoje cumprida" : `Meta de hoje: ${r.today}/${r.goal}`}</h2>
            </div>
            <p className="text-sm text-ink-2">
              {r.today >= r.goal
                ? r.reviewsLeft > 0
                  ? r.reviewsLeft <= 8
                    ? `Tens ${r.reviewsLeft === 1 ? "1 erro" : `${r.reviewsLeft} erros`} por rever: é o estudo que mais rende.`
                    : `Ainda há ${r.reviewsLeft} erros à espera. Cada revisão tira até 8, sem pressa.`
                  : r.reviewsAdded > 0
                    ? `Hoje já está. ${r.reviewsAdded === 1 ? "O erro de hoje volta" : `Os ${errs(r.reviewsAdded)} de hoje voltam`} amanhã.`
                    : "Nada por rever. Amanhã há mais."
                : `Falta${r.goal - r.today === 1 ? "" : "m"} ${r.goal - r.today} para fechar o dia.`}
            </p>
            {tomorrow && !r.extended && <p className="text-sm font-bold text-ink-3">Amanhã: {tomorrow}</p>}
          </div>
          {r.ungraded > 0 && (
            <div className="card text-sm font-bold text-ink-2 sm:col-span-2">
              <Hourglass size={16} className="mr-1.5 inline" aria-hidden="true" />{r.ungraded === 1 ? "1 resposta ficou" : `${r.ungraded} respostas ficaram`} por corrigir (falha da IA): não conta para os teus acertos.
            </div>
          )}
          {r.mastery?.newlySolid && (
            <Link href="/progresso" className="panel block-sage flex items-center justify-between gap-3 p-4 text-sm font-bold sm:col-span-2">
              <span>
                <strong className="font-extrabold">Novo tópico dominado.</strong> Já dominas {r.mastery.solidCount} {r.mastery.solidCount === 1 ? "tópico" : "tópicos"} desta cadeira.
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-extrabold text-brand">
                Ver progresso <ArrowRight size={15} aria-hidden="true" />
              </span>
            </Link>
          )}
          {r.mastery && !r.mastery.solid && (
            <p className="px-1 text-xs font-bold text-ink-3 sm:col-span-2">
              Um tópico fica dominado com duas sessões seguidas acima de 80%, em dias diferentes. Da próxima vez as perguntas são novas.
            </p>
          )}
        </div>
      </section>
      <footer className="border-t-2 border-edge bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-col-reverse gap-3 px-5 py-5 sm:flex-row sm:flex-wrap sm:items-center sm:px-6 sm:py-6 [&>button]:max-sm:w-full [&>button]:max-sm:ml-0">
          {r.extended ? (
            <button onClick={toFlame} className="btn-primary ml-auto px-10 py-3.5 text-base">
              Continuar
            </button>
          ) : (
            actions
          )}
        </div>
      </footer>
    </main>
  );
}

function Stat({ tone, value, label }: { tone: string; value: React.ReactNode; label: string }) {
  return (
    <div className={clsx("panel grid min-w-0 content-start gap-1 p-3.5 sm:p-4", tone)}>
      <span className="font-display text-[clamp(1.4rem,4vw,2rem)] leading-none font-extrabold tracking-tight">{value}</span>
      <span className="text-xs font-extrabold text-ink-2 sm:text-[13px]">{label}</span>
    </div>
  );
}

/** Three hand-placed sparks around a cheering Bolus: a celebration, not confetti noise. */
/** Renders a calc statement as a prescription card: context lines on top, the question as the headline. */
function Prescription({ text }: { text: string }) {
  const parts = text.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/);
  const question = parts.filter((p) => p.includes("?")).join(" ");
  const facts = parts.filter((p) => !p.includes("?"));
  return (
    <div>
      <div className="panel overflow-hidden">
        <div className="flex items-center gap-2 border-b-2 border-edge block-sky px-5 py-2.5 text-xs font-extrabold text-ink">Folha de terapêutica</div>
        <ul className="grid gap-1.5 px-5 py-4">
          {facts.map((f) => {
            const [k, ...rest] = f.split(": ");
            return (
              <li key={f} className="text-lg font-bold">
                {rest.length ? (
                  <>
                    <span className="mr-2 text-ink-3">{k}:</span>
                    {rest.join(": ")}
                  </>
                ) : (
                  f
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <Title>
        <span className="mt-6 block">{question}</span>
      </Title>
    </div>
  );
}
