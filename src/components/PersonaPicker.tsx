"use client";

import clsx from "clsx";
import { GraduationCap, Lightbulb, Users, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { PERSONA_IDS, PERSONAS, personaId, type PersonaId } from "@/lib/personas";

export const PERSONA_ICON: Record<PersonaId, LucideIcon> = { explicador: GraduationCap, socratico: Lightbulb, amigo: Users };

/** Who the student talks to in this chat. Native radios (name="persona") inside the surrounding form. */
export function PersonaPicker({ initial, className }: { initial: string; className?: string }) {
  const [value, setValue] = useState<PersonaId>(personaId(initial));
  return (
    <fieldset className={clsx("grid min-w-0 justify-items-center gap-1.5", className)}>
      <legend className="sr-only">Com quem queres estudar</legend>
      <div className="flex flex-wrap justify-center gap-2">
        {PERSONA_IDS.map((id) => {
          const Icon = PERSONA_ICON[id];
          return (
            <label
              key={id}
              className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border-2 border-edge bg-surface px-3.5 text-sm font-extrabold text-ink-2 shadow-[0_3px_0_var(--edge)] transition hover:text-ink has-checked:bg-brand has-checked:text-white has-focus-visible:ring-4 has-focus-visible:ring-brand/30"
            >
              <input type="radio" name="persona" value={id} checked={value === id} onChange={() => setValue(id)} className="sr-only" />
              <Icon size={16} strokeWidth={2.4} aria-hidden="true" />
              {PERSONAS[id].name}
            </label>
          );
        })}
      </div>
      <p className="text-xs font-bold text-ink-3" aria-live="polite">
        {PERSONAS[value].tagline}
      </p>
    </fieldset>
  );
}
