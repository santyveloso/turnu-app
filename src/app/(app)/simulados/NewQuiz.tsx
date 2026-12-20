"use client";

import { ChevronDown } from "lucide-react";
import { useActionState, useState } from "react";
import { createQuiz } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { FormMessage } from "@/components/ui";

type Choice = { value: string; label: string };

const COUNTS: Choice[] = ["5", "10", "15", "20"].map((v) => ({ value: v, label: v }));
const OPEN: Choice[] = [
  { value: "0", label: "Nenhuma" },
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "4", label: "4" },
];
const MINUTES: Choice[] = [
  { value: "0", label: "Sem limite" },
  { value: "10", label: "10 min" },
  { value: "20", label: "20 min" },
  { value: "45", label: "45 min" },
  { value: "90", label: "90 min" },
];

/** One row of pill-shaped radio buttons; the native radios keep keyboard and screen-reader behaviour. */
function Pills({ name, legend, choices, value, onChange }: { name: string; legend: string; choices: Choice[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="grid min-w-0 content-start gap-2">
      <legend className="mb-2 text-xs font-bold tracking-wide text-ink-3 uppercase">{legend}</legend>
      <div className="flex flex-wrap items-start gap-2">
        {choices.map((c) => (
          <label
            key={c.value}
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border-2 border-edge bg-surface px-4 text-sm font-bold text-ink-2 shadow-[0_3px_0_var(--edge)] transition hover:border-brand/50 hover:text-ink has-checked:bg-brand has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-brand/40"
          >
            <input type="radio" name={name} value={c.value} checked={value === c.value} onChange={() => onChange(c.value)} className="sr-only" />
            {c.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function NewQuiz({ courseId, exams, examId }: { courseId: string; exams: { id: string; label: string }[]; examId: string }) {
  const [state, action] = useActionState(createQuiz, undefined);
  const [scope, setScope] = useState(exams.some((e) => e.id === examId) ? examId : exams[0]?.id ?? "all");
  const [count, setCount] = useState("10");
  const [open, setOpen] = useState("2");
  const [minutes, setMinutes] = useState("20");
  const isExam = exams.some((e) => e.id === scope);
  // The server allows at most a third of the questions to be open-ended.
  const maxOpen = Math.floor(Number(count) / 3);
  const openChoices = OPEN.filter((o) => Number(o.value) <= maxOpen);
  const openValue = Number(open) > maxOpen ? openChoices[openChoices.length - 1].value : open;

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="examId" value={isExam ? scope : ""} />
      <input type="hidden" name="open" value={openValue} />

      <Pills
        name="scope-choice"
        legend="O que sai"
        value={scope}
        onChange={setScope}
        choices={[...exams.map((e) => ({ value: e.id, label: `Matéria da ${e.label}` })), { value: "all", label: "Matéria toda" }, { value: "topic", label: "Um tema" }]}
      />
      {scope === "topic" && (
        <div className="-mt-3 grid gap-1.5">
          <label htmlFor="quiz-topic" className="sr-only">
            Tema do simulado
          </label>
          <input id="quiz-topic" name="topic" required autoFocus className="input" placeholder="Ex.: higiene das mãos, precauções básicas…" />
        </div>
      )}
      {isExam && <p className="-mt-3 text-sm text-ink-2">Cobre os tópicos que escolheste para esta frequência no Plano.</p>}

      {/* Sensible defaults up front; the knobs stay one tap away (closed <details> still submit their inputs). */}
      <details className="group rounded-2xl border-2 border-dashed border-line px-4 py-3 open:border-solid open:border-edge">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-ink-2 [&::-webkit-details-marker]:hidden">
          <span className="font-extrabold text-ink">
            {count} perguntas · {openValue === "0" ? "sem desenvolvimento" : `${openValue} de desenvolvimento`} · {minutes === "0" ? "sem limite de tempo" : `${minutes} min`}
          </span>
          <span className="ml-auto inline-flex items-center gap-1 text-brand">
            Personalizar <ChevronDown size={15} className="transition group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        <div className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          <Pills name="count" legend="Perguntas" value={count} onChange={setCount} choices={COUNTS} />
          <Pills name="open-choice" legend="De desenvolvimento" value={openValue} onChange={setOpen} choices={openChoices} />
          <Pills name="minutes" legend="Tempo" value={minutes} onChange={setMinutes} choices={MINUTES} />
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <Submit pending="A preparar o simulado (~1 min)…" className="btn-primary min-h-12 px-6">
          Criar simulado
        </Submit>
        <p className="text-sm text-ink-3">Demora cerca de 1 minuto. Os erros entram na tua revisão.</p>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
