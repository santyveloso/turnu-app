"use client";

import { Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { deleteAccount } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { FormMessage } from "@/components/ui";

export function DeleteAccount() {
  const [state, action] = useActionState(deleteAccount, undefined);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-fit text-sm font-extrabold text-bad hover:underline">
        Apagar conta
      </button>
    );

  return (
    <form action={action} className="grid gap-3 rounded-2xl border-2 border-edge block-clay p-4">
      <p className="text-sm font-bold text-ink">
        Isto apaga para sempre a tua conta, as sebentas e os ficheiros que carregaste, as conversas com o Tutor, o progresso e tudo o resto. Não dá
        para desfazer. Se quiseres uma cópia, exporta os dados antes.
      </p>
      <label className="grid gap-1.5 text-sm font-bold text-ink">
        Escreve APAGAR para confirmar
        <input
          name="confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="input max-w-56 bg-surface"
        />
      </label>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <Submit pending="A apagar…" disabled={typed.trim().toUpperCase() !== "APAGAR"} className="btn-primary bg-bad text-sm">
          <Trash2 size={15} strokeWidth={2.2} aria-hidden="true" /> Apagar a minha conta
        </Submit>
        <button type="button" onClick={() => { setOpen(false); setTyped(""); }} className="btn text-sm">
          Cancelar
        </button>
      </div>
    </form>
  );
}
