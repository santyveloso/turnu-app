"use client";

import clsx from "clsx";
import { Download, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { deleteFlashcard, generateFlashcards, reviewFlashcard } from "@/app/actions";
import { addCard, createDeck, deleteDeck, renameDeck, updateCard } from "@/app/actions-outputs";
import { confetti } from "@/components/Celebrate";
import { Mascot } from "@/components/Mascot";
import { Submit } from "@/components/Submit";
import { MdLazy as Md } from "@/components/MdLazy";
import { FormMessage, StudioCard } from "@/components/ui";
import type { Grade } from "@/lib/srs";

type Card = { id: string; front: string; back: string; title: string | null; page: number | null };

const GRADES: { g: Grade; label: string; tone: string }[] = [
  { g: 1, label: "De novo", tone: "block-clay" },
  { g: 3, label: "Difícil", tone: "block-ochre" },
  { g: 4, label: "Bom", tone: "block-sky" },
  { g: 5, label: "Fácil", tone: "block-sage" },
];

export function Review({ cards }: { cards: Card[] }) {
  const router = useRouter();
  const [queue, setQueue] = useState(cards);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const card = queue[0];

  async function grade(g: Grade) {
    if (!card) return;
    setShown(false);
    setDone((d) => d + 1);
    const last = queue.length === 1 && g !== 1;
    // "De novo" goes to the back of this session's queue.
    setQueue((q) => (g === 1 ? [...q.slice(1), q[0]] : q.slice(1)));
    await reviewFlashcard(card.id, g);
    if (last) confetti();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select")) return;
      if (e.code === "Space") {
        e.preventDefault();
        setShown(true);
      }
      if (shown && ["1", "2", "3", "4"].includes(e.key)) grade(GRADES[Number(e.key) - 1].g);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!card)
    return (
      <div className="card animate-bounce-in flex flex-col items-center gap-2 py-12 text-center">
        <Mascot mood={done ? "wow" : "sleepy"} size={96} />
        <p className="h2 mt-2">{done ? `${done} cartas revistas!` : "Nada para rever agora"}</p>
        <p className="font-semibold text-ink-2">{done ? "Voltam quando estiveres quase a esquecer." : "Gera cartas novas aqui em baixo ou volta mais logo."}</p>
        {done > 0 && (
          <button onClick={() => router.refresh()} className="btn-ghost mt-3">
            Ver se há mais
          </button>
        )}
      </div>
    );

  const total = done + queue.length;
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-[var(--pink-deep)] transition-all duration-500" style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <span className="text-sm font-black text-ink-3 tabular-nums">
          {done}/{total}
        </span>
      </div>

      <button onClick={() => setShown((s) => !s)} className="group [perspective:1200px]" aria-label={shown ? "Ver pergunta" : "Ver resposta"}>
        <div
          className={clsx(
            "relative grid min-h-72 transition-transform duration-500 [transform-style:preserve-3d]",
            shown && "[transform:rotateY(180deg)]",
          )}
        >
          <div className="panel block-rose col-start-1 row-start-1 flex flex-col items-center justify-center gap-4 rounded-[28px] p-8 text-center [backface-visibility:hidden]">
            <p className="font-display text-2xl leading-snug font-black" style={{ letterSpacing: "-0.03em" }}>
              {card.front}
            </p>
            <span className="text-sm font-bold opacity-60">toca para virar</span>
          </div>
          <div className="card col-start-1 row-start-1 flex flex-col justify-center gap-3 p-7 text-left [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <p className="text-sm font-extrabold text-ink-3">{card.front}</p>
            <Md>{card.back}</Md>
            {card.title && (
              <p className="flex items-center gap-1 text-xs font-bold text-ink-3">
                <FileText size={12} /> {card.title} · p. {card.page}
              </p>
            )}
          </div>
        </div>
      </button>

      <div className={clsx("grid grid-cols-4 gap-2 transition-all duration-300", shown ? "opacity-100" : "pointer-events-none translate-y-2 opacity-0")}>
        {GRADES.map((x) => (
          <button key={x.g} onClick={() => grade(x.g)} className={clsx("btn flex-col gap-0 px-1 py-2.5 text-[13px]", x.tone)}>
            <kbd className="text-[11px] font-black opacity-60">{GRADES.indexOf(x) + 1}</kbd>
            {x.label}
          </button>
        ))}
      </div>
      <p className="hidden text-center text-xs font-bold text-ink-3 md:block">Espaço para virar · 1–4 para responder</p>
    </div>
  );
}

