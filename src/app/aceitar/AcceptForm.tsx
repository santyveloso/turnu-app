"use client";

import { useActionState } from "react";
import { acceptTerms, leave } from "@/app/actions";
import styles from "@/app/entrar/auth-artwork.module.css";
import { Submit } from "@/components/Submit";
import { TermsCheckbox } from "@/components/TermsCheckbox";
import { FormMessage } from "@/components/ui";

export function AcceptForm({ name, updated }: { name: string; updated: boolean }) {
  const [state, action] = useActionState(acceptTerms, undefined);
  return (
    <>
      <form action={action} className={styles.formStack}>
        <h1 className={styles.formTitle}>Olá, {name.split(" ")[0]}</h1>
        <p className={styles.formLead}>
          {updated
            ? "Atualizámos a política de privacidade e os termos. Lê e aceita para continuares."
            : "Antes de continuares, lê e aceita a política de privacidade e os termos do Turnu."}
        </p>
        <TermsCheckbox />
        <FormMessage state={state} />
        <Submit className={styles.primaryAction} pending="A guardar…">Aceitar e continuar</Submit>
      </form>
      <form action={leave} className="mt-3 grid justify-items-center">
        <button className="text-sm font-semibold text-ink-2 underline-offset-4 hover:text-ink hover:underline">Sair</button>
      </form>
    </>
  );
}
