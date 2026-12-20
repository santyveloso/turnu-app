"use client";

import { useActionState } from "react";
import { setEmail } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { FormMessage } from "@/components/ui";

export function EmailForm({ current }: { current: string }) {
  const [state, action] = useActionState(setEmail, undefined);
  return (
    <form action={action} className="grid gap-2">
      <div className="flex gap-2">
        <input name="email" type="email" defaultValue={current} required placeholder="o.teu@email.pt" className="input" />
        <Submit className="btn-primary shrink-0">{current ? "Mudar" : "Guardar email"}</Submit>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
