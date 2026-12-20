"use client";

import clsx from "clsx";
import { ArrowLeft, Check, Clock, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { submitQuiz } from "@/app/actions";
import { confetti } from "@/components/Celebrate";
import { Mascot } from "@/components/Mascot";
import { ReportButton } from "@/components/ReportButton";
import type { OpenGrade, Source } from "@/db/schema";
import { MdLazy as Md } from "@/components/MdLazy";
import { SourceChip } from "@/components/ui";

type Q = {
  type: "mcq" | "open";
  question: string;
  options: string[];
  correct?: number;
  explanation?: string;
  modelAnswer?: string;
  source?: Source | null;
};

const L = "ABCD";
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

export function Quiz(props: {
  id: string;
  topic: string | null;
  questions: Q[];
  answers: (number | string)[] | null;
  grades: Record<number, OpenGrade>;
  score: number | null;
  durationSec: number | null;
  limitMin: number | null;
  startedAt: number;
}) {
  const { questions } = props;
  const review = props.answers != null;
  const [answers, setAnswers] = useState<(number | string)[]>(props.answers ?? questions.map((q) => (q.type === "open" ? "" : -1)));
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  const [pending, start] = useTransition();
  const submitted = useRef(false);

  const answered = answers.filter((a) => (typeof a === "string" ? a.trim().length > 0 : a >= 0)).length;
  // The clock counts from when the simulado was created, so reloading doesn't reset it.
  const left = props.limitMin ? props.limitMin * 60 - (now - props.startedAt) / 1000 : null;

  const hand = useCallback(() => {
    if (submitted.current) return;
    submitted.current = true;
    start(async () => {
      const r = await submitQuiz(props.id, answers, (Date.now() - started) / 1000);
      if (r && r.graded && r.score / r.graded >= 0.8) confetti();
    });
  }, [props.id, answers, started]);

  useEffect(() => {
    if (review) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [review]);

  // Time's up: hand in automatically, like in the real frequência.
  useEffect(() => {
    if (!review && left != null && left <= 0) hand();
  }, [left, review, hand]);

  const graded = questions.length - Object.values(props.grades).filter((g) => "error" in g).length;
  const pct = props.score != null && graded ? Math.round((100 * props.score) / graded) : 0;
  const nOpen = questions.filter((q) => q.type === "open").length;

  return (
    <div className="grid gap-5">
      <div className="flex items-center gap-2">
        <Link href="/simulados" className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Voltar">
          <ArrowLeft size={18} />
        </Link>
        <span className="chip">{props.topic ?? "Matéria geral"}</span>
        {!review && (
          <span className={clsx("ml-auto flex items-center gap-1.5 text-sm font-bold tabular-nums", left != null && left < 120 ? "text-bad" : "text-ink-3")}>
            <Clock size={14} /> {left != null ? `faltam ${mmss(left)}` : mmss((now - started) / 1000)}
          </span>
        )}
      </div>

      {review && (
        <div className="card animate-bounce-in flex items-center gap-5">
          <Mascot mood={pct >= 80 ? "wow" : pct >= 50 ? "happy" : "sad"} size={76} className="animate-hop" />
          <div className={clsx("font-display text-5xl font-black tabular-nums", pct >= 50 ? "text-ok" : "text-bad")}>{pct}%</div>
          <div className="text-sm text-ink-2">
            <div className="font-semibold text-ink">
              {props.score?.toLocaleString("pt-PT")} de {graded} certas{nOpen > 0 && " (desenvolvimento parcial conta meia)"}
            </div>
            {props.durationSec != null && <div>em {mmss(props.durationSec)}</div>}
            {graded < questions.length && <div>{questions.length - graded} respostas ficaram por corrigir e não contam.</div>}
            <div className="mt-1">
              {pct >= 80
                ? "Muito bem nesta amostra. Para estares pronto(a), o plano tem de mostrar todos os tópicos dominados."
                : "As que falhaste já estão na tua Revisão de amanhã."}
            </div>
          </div>
        </div>
      )}

      <ol className="grid gap-4">
        {questions.map((q, i) => {
          const g = props.grades[i];
          return (
            <li key={i} className="card grid gap-3">
              <p className="font-medium">
                <span className="mr-1.5 text-ink-3 tabular-nums">{i + 1}.</span>
                {q.question}
                {q.type === "open" && <span className="chip ml-2 block-lavender text-xs">desenvolvimento</span>}
              </p>
              {q.type === "open" ? (
                <>
                  <textarea
                    value={String(answers[i] ?? "")}
                    readOnly={review}
                    onChange={(e) => setAnswers((a) => a.map((x, k) => (k === i ? e.target.value : x)))}
                    rows={5}
                    placeholder="Responde como na frequência."
                    className="input text-[15px] leading-relaxed"
                  />
                  {review && g && (
                    <div className="rounded-xl bg-surface-2 px-3.5 py-3 text-sm text-ink-2">
                      {"error" in g ? (
                        <p className="font-semibold">{g.error}</p>
                      ) : (
                        <>
                          <p className={clsx("font-black", g.verdict === "certo" ? "text-ok" : g.verdict === "parcial" ? "text-warn" : "text-bad")}>
                            {g.verdict === "certo" ? "Certo" : g.verdict === "parcial" ? "Meio caminho" : "Errado"}
                          </p>
                          <p className="mt-1">{g.feedback}</p>
                          <ul className="mt-1 grid gap-0.5">
                            {g.covered.map((c) => (
                              <li key={c} className="text-ok">
                                ✓ {c}
                              </li>
                            ))}
                            {g.missing.map((c) => (
                              <li key={c} className="text-bad">
                                ✗ {c}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                      {q.modelAnswer && (
                        <details className="mt-2">
                          <summary className="cursor-pointer font-bold">Resposta-modelo</summary>
                          <Md className="mt-1 text-sm">{q.modelAnswer}</Md>
                        </details>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="grid gap-2">
                  {q.options.map((opt, j) => {
                    const picked = answers[i] === j;
                    const right = review && q.correct === j;
                    const wrong = review && picked && q.correct !== j;
                    return (
                      <button
                        key={j}
                        type="button"
                        disabled={review}
                        onClick={() => setAnswers((a) => a.map((x, k) => (k === i ? j : x)))}
                        className={clsx(
                          "flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition",
                          right ? "border-ok bg-ok-soft" : wrong ? "border-bad bg-bad-soft" : picked ? "border-brand bg-brand-soft" : "border-line hover:border-brand/40",
                        )}
                      >
                        <span className={clsx("mt-px font-semibold", right ? "text-ok" : wrong ? "text-bad" : picked ? "text-brand" : "text-ink-3")}>{L[j]}</span>
                        <span className="flex-1">{opt}</span>
                        {right && <Check size={18} className="mt-0.5 shrink-0 text-ok" />}
                        {wrong && <X size={18} className="mt-0.5 shrink-0 text-bad" />}
                      </button>
                    );
                  })}
                </div>
              )}
              {review && q.type !== "open" && q.explanation && (
                <div className="rounded-xl bg-surface-2 px-3.5 py-3 text-sm text-ink-2">
                  {answers[i] === -1 && <p className="mb-1 font-semibold text-bad">Sem resposta.</p>}
                  <p>{q.explanation}</p>
                  {q.source && (
                    <div className="mt-2">
                      <SourceChip source={q.source} />
                    </div>
                  )}
                </div>
              )}
              {review && (
                <div className="flex justify-end">
                  <ReportButton kind={q.type === "open" ? "grading" : "question"} context={{ quizId: props.id, index: i, question: q.question }} />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!review && (
        <div className="sticky bottom-20 flex items-center justify-between gap-3 panel rounded-2xl p-3 md:bottom-4">
          <span className="pl-1 text-sm text-ink-2 tabular-nums">
            {answered}/{questions.length} respondidas
          </span>
          <button
            disabled={pending || answered === 0}
            onClick={() => {
              if (answered < questions.length && !confirm(`Faltam ${questions.length - answered} perguntas. Entregar mesmo assim?`)) return;
              hand();
            }}
            className="btn-primary"
          >
            {pending ? (nOpen ? "A corrigir (~30 s)…" : "A corrigir…") : "Entregar"}
          </button>
        </div>
      )}
    </div>
  );
}
