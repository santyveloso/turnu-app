import Link from "next/link";

/** The required consent line of the sign-up and acceptance forms (field name "terms"). */
export function TermsCheckbox() {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-ink-2">
      <input type="checkbox" name="terms" required className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
      <span>
        Li a{" "}
        <Link href="/privacidade" target="_blank" className="font-bold text-brand underline-offset-2 hover:underline">
          política de privacidade
        </Link>{" "}
        e os{" "}
        <Link href="/termos" target="_blank" className="font-bold text-brand underline-offset-2 hover:underline">
          termos
        </Link>
        . Sou responsável pelo conteúdo que carrego e escrevo, e não vou colocar dados identificáveis de doentes.
      </span>
    </label>
  );
}