type Deck = { id: string; name: string; n: number };

export function Generate({
  courseId,
  decks,
  docs,
  topics,
  defaultDeck,
}: {
  courseId: string;
  decks: Deck[];
  docs: { id: string; title: string }[];
  topics: { id: string; title: string }[];
  defaultDeck: string;
}) {
  const [state, action] = useActionState(generateFlashcards, undefined);
  const [deck, setDeck] = useState(defaultDeck);
  return (
    <StudioCard question="Que matéria passamos a cartas?" tone="block-rose">
    <form action={action} className="grid min-w-0 gap-3">
      <input type="hidden" name="courseId" value={courseId} />
      <div className="grid gap-3 md:grid-cols-2">
        <select name="scope" defaultValue="" className="input">
          <option value="">Da UC toda</option>
          {docs.length > 0 && (
            <optgroup label="De uma sebenta">
              {docs.map((d) => (
                <option key={d.id} value={`doc:${d.id}`}>
                  {d.title}
                </option>
              ))}
            </optgroup>
          )}
          {topics.length > 0 && (
            <optgroup label="De um tópico">
              {topics.map((t) => (
                <option key={t.id} value={`topic:${t.id}`}>
                  {t.title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <input name="topic" className="input" placeholder="Foco (opcional): anticoagulantes, Glasgow…" />
      </div>
      <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
        <div className="flex gap-2">
          <select name="deckId" value={deck} onChange={(e) => setDeck(e.target.value)} className="input">
            <option value="">Sem baralho</option>
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                Baralho: {d.name}
              </option>
            ))}
            <option value="__new">+ Novo baralho…</option>
          </select>
          {deck === "__new" && <input name="deckName" className="input" placeholder="Nome do baralho" required />}
        </div>
        <select name="count" defaultValue="10" className="input">
          <option value="6">6 cartas</option>
          <option value="10">10 cartas</option>
          <option value="16">16 cartas</option>
        </select>
        <Submit pending="A escrever…" className="btn-primary min-h-12 px-6">Criar cartas</Submit>
      </div>
      <FormMessage state={state} />
    </form>
    </StudioCard>
  );
}

/** Deck actions next to the deck chips: new deck, rename/delete the open one, export for Anki. */
export function DeckTools({ courseId, deck, exportHref }: { courseId: string; deck: Deck | null; exportHref: string }) {
  const router = useRouter();
  const [state, action] = useActionState(createDeck, undefined);
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  return (
    <span className="ml-auto flex flex-wrap items-center gap-2">
      {open ? (
        <form action={action} className="flex gap-2">
          <input type="hidden" name="courseId" value={courseId} />
          <input name="name" className="input py-1.5 text-sm" placeholder="Nome do baralho" autoFocus />
          <Submit className="btn-primary px-3 py-1.5 text-sm">Criar</Submit>
        </form>
      ) : (
        <button onClick={() => setOpen(true)} className="btn-ghost px-3 py-1.5 text-sm">
          <Plus size={14} /> Baralho
        </button>
      )}
      {state?.error && <span className="text-xs font-bold text-bad">{state.error}</span>}
      {deck && (
        <>
          <button
            onClick={() => {
              const n = prompt("Novo nome do baralho:", deck.name);
              if (n) start(() => renameDeck(deck.id, n));
            }}
            className="btn-ghost px-3 py-1.5 text-sm"
          >
            <Pencil size={14} /> Renomear
          </button>
          <button
            onClick={() => {
              if (!confirm(`Apagar o baralho "${deck.name}"?`)) return;
              const withCards = confirm("Apagar também as cartas? (Cancelar = as cartas ficam sem baralho)");
              start(async () => {
                await deleteDeck(deck.id, withCards);
                router.push("/cartas");
              });
            }}
            className="btn-ghost px-3 py-1.5 text-sm hover:text-bad"
          >
            <Trash2 size={14} />
          </button>
        </>
      )}
      <a href={exportHref} className="btn-ghost px-3 py-1.5 text-sm" title="Ficheiro para importar no Anki (Ficheiro → Importar)">
        <Download size={14} /> Anki
      </a>
    </span>
  );
}

type LibCard = { id: string; front: string; back: string; deckId: string | null; due: boolean };

/** Every card, editable: fix a wrong card, move it to another deck, or delete it. Plus "add a card by hand". */
export function CardLibrary({ cards, decks, courseId }: { cards: LibCard[]; decks: Deck[]; courseId: string }) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [addState, addAction] = useActionState(addCard, undefined);
  const shown = q ? cards.filter((c) => `${c.front} ${c.back}`.toLowerCase().includes(q.toLowerCase())) : cards;
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="h2">Todas as cartas</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar…" className="input ml-auto max-w-64 py-2 text-sm" />
      </div>
      <details className="card p-0">
        <summary className="cursor-pointer list-none px-5 py-3 font-extrabold text-brand">+ Escrever uma carta</summary>
        <form action={addAction} className="grid gap-3 border-t border-line p-5">
          <input type="hidden" name="courseId" value={courseId} />
          <input name="front" className="input" placeholder="Frente: pergunta" required />
          <textarea name="back" rows={3} className="input" placeholder="Verso: resposta" required />
          <div className="flex gap-3">
            <select name="deckId" className="input" defaultValue="">
              <option value="">Sem baralho</option>
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <Submit>Adicionar</Submit>
          </div>
          <FormMessage state={addState} />
        </form>
      </details>
      {shown.length === 0 && <p className="text-sm font-semibold text-ink-3">Sem cartas aqui.</p>}
      <div className="grid gap-2">
        {shown.map((c) =>
          editing === c.id ? (
            <CardEditor key={c.id} card={c} decks={decks} onDone={() => setEditing(null)} />
          ) : (
            <div key={c.id} className="card group flex items-start gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="font-extrabold">{c.front}</div>
                <div className="text-sm font-semibold text-ink-2">{c.back}</div>
                <div className="mt-1 text-xs font-bold text-ink-3">
                  {decks.find((d) => d.id === c.deckId)?.name ?? "Sem baralho"} · {c.due ? "para rever" : "em dia"}
                </div>
              </div>
              <button onClick={() => setEditing(c.id)} className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Editar">
                <Pencil size={15} />
              </button>
              <button onClick={() => confirm("Apagar esta carta?") && deleteFlashcard(c.id)} className="rounded-lg p-1.5 text-ink-3 hover:bg-surface-2 hover:text-bad" aria-label="Apagar">
                <Trash2 size={15} />
              </button>
            </div>
          ),
        )}
      </div>
    </section>
  );
}

function CardEditor({ card, decks, onDone }: { card: LibCard; decks: Deck[]; onDone: () => void }) {
  const [front, setFront] = useState(card.front);
  const [back, setBack] = useState(card.back);
  const [deckId, setDeckId] = useState(card.deckId ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card grid gap-2 border-brand p-4">
      <input value={front} onChange={(e) => setFront(e.target.value)} className="input font-bold" />
      <textarea value={back} onChange={(e) => setBack(e.target.value)} rows={3} className="input" />
      <div className="flex flex-wrap gap-2">
        <select value={deckId} onChange={(e) => setDeckId(e.target.value)} className="input max-w-60 py-2 text-sm">
          <option value="">Sem baralho</option>
          {decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await updateCard(card.id, front, back, deckId || null);
              if (r?.error) setErr(r.error);
              else onDone();
            })
          }
          className="btn-primary px-5 py-2 text-sm"
        >
          Guardar
        </button>
        <button onClick={onDone} className="btn-ghost px-4 py-2 text-sm">
          Cancelar
        </button>
      </div>
      {err && <p className="text-sm font-bold text-bad">{err}</p>}
    </div>
  );
}
