"use client";

import { useActionState } from "react";
import { submitCase, type FormState } from "@/app/actions";
import { confetti } from "@/components/Celebrate";
import { Submit } from "@/components/Submit";
import { FormMessage } from "@/components/ui";

const TEMPLATE = `Diagnósticos de enfermagem (por prioridade):
1.

Intervenções:
-

Avaliação:
- `;

export function AnswerForm({ id }: { id: string }) {
  const [state, action] = useActionState(async (prev: FormState, data: FormData) => {
    const res = await submitCase(prev, data);
    if (res?.ok) confetti();
    return res;
  }, undefined);
  return (
    <form action={action} className="card grid gap-3">
      <input type="hidden" name="id" value={id} />
      <label className="label" htmlFor="answer">
        O teu plano de cuidados
      </label>
      <textarea id="answer" name="answer" defaultValue={TEMPLATE} rows={14} className="input text-[15px] leading-relaxed font-semibold" />
      <FormMessage state={state} />
      <Submit pending="A corrigir (~40 s)…" className="btn-primary justify-self-start">
        Corrige-me
      </Submit>
    </form>
  );
}
