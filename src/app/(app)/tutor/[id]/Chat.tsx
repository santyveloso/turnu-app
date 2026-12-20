"use client";

import { PERSONA_ICON } from "@/components/PersonaPicker";
import { PERSONAS, type PersonaId } from "@/lib/personas";
import { ArrowLeft, ArrowUp, Layers, ListChecks, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteConversation } from "@/app/actions";
import { cardsFromConversation, quizFromConversation } from "@/app/actions-outputs";
import { Mascot } from "@/components/Mascot";
import { ReportButton } from "@/components/ReportButton";
import type { Segment, Source } from "@/db/schema";
import { Md } from "@/components/Md";
import { SourceChip } from "@/components/ui";

type Msg = { id: string; role: "user" | "assistant"; content: string; segments: Segment[] | null; error?: boolean };

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: number) => String(n).replace(/\d/g, (d) => SUP[Number(d)]);

/** Number sources per message and append superscript markers to the cited segments. */
function render(segments: Segment[]) {
  const sources: Source[] = [];
  const text = segments
    .map((seg) => {
      if (!seg.sources.length) return seg.text;
      const refs = seg.sources.map((s) => {
        let i = sources.findIndex((x) => x.chunkId === s.chunkId);
        if (i < 0) i = sources.push(s) - 1;
        return sup(i + 1);
      });
      // Put the marker before trailing whitespace/newlines so it stays on the cited line.
      const m = seg.text.match(/^([\s\S]*?)(\s*)$/)!;
      return `${m[1]}${refs.join("˒")}${m[2]}`;
    })
    .join("");
  return { text, sources };
}

const SUGGESTIONS = [
  "Explica-me isto como se fosse para o exame de amanhã",
  "Quais os cuidados de enfermagem mais importantes aqui?",
  "Faz-me 3 perguntas para ver se percebi",
];

export function Chat({ conversationId, courseName, persona, initial, ask }: { conversationId: string; courseName: string; persona: PersonaId; initial: Msg[]; ask?: string }) {
  const PersonaIcon = PERSONA_ICON[persona];
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [making, startMaking] = useTransition();
  const [madeMsg, setMadeMsg] = useState<string | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  // A question typed on the Tutor page arrives as ?q: ask it once, then clean the URL so a reload doesn't repeat it.
  const asked = useRef(false);
  useEffect(() => {
    if (!ask || asked.current) return;
    asked.current = true;
    window.history.replaceState(null, "", `/tutor/${conversationId}`);
    void send(ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, conversationId]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setInput("");
    const tmp = `tmp-${Date.now()}`;
    setMsgs((m) => [
      ...m,
      { id: `u-${tmp}`, role: "user", content: message, segments: null },
      { id: tmp, role: "assistant", content: "", segments: null },
    ]);
    const patch = (fn: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === tmp ? fn(m) : m)));

    try {
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Erro de ligação." }));
        patch((m) => ({ ...m, content: err.error, error: true }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop()!;
        for (const line of lines) {
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.t === "d") patch((m) => ({ ...m, content: m.content + ev.v }));
          if (ev.t === "end") {
            patch((m) => ({ ...m, id: ev.id, segments: ev.segments }));
          }
          if (ev.t === "err") patch((m) => ({ ...m, content: ev.v, error: true }));
        }
      }
    } catch {
      patch((m) => ({ ...m, content: "Perdi a ligação. Tenta outra vez.", error: true }));
    } finally {
      setBusy(false);
      box.current?.focus();
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/tutor" className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Voltar">
          <ArrowLeft size={18} />
        </Link>
        <span className="chip min-w-0 max-w-[calc(100%-3rem)] truncate">{courseName}</span>
        <span className="chip block-lavender shrink-0" title={PERSONAS[persona].tagline}>
          <PersonaIcon size={14} strokeWidth={2.4} aria-hidden="true" /> {PERSONAS[persona].name}
        </span>
        {msgs.filter((m) => m.role === "assistant" && !m.error).length > 0 && (
          <span className="ml-auto flex flex-wrap justify-end gap-2">
            <button
              disabled={making || busy}
              onClick={() =>
                startMaking(async () => {
                  const r = await cardsFromConversation(conversationId);
                  setMadeMsg(r?.ok ?? r?.error ?? null);
                })
              }
              className="btn-ghost px-3 py-1.5 text-sm"
              title="Transforma o que foi explicado num baralho de cartas"
            >
              {making ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />} Fazer cartas
            </button>
            <button
              disabled={making || busy}
              onClick={() =>
                startMaking(async () => {
                  const r = await quizFromConversation(conversationId);
                  if (r?.error) setMadeMsg(r.error);
                })
              }
              className="btn-ghost px-3 py-1.5 text-sm"
              title="Um teste rápido sobre esta conversa"
            >
              <ListChecks size={14} /> Fazer teste
            </button>
          </span>
        )}
        <button
          onClick={() => confirm("Apagar esta conversa?") && deleteConversation(conversationId)}
          className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-bad"
          aria-label="Apagar conversa"
        >
          <Trash2 size={16} />
        </button>
      </div>

      {madeMsg && (
        <p className="mb-4 rounded-2xl bg-ok-soft px-4 py-2.5 text-sm font-bold text-ok">
          {madeMsg}{" "}
          {madeMsg.includes("cartas") && (
            <Link href="/cartas" className="underline">
              Ver cartas →
            </Link>
          )}
        </p>
      )}
      <div className="flex-1 space-y-5">
        {msgs.length === 0 && (
          <div className="py-10 text-center">
            <Mascot size={96} className="mx-auto mb-3" />
            <p className="h2 text-2xl">Em que posso ajudar?</p>
            <p className="mt-1 text-sm text-ink-2">Respondo com base nas sebentas de {courseName}.</p>
          </div>
        )}
        {msgs.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="animate-bounce-in max-w-[85%] rounded-3xl rounded-br-md bg-brand px-4 py-2.5 font-semibold whitespace-pre-wrap text-brand-ink shadow-[0_3px_0_var(--brand-deep)]">{m.content}</div>
            </div>
          ) : (
            <Answer key={m.id} m={m} />
          ),
        )}
        <div ref={end} />
      </div>

      <div className="sticky bottom-20 mt-6 md:bottom-4">
        {msgs.length === 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => setInput(s)} className="chip border-2 border-line bg-surface text-ink-2 hover:border-brand/50">
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="rounded-[26px] border-2 border-edge bg-surface p-2 shadow-card focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/20"
        >
          <div className="flex items-end gap-2">
          <textarea
            ref={box}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            placeholder="Pergunta sobre a matéria…"
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-ink-3"
            style={{ fieldSizing: "content" } as React.CSSProperties}
          />
          <button type="submit" disabled={busy || !input.trim()} className="btn-primary size-11 shrink-0 p-0" aria-label="Enviar">
            {busy ? <Loader2 size={18} className="animate-spin" /> : <ArrowUp size={18} />}
          </button>
          </div>
          <p className="px-2 pt-0.5 text-[11px] font-bold text-ink-3">Não escrevas nomes ou dados de doentes reais.</p>
        </form>
      </div>
    </div>
  );
}

