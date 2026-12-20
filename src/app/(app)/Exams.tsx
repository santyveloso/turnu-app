"use client";

import { Plus, X } from "lucide-react";
import Image from "next/image";
import { useActionState, useState } from "react";
import { addExam, deleteExam } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { Bolus, MASCOT_NAME } from "@/components/Mascot";
import { FormMessage } from "@/components/ui";

type Exam = { id: string; date: string; label: string; course: string; days: number };

const fmt = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("pt-PT", { weekday: "short", day: "numeric", month: "short" });

export function Exams({ exams, courses, activeId, startOpen = false }: { exams: Exam[]; courses: { id: string; name: string }[]; activeId: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [state, action] = useActionState(addExam, undefined);

  return (
    <div className="card p-0">
      {exams.length === 0 && !open && (
        <div className="grid overflow-hidden rounded-[inherit] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="grid content-center justify-items-start gap-3 p-6 sm:p-9">
            <p className="chip block-ochre px-2.5 py-0.5 text-xs">{MASCOT_NAME} diz</p>
            <h2 className="font-study text-[clamp(1.9rem,3.2vw,2.5rem)] leading-none">Ainda não tens avaliações marcadas</h2>
            <p className="max-w-[42ch] text-[15px] leading-relaxed text-ink-2">Adiciona a data da próxima frequência. O plano reparte a matéria pelos dias que faltam, ao teu ritmo.</p>
            <button type="button" onClick={() => setOpen(true)} className="btn-primary mt-1 min-h-12 rounded-xl px-5">
              <Plus size={16} aria-hidden="true" /> Adicionar avaliação
            </button>
          </div>
          <div className="relative min-h-40 bg-surface-2" aria-hidden="true">
            <Image src="/study/vellum-fold-sm.webp" alt="" fill sizes="(min-width: 640px) 30vw, 100vw" className="object-cover" />
            <Bolus pose="welcome" size={128} className="animate-peek absolute right-[12%] bottom-0 sm:bottom-4" />
          </div>
        </div>
      )}
      <ul className="divide-y divide-line">
        {exams.map((e) => (
          <li key={e.id} className="group flex items-center gap-3 px-4 py-3">
            <span className="grid w-12 shrink-0 text-center">
              <span className="font-study text-2xl leading-none text-brand tabular-nums">{e.days}</span>
              <span className="text-[10px] font-semibold text-ink-3 uppercase">{e.days === 1 ? "dia" : "dias"}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{e.course}</span>
              <span className="block text-xs text-ink-3">
                {e.label} · {fmt(e.date)}
              </span>
            </span>
            <button
              onClick={() => deleteExam(e.id)}
              className="rounded-lg p-1.5 text-ink-3 opacity-0 transition group-hover:opacity-100 hover:bg-surface-2 hover:text-bad focus:opacity-100"
              aria-label="Remover exame"
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <form action={action} className="grid gap-3 border-t border-line p-4">
          <select name="courseId" aria-label="Cadeira" defaultValue={activeId} className="input">
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input name="date" aria-label="Data da avaliação" type="date" className="input min-w-0" required />
            <input name="label" aria-label="Nome da avaliação" className="input min-w-0" placeholder="Exame, frequência…" defaultValue={startOpen ? "Frequência" : undefined} />
          </div>
          <FormMessage state={state} />
          <div className="flex gap-2">
            <Submit>Guardar</Submit>
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
              Cancelar
            </button>
          </div>
        </form>
      ) : exams.length > 0 ? (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 border-t border-line px-4 py-3 text-sm font-semibold text-brand hover:bg-surface-2">
          <Plus size={16} /> Adicionar exame
        </button>
      ) : null}
    </div>
  );
}
