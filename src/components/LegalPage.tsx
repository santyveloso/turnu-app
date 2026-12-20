import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";

/** Shell for /privacidade and /termos: readable column, draft notice, links between both. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="mesh min-h-dvh px-4 py-8 sm:py-12">
      <div className="mx-auto grid max-w-2xl gap-5">
        <Link href="/" className="w-fit">
          <Logo />
        </Link>
        <p role="note" className="rounded-xl border-2 border-edge block-ochre px-4 py-2.5 text-sm font-extrabold text-ink">
          Rascunho para revisão jurídica
        </p>
        <article className="panel grid gap-5 p-5 text-[15px] leading-relaxed text-ink sm:p-8 [&_h2]:mt-2 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:tracking-tight [&_li]:ml-5 [&_li]:list-disc [&_ul]:grid [&_ul]:gap-1.5">
          <header>
            <h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
            <p className="mt-1 text-sm font-bold text-ink-2">Última atualização: {updated}</p>
          </header>
          {children}
        </article>
        <nav className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm font-bold text-ink-2" aria-label="Documentos legais">
          <Link href="/privacidade" className="hover:text-ink hover:underline">Política de privacidade</Link>
          <Link href="/termos" className="hover:text-ink hover:underline">Termos de utilização</Link>
          <Link href="/" className="hover:text-ink hover:underline">Voltar ao Turnu</Link>
        </nav>
      </div>
    </main>
  );
}