function Answer({ m }: { m: Msg }) {
  if (!m.content && !m.segments)
    return (
      <div className="flex items-center gap-2 text-sm font-bold text-ink-3">
        <Mascot mood="wow" size={34} className="animate-wiggle" />
        A folhear as tuas sebentas
        {[0, 1, 2].map((i) => (
          <span key={i} className="typing-dot size-1.5 rounded-full bg-ink-3" style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
      </div>
    );
  if (m.error) return <p className="rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">{m.content}</p>;
  const { text, sources } = m.segments ? render(m.segments) : { text: m.content, sources: [] };
  // Text is arriving but the final message (with its sources) has not: Bolus is still writing.
  const writing = !m.segments && m.id.startsWith("tmp-");
  return (
    <div className="animate-bounce-in flex max-w-[95%] gap-2.5">
      <Mascot size={34} className={`mt-1 hidden md:block ${writing ? "animate-wiggle" : ""}`} />
      <div className="min-w-0 flex-1 rounded-3xl rounded-tl-md border-2 border-edge bg-surface px-4 py-3 shadow-card">
      <Md>{text}</Md>
      {writing && <span aria-hidden="true" className="caret-blink -mt-1 inline-block h-4 w-2 rounded-sm bg-brand align-middle" />}
      {sources.length > 0 && (
        <details className="mt-3 group">
          <summary className="flex cursor-pointer list-none flex-wrap gap-1.5">
            {sources.map((s, i) => (
              <SourceChip key={s.chunkId} source={s} n={i + 1} />
            ))}
          </summary>
          <ol className="mt-2 grid gap-2">
            {sources.map((s, i) => (
              <li key={s.chunkId} className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm">
                <div className="mb-1 text-xs font-semibold text-ink-2">
                  {i + 1}. {s.title} · p. {s.page}
                </div>
                <p className="text-ink-2 italic">&ldquo;{s.quote.trim()}&rdquo;</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {m.segments && sources.length === 0 && !m.content.startsWith("Isto não está nas sebentas") && <p className="mt-2 text-xs font-semibold text-ink-3">Sem citação direta das sebentas nesta resposta.</p>}
      {m.segments && (
        <div className="mt-2 flex justify-end">
          <ReportButton kind="tutor" context={{ messageId: m.id, answer: m.content.slice(0, 3000) }} />
        </div>
      )}
      </div>
    </div>
  );
}
