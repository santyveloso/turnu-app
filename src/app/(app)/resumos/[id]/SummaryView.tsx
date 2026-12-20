"use client";

import { ArrowLeft, Download, Pencil, Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteSummary, saveSummary } from "@/app/actions-outputs";
import { ReportButton } from "@/components/ReportButton";
import type { Source } from "@/db/schema";
import { Md } from "@/components/Md";
import { SourceChip } from "@/components/ui";

/** Saved summary: read with numbered sources, edit in markdown, export .md or print to PDF. */
export function SummaryView(props: { id: string; title: string; content: string; sources: Source[] }) {
  const [title, setTitle] = useState(props.title);
  const [content, setContent] = useState(props.content);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const download = () => {
    const refs = props.sources.map((s, i) => `${i + 1}. ${s.title}, p. ${s.page}`).join("\n");
    const md = `# ${title}\n\n${content}\n\n---\nFontes:\n${refs}\n`;
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${title.replace(/[^\p{L}\p{N} -]/gu, "").trim() || "resumo"}.md` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-5 print:max-w-none">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href="/resumos" className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Voltar">
          <ArrowLeft size={18} />
        </Link>
        <div className="ml-auto flex flex-wrap gap-2">
          <button onClick={() => setEditing((e) => !e)} className="btn-ghost px-3.5 py-2 text-sm">
            <Pencil size={15} /> {editing ? "Ver" : "Editar"}
          </button>
          <button onClick={download} className="btn-ghost px-3.5 py-2 text-sm">
            <Download size={15} /> .md
          </button>
          <button onClick={() => window.print()} className="btn-ghost px-3.5 py-2 text-sm">
            <Printer size={15} /> PDF
          </button>
          <button onClick={() => confirm("Apagar este resumo?") && deleteSummary(props.id)} className="btn-ghost px-3 py-2 text-sm hover:text-bad" aria-label="Apagar">
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {editing ? (
        <div className="grid gap-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="input text-xl font-black" />
          <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={24} className="input font-mono text-sm leading-relaxed" />
          <div className="flex items-center gap-3">
            <button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await saveSummary(props.id, title, content);
                  setMsg(r?.ok ?? r?.error ?? null);
                  setEditing(false);
                })
              }
              className="btn-primary"
            >
              {pending ? "A guardar…" : "Guardar"}
            </button>
            <span className="text-xs font-bold text-ink-3">Markdown: ## título, - lista, **negrito**. Os números [1] apontam para as fontes.</span>
          </div>
        </div>
      ) : (
        <article className="card p-7 print:border-0 print:p-0 print:shadow-none">
          <h1 className="h1 mb-4">{title}</h1>
          <Md>{content}</Md>
        </article>
      )}
      {msg && <p className="text-sm font-bold text-ok print:hidden">{msg}</p>}

      {props.sources.length > 0 && (
        <section className="grid gap-2">
          <div className="text-sm font-black text-ink-2">Fontes (abrem a sebenta na página)</div>
          <div className="flex flex-wrap gap-1.5">
            {props.sources.map((s, i) => (
              <SourceChip key={s.chunkId} source={s} n={i + 1} />
            ))}
          </div>
        </section>
      )}
      <div className="print:hidden">
        <ReportButton kind="source" context={{ summaryId: props.id }} />
      </div>
    </div>
  );
}
