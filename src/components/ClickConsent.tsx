"use client";

import { useState, useTransition } from "react";
import { setClickConsent } from "@/app/actions";

/** Test-phase banner, shown until the student answers. Refusing blocks nothing. */
export function ClickConsent() {
  const [pending, start] = useTransition();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const answer = (choice: "yes" | "no") =>
    start(async () => {
      await setClickConsent(choice);
      setGone(true);
    });
  return (
    <section
      data-click-ui=""
      aria-labelledby="click-consent-t"
      className="animate-bounce-in panel fixed right-4 bottom-40 left-4 z-40 grid gap-3 rounded-3xl p-4 md:right-24 md:bottom-6 md:left-auto md:w-[26rem]"
    >
      <p id="click-consent-t" className="text-sm font-bold text-ink">
        Estás a testar o Turnu. Podemos registar os teus cliques e a navegação (nunca o que escreves) para melhorar a app?
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending} onClick={() => answer("yes")} className="btn-primary text-sm">
          Aceitar
        </button>
        <button type="button" disabled={pending} onClick={() => answer("no")} className="btn text-sm">
          Recusar
        </button>
        <a href="/privacidade#fase-de-testes" className="ml-auto text-xs font-bold text-ink-2 underline hover:text-ink">
          Saber mais
        </a>
      </div>
    </section>
  );
}

/** Profile line to change the answer later (test phase only). */
export function ClickConsentSetting({ value }: { value: string | null }) {
  const [pending, start] = useTransition();
  const on = value === "yes";
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-line p-3">
      <p className="min-w-0 flex-1 text-sm font-semibold text-ink-2">
        <span className="block font-bold text-ink">Registo de cliques da fase de testes</span>
        {on ? "Ligado: guardamos cliques e navegação, nunca o que escreves." : value === "no" ? "Desligado." : "Ainda não respondeste."}
      </p>
      <button type="button" disabled={pending} onClick={() => start(() => setClickConsent(on ? "no" : "yes"))} className="btn text-sm">
        {on ? "Desligar" : "Ligar"}
      </button>
    </div>
  );
}
