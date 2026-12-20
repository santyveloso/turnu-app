import { ArrowRight, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { TOOLS } from "@/components/nav-items";
import { BLOCK_CLASS, type Block } from "@/components/SubjectCard";
import { PageHeader } from "@/components/ui";

const TONES: Block[] = ["lavender", "sage", "ochre", "sky", "clay", "rose"];

export default function Treino() {
  return (
    <div>
      <PageHeader title="Ferramentas" icon={LayoutGrid} sub="Para quando já sabes o que queres treinar." />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {TOOLS.map(({ href, label, icon: Icon, blurb }, i) => (
          <li key={href}>
            <Link
              href={href}
              className={`${BLOCK_CLASS[TONES[i]]} group relative flex h-full min-h-[88px] items-center gap-4 overflow-hidden rounded-[22px] border-2 border-edge px-4 py-3.5 shadow-[0_4px_0_var(--edge)] transition-transform duration-150 hover:-translate-y-0.5 sm:grid sm:min-h-[200px] sm:content-between sm:gap-6 sm:rounded-[22px] sm:p-6 motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-edge bg-surface sm:size-14"><Icon aria-hidden="true" strokeWidth={1.8} className="size-6 sm:size-7" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-study text-[1.6rem] leading-none tracking-tight sm:text-[1.9rem]">{label}</span>
                <span className="mt-1.5 block text-sm font-semibold text-ink-2">{blurb}</span>
              </span>
              <ArrowRight aria-hidden="true" size={20} className="shrink-0 opacity-60 transition-transform group-hover:translate-x-1 group-hover:opacity-100 motion-reduce:transition-none sm:absolute sm:top-6 sm:right-6" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
