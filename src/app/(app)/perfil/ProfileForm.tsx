"use client";

import clsx from "clsx";
import { useActionState, useState } from "react";
import { updateProfile } from "@/app/actions";
import { MASCOT_COLORS, Mascot, type MascotColor } from "@/components/Mascot";
import { Submit } from "@/components/Submit";
import { FormMessage } from "@/components/ui";

export function ProfileForm(props: { goal: number; color: string }) {
  const [state, action] = useActionState(updateProfile, undefined);
  const [goal, setGoal] = useState(props.goal);
  const [color, setColor] = useState(props.color as MascotColor);
  return (
    <form action={action} className="grid min-w-0 grid-cols-1 gap-8">
      <input type="hidden" name="goal" value={goal} />
      <input type="hidden" name="color" value={color} />

      <section>
        <h2 className="h2 mb-3">Meta diária</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setGoal(n)}
              className={clsx("tile min-w-0 px-2 py-3 text-center font-bold", goal === n && "!bg-brand-soft ring-4 ring-brand/25")}
            >
              {n} {n === 1 ? "sessão" : "sessões"}
              <span className="block text-xs font-bold text-ink-3">~{n * 5} min</span>
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <Mascot color={color} size={64} />
        <div className="flex flex-wrap gap-2">
          {(Object.keys(MASCOT_COLORS) as MascotColor[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={c}
              className={clsx("size-11 rounded-full border-2 border-edge", color === c && "ring-4 ring-brand/30")}
              aria-pressed={color === c}
              style={{ background: MASCOT_COLORS[c] }}
            />
          ))}
        </div>
      </section>

      <FormMessage state={state} />
      <Submit className="btn-primary justify-self-start px-8">Guardar</Submit>
    </form>
  );
}
