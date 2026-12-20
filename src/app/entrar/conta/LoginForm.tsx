"use client";

import { useActionState } from "react";
import { requestLogin } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { FormMessage } from "@/components/ui";
import styles from "../auth-artwork.module.css";

export function LoginForm() {
  const [state, action] = useActionState(requestLogin, undefined);
  return (
    <form action={action} className="grid w-full gap-3">
      <div className="grid gap-1.5">
        <label htmlFor="login-email" className="text-sm font-semibold">Email</label>
        <input id="login-email" name="email" type="email" required autoComplete="email" spellCheck={false} className={`input ${styles.field}`} />
      </div>
      <Submit pending="A enviar…" className={styles.primaryAction}>
        Enviar link
      </Submit>
      <FormMessage state={state} />
      {state?.link && (
        <a href={state.link} className="btn-ghost w-full py-3 text-sm">
          Abrir o link de entrada →
        </a>
      )}
    </form>
  );
}
