import clsx from "clsx";
import { FileText, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { Source } from "@/db/schema";
import { Bolus, MASCOT_NAME, Mascot, type Mood } from "./Mascot";

export function Logo({ className, size = 34 }: { className?: string; size?: number }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 font-display text-2xl font-black", className)} style={{ letterSpacing: "-0.05em" }}>
      <Mascot size={size} />
      turnu
    </span>
  );
}

export function IconBadge({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "sm" | "md" }) {
  return (
    <span className={clsx("grid shrink-0 place-items-center rounded-xl border-2 border-edge block-lavender", size === "sm" ? "size-8" : "size-10")}>
      <Icon aria-hidden="true" size={size === "sm" ? 16 : 19} strokeWidth={1.8} />
    </span>
  );
}

export function PageHeader({
  title,
  sub,
  action,
  icon: _icon,
}: {
  title: string;
  sub?: React.ReactNode;
  action?: React.ReactNode;
  /** Kept for callers; page titles stay icon-free so every route reads the same. */
  icon?: LucideIcon;
}) {
  void _icon;
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
      <div className="min-w-0">
        <h1 className="h1">{title}</h1>
        {sub && <p className="mt-2 max-w-[66ch] text-sm leading-relaxed text-ink-2">{sub}</p>}
      </div>
      {action}
    </header>
  );
}

/** Citation chip. Opens the original sebenta on the cited page in a new tab. */
export function SourceChip({ source, n }: { source: Source; n?: number }) {
  return (
    <a
      href={`/fonte/${source.chunkId}`}
      target="_blank"
      rel="noopener"
      title={source.quote ? `${source.quote}\n\nAbrir na sebenta` : "Abrir na sebenta"}
      className="tone-blue inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 align-middle text-xs font-bold hover:underline"
    >
      {n != null ? (
        <span className="grid size-4 place-items-center rounded-full bg-brand text-[10px] text-white">{n}</span>
      ) : (
        <FileText size={12} className="shrink-0" />
      )}
      <span className="truncate">{source.title}</span>
      <span className="shrink-0 opacity-60">p. {source.page}</span>
    </a>
  );
}

/**
 * The tool card: Bolus asks the question, the form answers it. One per tool screen
 * (Tutor, Simulados, Resumos, Casos, Ensino clínico, Cartas), so every tool opens the same way.
 */
export function StudioCard({
  question,
  kicker,
  tone = "block-lavender",
  pose = "focus",
  children,
}: {
  question: string;
  kicker?: string;
  tone?: string;
  pose?: "welcome" | "focus" | "cheer";
  children: React.ReactNode;
}) {
  return (
    <section className="panel grid min-w-0 overflow-hidden sm:grid-cols-[minmax(0,1fr)_200px]">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 p-5 sm:p-7">
        <span className="chip block-ochre w-fit text-xs">{kicker ?? `${MASCOT_NAME} diz`}</span>
        <h2 className="font-display text-[clamp(1.7rem,3vw,2.3rem)] leading-[1.05] font-extrabold tracking-tight">{question}</h2>
        {children}
      </div>
      <div className={clsx("relative hidden place-items-center border-l-2 border-edge sm:grid", tone)} aria-hidden="true">
        <Bolus pose={pose} size={140} className="animate-peek" />
      </div>
    </section>
  );
}

/** Pill-shaped suggestion that fills a field: the student's own topics or worked examples. */
export function SuggestionChips({ label, items, onPick }: { label: string; items: string[]; onPick: (v: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-xs font-extrabold tracking-wide text-ink-3 uppercase">{label}</p>
      <div className="flex min-w-0 flex-wrap gap-2">
        {items.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onPick(t)}
            className="max-w-full truncate rounded-full border-2 border-edge bg-surface px-3.5 py-1.5 text-sm font-bold text-ink-2 shadow-[0_3px_0_var(--edge)] transition hover:-translate-y-px hover:text-ink"
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Empty state: says what's missing and leads to the first useful action.
 * `bolus` is reserved for the most important empty states (no course, no sebentas).
 */
export function Empty({
  title,
  body,
  href,
  cta,
  bolus = false,
  art = "reticle",
}: {
  title: string;
  body: string;
  href?: string;
  cta?: string;
  mood?: Mood;
  bolus?: boolean;
  art?: "reticle" | "cards";
}) {
  return (
    <div className="grid min-w-0 overflow-hidden panel rounded-3xl sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="grid content-center justify-items-start gap-3 p-6 sm:p-9">
        {bolus && <p className="chip block-ochre px-2.5 py-0.5 text-xs">{MASCOT_NAME} diz</p>}
        <p className="font-study text-[clamp(1.9rem,3.4vw,2.6rem)] leading-none tracking-tight">{title}</p>
        <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-2">{body}</p>
        {href && cta && (
          <Link href={href} className="btn-primary mt-2 min-h-12 rounded-xl px-5">
            {cta}
          </Link>
        )}
      </div>
      <div className="relative min-h-40 bg-surface-2" aria-hidden="true">
        <Image src={art === "cards" ? "/study/review-cards.webp" : "/study/study-reticle.webp"} alt="" fill sizes="(min-width: 640px) 40vw, 100vw" className="object-cover" />
        {bolus && <Bolus pose="welcome" size={128} className="animate-peek absolute right-[12%] bottom-0 sm:bottom-4" />}
      </div>
    </div>
  );
}

export function NoCourse() {
  return <Empty bolus title="Ainda não tens cadeiras" body="Cria a primeira UC e dá-me as sebentas. Eu trato do resto." href="/materiais" cta="Criar UC" />;
}

export function NoMaterials({ course, body }: { course: string; body?: string }) {
  return (
    <Empty
      bolus
      title="Estou com fome de sebentas"
      body={body ?? `Ainda não há materiais de ${course}. Só respondo com o que está nas tuas sebentas, slides e protocolos.`}
      href="/materiais"
      cta="Dar-me sebentas"
    />
  );
}

export function FormMessage({ state }: { state?: { error?: string; ok?: string } }) {
  if (!state?.error && !state?.ok) return null;
  return (
    <p
      role={state.error ? "alert" : "status"}
      className={clsx("animate-bounce-in rounded-2xl px-4 py-2.5 text-sm font-bold", state.error ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok")}
    >
      {state.error ?? state.ok}
    </p>
  );
}
