"use client";

import clsx from "clsx";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { createCourse, deleteDocument, keepDocument, reanalyzeDocument, setCourse, uploadDocument, type FormState } from "@/app/actions";
import { Bolus, MASCOT_NAME } from "@/components/Mascot";
import { Submit } from "@/components/Submit";
import { BLOCK_CLASS, subjectLook } from "@/components/SubjectCard";
import { FormMessage } from "@/components/ui";

type Doc = {
  id: string;
  title: string;
  fileName: string;
  pages: number;
  status: string;
  error: string | null;
  topicsStatus: string;
  topicsError: string | null;
  coverage: number | null;
  stored: boolean;
  owner: "me" | "uc";
  chunks: number;
  offTopic: "pending" | "kept" | null;
};

const pages = (n: number) => (n === 1 ? "1 página" : `${n} páginas`);
const pageRange = (start: number, end: number | null) =>
  end == null || end === start ? `p. ${start}` : `p. ${start}–${end}`;

export function Upload({ courseId, empty = false }: { courseId: string; empty?: boolean }) {
  const [names, setNames] = useState<string[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(async (prev: FormState, data: FormData) => {
    const res = await uploadDocument(prev, data);
    if (res?.ok) {
      form.current?.reset();
      setNames([]);
    }
    return res;
  }, undefined);

  const clearSelection = () => {
    form.current?.reset();
    if (input.current) input.current.value = "";
    setNames([]);
  };

  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: () => setDrag(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(false);
      if (input.current && e.dataTransfer.files.length) {
        input.current.files = e.dataTransfer.files;
        setNames([...e.dataTransfer.files].map((f) => f.name));
      }
    },
  };

  const fileInput = (
    <input
      ref={input}
      type="file"
      name="files"
      accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
      multiple
      className="sr-only"
      onChange={(e) => setNames([...(e.target.files ?? [])].map((f) => f.name))}
    />
  );

  return (
    <form ref={form} action={action} className="grid min-w-0 gap-3">
      <input type="hidden" name="courseId" value={courseId} />

      {empty && !names.length ? (
        <label
          {...dropHandlers}
          className={clsx(
            "panel grid min-w-0 cursor-pointer overflow-hidden transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/25 sm:grid-cols-[minmax(0,1fr)_200px]",
            drag && "border-brand bg-brand-soft/40",
          )}
        >
          <div className="grid min-w-0 content-center justify-items-start gap-3 p-6 sm:p-8">
            <span className="chip block-ochre text-xs">{MASCOT_NAME} diz</span>
            <h2 className="font-display text-[clamp(1.65rem,3vw,2.2rem)] leading-[1.05] font-extrabold tracking-tight">
              {drag ? "Larga as sebentas aqui" : "Dá-me as sebentas desta cadeira"}
            </h2>
            <p className="max-w-[44ch] text-sm leading-relaxed font-semibold text-ink-2">
              Arrasta PDFs com texto, TXT ou MD para aqui (até 40 MB). Eu divido-os em tópicos para o Plano, Simulados e Tutor.
            </p>
            <span className="btn-primary mt-1 text-sm">
              <UploadCloud size={17} strokeWidth={2.2} aria-hidden="true" />
              Escolher ficheiros
            </span>
          </div>
          <div
            className={clsx(
              "grid place-items-center border-t-2 border-edge p-5 sm:border-t-0 sm:border-l-2",
              drag ? "block-sage" : "block-lavender",
            )}
            aria-hidden="true"
          >
            <Bolus pose="welcome" size={132} className="animate-peek" />
          </div>
          {fileInput}
        </label>
      ) : (
        <div
          className={clsx(
            "panel overflow-hidden transition-colors",
            drag && "border-brand block-lavender",
          )}
        >
          <label
            {...dropHandlers}
            className={clsx(
              "flex cursor-pointer flex-col gap-3.5 p-4 transition-colors has-focus-visible:ring-4 has-focus-visible:ring-brand/25 sm:flex-row sm:items-center sm:justify-between sm:p-5",
              !drag && "hover:bg-surface-2/45",
            )}
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <span
                className={clsx(
                  "grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-edge shadow-[0_2px_0_var(--edge)]",
                  drag ? "bg-surface text-brand" : "block-lavender text-ink",
                )}
              >
                <FileUp size={21} strokeWidth={2} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-lg leading-tight font-extrabold tracking-tight text-ink">
                  {drag
                    ? "Larga os ficheiros aqui"
                    : names.length
                      ? names.length === 1
                        ? "1 ficheiro pronto a carregar"
                        : `${names.length} ficheiros prontos a carregar`
                      : "Juntar mais sebentas"}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-ink-2 sm:text-sm">
                  Arrasta para aqui · PDF com texto, TXT ou MD · até 40 MB
                </p>
              </div>
            </div>
            <span className="btn-ghost w-full shrink-0 text-sm sm:w-auto">
              <UploadCloud size={16} strokeWidth={2.2} aria-hidden="true" />
              {names.length ? "Trocar ficheiros" : "Escolher ficheiros"}
            </span>
            {fileInput}
          </label>

          {names.length > 0 && (
            <div className="grid gap-3 border-t-2 border-dashed border-line bg-surface-2/50 px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-1.5">
                {names.map((n) => (
                  <span
                    key={n}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-xl border-2 border-edge bg-surface px-2.5 py-1 text-xs font-extrabold text-ink"
                  >
                    <FileText size={13} className="shrink-0 text-brand" aria-hidden="true" />
                    <span className="truncate">{n}</span>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1 rounded-xl px-2 py-1 text-xs font-extrabold text-ink-2 hover:bg-surface-3/60 hover:text-ink"
                >
                  <X size={13} aria-hidden="true" /> Limpar
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Submit pending="A carregar…" className="btn-primary text-sm">
                  Carregar {names.length === 1 ? "ficheiro" : `${names.length} ficheiros`}
                </Submit>
              </div>
            </div>
          )}
        </div>
      )}

      <FormMessage state={state} />
    </form>
  );
}

type Topic = { id: string; title: string; pageStart: number | null; pageEnd: number | null; examWeight: number };

function TopicRow({ t, index }: { t: Topic; index: number }) {
  const highYield = t.examWeight > 1;
  return (
    <li className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <span
        className={clsx(
          "grid size-6 shrink-0 place-items-center rounded-lg border-2 border-edge",
          highYield ? "block-ochre text-ink" : "bg-surface-2 text-[11px] font-extrabold text-ink-2 tabular-nums",
        )}
        title={highYield ? "Costuma sair na frequência" : undefined}
      >
        {highYield ? (
          <Star size={11} strokeWidth={2.5} className="fill-current" aria-label="Costuma sair" />
        ) : (
          index + 1
        )}
      </span>
      <span className="min-w-0 flex-1 text-sm leading-snug font-bold text-ink">{t.title}</span>
      {t.pageStart != null && (
        <span className="shrink-0 whitespace-nowrap rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-extrabold text-ink-2 tabular-nums">
          {pageRange(t.pageStart, t.pageEnd)}
        </span>
      )}
    </li>
  );
}

const iconActionClass =
  "grid size-9 shrink-0 place-items-center rounded-xl border-2 border-edge bg-surface text-ink shadow-[0_2px_0_var(--edge)] transition hover:bg-surface-2 active:translate-y-0.5 active:shadow-none disabled:opacity-50";

export function DocumentList({ docs, topics }: { docs: Doc[]; topics: Record<string, Topic[]> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Poll while anything is being read or analysed.
  const processing = docs.some(
    (d) => d.status === "processing" || d.topicsStatus === "running" || (d.status === "ready" && d.topicsStatus === "pending"),
  );

  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => router.refresh(), 2500);
    return () => clearInterval(t);
  }, [processing, router]);

  const act = async (id: string, fn: () => Promise<FormState>) => {
    setBusy(id);
    const r = await fn();
    setMsg((m) => ({ ...m, [id]: r?.error ?? r?.ok ?? "" }));
    setBusy(null);
    router.refresh();
  };

  if (docs.length === 0) return null;

  const hasHighYield = docs.some((d) => (topics[d.id] ?? []).some((t) => t.examWeight > 1));

  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5" aria-label="Sebentas carregadas">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-xs font-extrabold tracking-wider text-ink-2 uppercase">
          Sebentas da cadeira
        </h2>
        {hasHighYield && (
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-2">
            <span className="grid size-4 shrink-0 place-items-center rounded border-[1.5px] border-edge block-ochre">
              <Star size={9} strokeWidth={2.6} className="fill-current" aria-hidden="true" />
            </span>
            Costuma sair na frequência
          </p>
        )}
      </div>

      {docs.map((d) => {
        const ts = topics[d.id] ?? [];
        const mine = d.owner === "me";
        const failed = d.status === "failed" || d.topicsStatus === "failed";
        const suspect = d.offTopic === "pending";
        const working = !suspect && (d.status === "processing" || d.topicsStatus === "running" || (d.status === "ready" && d.topicsStatus === "pending"));
        const ready = d.status === "ready" && d.topicsStatus === "done";
        const isOpen = !!expanded[d.id];
        const top = [...ts].sort((x, y) => y.examWeight - x.examWeight).slice(0, 3);
        const visibleTopics = isOpen ? ts : top;

        return (
          <article key={d.id} className="panel min-w-0 overflow-hidden">
            <div className="flex items-start gap-3 p-4 sm:gap-3.5 sm:p-5">
              <span
                className={clsx(
                  "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-edge shadow-[0_2px_0_var(--edge)]",
                  failed ? "block-clay text-bad" : suspect ? "block-ochre text-ink" : working ? "block-ochre text-ink" : "block-lavender text-ink",
                )}
              >
                {failed || suspect ? (
                  <AlertTriangle size={19} strokeWidth={2.1} aria-hidden="true" />
                ) : working ? (
                  <Loader2 size={19} strokeWidth={2.1} className="animate-spin" aria-hidden="true" />
                ) : (
                  <FileText size={19} strokeWidth={2} aria-hidden="true" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <h3 className="line-clamp-2 font-display text-lg leading-snug font-extrabold tracking-tight break-words text-ink sm:text-xl">
                  {d.title}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-ink-2">
                  <span
                    className={clsx(
                      "inline-flex items-center rounded-full border-[1.5px] border-edge px-2 py-0.5 text-[11px] leading-none font-extrabold",
                      mine ? "bg-surface-2 text-ink-2" : "block-lavender text-ink",
                    )}
                  >
                    {mine ? "só tu" : "biblioteca da UC"}
                  </span>

                  {d.status === "processing" && <span>A ler com atenção… (1–2 min)</span>}
                  {d.status === "failed" && <span className="text-bad">{d.error ?? "Falhou a leitura"}</span>}
                  {d.status === "ready" && d.topicsStatus === "running" && (
                    <span className="tabular-nums">{pages(d.pages)} · a dividir em tópicos…</span>
                  )}
                  {suspect && <span className="tabular-nums">{pages(d.pages)} · à espera da tua confirmação</span>}
                  {d.status === "ready" && d.topicsStatus === "pending" && !suspect && (
                    <span className="tabular-nums">{pages(d.pages)} · na fila para análise</span>
                  )}
                  {d.status === "ready" && d.topicsStatus === "failed" && (
                    <span className="text-bad">Não consegui dividir em tópicos: {d.topicsError ?? "erro"}</span>
                  )}
                  {ready && (
                    <span className="inline-flex items-start gap-1 tabular-nums">
                      <CheckCircle2 size={13} strokeWidth={2.4} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
                      <span>
                        {pages(d.pages)} · {ts.length === 1 ? "1 tópico" : `${ts.length} tópicos`}
                        {d.coverage != null ? ` · ${d.coverage}% cobertas` : ""}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {d.stored && d.status === "ready" && (
                  <a
                    href={`/api/docs/${d.id}`}
                    target="_blank"
                    rel="noopener"
                    className={iconActionClass}
                    aria-label="Abrir original"
                    title="Abrir original"
                  >
                    <ExternalLink size={15} strokeWidth={2.2} />
                  </a>
                )}
                {mine && failed && (
                  <button
                    disabled={busy === d.id}
                    onClick={() => act(d.id, () => reanalyzeDocument(d.id))}
                    className={iconActionClass}
                    aria-label="Tentar outra vez"
                    title="Tentar outra vez"
                  >
                    {busy === d.id ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} strokeWidth={2.2} />}
                  </button>
                )}
                {mine && ready && (
                  <button
                    disabled={busy === d.id}
                    onClick={() => act(d.id, () => reanalyzeDocument(d.id))}
                    className={iconActionClass}
                    aria-label="Reanalisar"
                    title="Reanalisar tópicos"
                  >
                    {busy === d.id ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} strokeWidth={2.2} />}
                  </button>
                )}
                {mine && (
                  <button
                    onClick={() =>
                      confirm(`Apagar "${d.title}"? O progresso nos tópicos desta sebenta também desaparece.`) &&
                      act(d.id, () => deleteDocument(d.id))
                    }
                    className={clsx(iconActionClass, "hover:block-clay hover:text-bad")}
                    aria-label="Apagar"
                    title="Apagar sebenta"
                  >
                    <Trash2 size={15} strokeWidth={2.2} />
                  </button>
                )}
              </div>
            </div>

            {msg[d.id] && (
              <p className="mx-4 mb-3 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-ink-2 sm:mx-5">
                {msg[d.id]}
              </p>
            )}

            {suspect && (
              <div role="status" className="mx-4 mb-4 grid gap-2.5 rounded-xl border-2 border-edge block-ochre px-3.5 py-3 sm:mx-5 sm:flex sm:items-center sm:justify-between">
                <p className="text-sm font-bold text-ink">
                  Isto não parece matéria de Enfermagem. Queres mantê-la?
                  <span className="mt-0.5 block text-xs font-semibold text-ink-2">Enquanto não confirmares, não entra nas sessões, nos simulados nem no Tutor.</span>
                </p>
                {mine && (
                  <div className="flex shrink-0 gap-2">
                    <button disabled={busy === d.id} onClick={() => act(d.id, () => keepDocument(d.id))} className="btn-primary px-4 py-2 text-sm">
                      Manter
                    </button>
                    <button
                      disabled={busy === d.id}
                      onClick={() => act(d.id, () => deleteDocument(d.id))}
                      className="btn px-4 py-2 text-sm hover:block-clay hover:text-bad"
                    >
                      Apagar
                    </button>
                  </div>
                )}
              </div>
            )}

            {ready && d.coverage != null && d.coverage < 70 && (
              <p className="mx-4 mb-4 rounded-xl border-2 border-edge block-ochre px-3.5 py-2.5 text-xs font-bold text-ink sm:mx-5">
                Os tópicos cobrem só {d.coverage}% das páginas (o resto parece ser capas, índices ou bibliografia). Se faltar matéria, reanalisa.
              </p>
            )}

            {ts.length > 0 && (
              <div className="border-t-2 border-dashed border-line px-4 py-3.5 sm:px-5 sm:py-4">
                <ol
                  className="divide-y divide-dashed divide-line"
                  aria-label={isOpen ? "Todos os tópicos" : "Tópicos que mais costumam sair"}
                >
                  {visibleTopics.map((t, i) => (
                    <TopicRow key={t.id} t={t} index={i} />
                  ))}
                </ol>
                {ts.length > top.length && (
                  <div className="mt-3 border-t border-dashed border-line pt-2.5">
                    <button
                      type="button"
                      onClick={() => setExpanded((e) => ({ ...e, [d.id]: !e[d.id] }))}
                      aria-expanded={isOpen}
                      className="inline-flex items-center gap-1 text-sm font-extrabold text-brand hover:underline"
                    >
                      {isOpen ? "Mostrar só os 3 principais" : `Ver todos os ${ts.length} tópicos`}
                      <ChevronDown
                        size={15}
                        strokeWidth={2.4}
                        className={clsx("transition-transform", isOpen && "rotate-180")}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function NewCourse() {
  const [state, action] = useActionState(createCourse, undefined);
  return (
    <details className="group">
      <summary className="btn-ghost w-full cursor-pointer list-none justify-center text-sm [&::-webkit-details-marker]:hidden">
        <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
        Nova cadeira
      </summary>
      <form action={action} className="mt-3 grid grid-cols-2 gap-3 rounded-2xl border-2 border-edge bg-surface p-4">
        <div className="col-span-2">
          <label className="label">Nome</label>
          <input name="name" className="input" placeholder="Ex.: Farmacologia" required />
        </div>
        <div>
          <label className="label">Ano</label>
          <select name="year" className="input">
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={y}>
                {y}.º
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Semestre</label>
          <select name="semester" className="input">
            <option value={1}>1.º</option>
            <option value={2}>2.º</option>
          </select>
        </div>
        <Submit className="btn-primary col-span-2">Criar cadeira</Submit>
        <div className="col-span-2">
          <FormMessage state={state} />
        </div>
      </form>
    </details>
  );
}

export function CourseList({ courses, activeId }: { courses: { id: string; name: string; year: number; docs: number }[]; activeId: string }) {
  const year = courses.find((c) => c.id === activeId)?.year;
  const near = courses.filter((c) => c.year === year || c.id === activeId);
  const rest = courses.filter((c) => !near.includes(c));
  const row = (c: (typeof courses)[number]) => {
    const { block, icon: Icon } = subjectLook(c.name, c.id);
    const active = c.id === activeId;
    return (
      <button
        key={c.id}
        onClick={() => setCourse(c.id)}
        aria-current={active || undefined}
        className={clsx(
          "flex min-h-12 w-full items-center gap-3 rounded-xl border-2 px-2.5 py-2 text-left transition",
          active
            ? "border-edge bg-surface-2 shadow-[0_2px_0_var(--edge)]"
            : "border-transparent hover:bg-surface-2/70",
        )}
      >
        <span
          className={clsx(
            "grid size-9 shrink-0 place-items-center rounded-xl border-2 border-edge",
            BLOCK_CLASS[block],
          )}
        >
          <Icon aria-hidden="true" size={17} strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-extrabold text-ink">{c.name}</span>
          <span className="block text-xs font-semibold text-ink-2">
            {c.year}.º ano ·{" "}
            {c.docs ? (
              <span className="font-extrabold text-ok">
                {c.docs} {c.docs === 1 ? "sebenta" : "sebentas"}
              </span>
            ) : (
              "sem sebentas"
            )}
          </span>
        </span>
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-1">
      {near.map(row)}
      {rest.length > 0 && (
        <details className="group mt-1">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-xl px-2.5 text-sm font-extrabold text-brand hover:bg-surface-2/60 [&::-webkit-details-marker]:hidden">
            Ver todas as cadeiras ({courses.length})
            <ChevronDown size={15} strokeWidth={2.4} className="transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-1 flex flex-col gap-1">{rest.map(row)}</div>
        </details>
      )}
    </div>
  );
}
