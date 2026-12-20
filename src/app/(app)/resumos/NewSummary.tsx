"use client";

import { useActionState, useState } from "react";
import { createSummary } from "@/app/actions-outputs";
import { Submit } from "@/components/Submit";
import { FormMessage, StudioCard } from "@/components/ui";

export function NewSummary({ courseId, topics }: { courseId: string; topics: { id: string; title: string }[] }) {
  const [state, action] = useActionState(createSummary, undefined);
  const [topicId, setTopicId] = useState("");
  const [theme, setTheme] = useState("");
  const [all, setAll] = useState(false);
  const shown = all ? topics : topics.slice(0, 6);
  return (
    <StudioCard question="O que queres resumir?" tone="block-sage">
      <form action={action} className="grid min-w-0 gap-4">
        <input type="hidden" name="courseId" value={courseId} />
        <input type="hidden" name="topicId" value={theme.trim() ? "" : topicId} />
        {topics.length > 0 && (
          <fieldset className="grid min-w-0 gap-2">
            <legend className="mb-2 text-xs font-extrabold tracking-wide text-ink-3 uppercase">Um tópico da matéria</legend>
            <div className="flex min-w-0 flex-wrap gap-2">
              {shown.map((t) => (
                <label
                  key={t.id}
                  className="flex min-h-10 max-w-full cursor-pointer items-center rounded-full border-2 border-edge bg-surface px-3.5 text-sm font-bold text-ink-2 shadow-[0_3px_0_var(--edge)] has-checked:bg-brand has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-brand/40"
                >
                  <input
                    type="radio"
                    name="topic-choice"
                    value={t.id}
                    checked={topicId === t.id && !theme.trim()}
                    onChange={() => {
                      setTopicId(t.id);
                      setTheme("");
                    }}
                    className="sr-only"
                  />
                  <span className="truncate">{t.title}</span>
                </label>
              ))}
              {topics.length > shown.length && (
                <button type="button" onClick={() => setAll(true)} className="min-h-10 rounded-full px-3 text-sm font-extrabold text-brand hover:underline">
                  Ver os {topics.length}
                </button>
              )}
            </div>
          </fieldset>
        )}
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <label htmlFor="summary-theme" className="sr-only">
            Ou escreve um tema
          </label>
          <input
            id="summary-theme"
            name="theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            className="input min-w-0"
            placeholder={topics.length ? "…ou escreve um tema: insulinas, Glasgow…" : "Escreve um tema: insulinas, Glasgow…"}
          />
          <Submit pending="A escrever (~30 s)…" className="btn-primary min-h-12 px-6">
            Criar resumo
          </Submit>
        </div>
        <FormMessage state={state} />
      </form>
    </StudioCard>
  );
}
