"use client";

import { useMemo, useState, useTransition } from "react";
import { setExamScope } from "@/app/actions";

type Topic = { id: string; title: string; group: string };

/** Which chapters/topics come up in this exam. Nothing chosen = the whole UC. */
export function ScopePicker({ examId, topics, selected }: { examId: string; topics: Topic[]; selected: string[] }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(() => new Set(selected));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const groups = useMemo(() => {
    const m = new Map<string, Topic[]>();
    for (const t of topics) (m.get(t.group) ?? m.set(t.group, []).get(t.group)!).push(t);
    return [...m.entries()];
  }, [topics]);

  const toggle = (ids: string[], on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      for (const id of ids) if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-primary py-2.5 text-sm">
        {selected.length ? `Matéria que sai: ${selected.length} tópicos` : "Escolher a matéria que sai"}
      </button>
    );
  return (
    <div className="grid gap-2 rounded-2xl border-2 border-line p-3">
      <div className="text-sm font-black">Que matéria sai nesta frequência?</div>
      <div className="grid max-h-80 gap-2 overflow-y-auto pr-1">
        {groups.map(([g, ts]) => {
          const all = ts.every((t) => sel.has(t.id));
          return (
            <div key={g} className="grid gap-1">
              <label className="flex items-center gap-2 text-sm font-black">
                <input type="checkbox" checked={all} onChange={(e) => toggle(ts.map((t) => t.id), e.target.checked)} className="size-4 accent-[var(--brand)]" />
                {g}
              </label>
              {ts.map((t) => (
                <label key={t.id} className="flex items-center gap-2 pl-6 text-sm font-semibold text-ink-2">
                  <input type="checkbox" checked={sel.has(t.id)} onChange={(e) => toggle([t.id], e.target.checked)} className="size-4 accent-[var(--brand)]" />
                  {t.title}
                </label>
              ))}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setExamScope(examId, [...sel]);
              setMsg(r?.ok ?? r?.error ?? null);
              setOpen(false);
            })
          }
          className="btn-primary flex-1 py-2 text-sm"
        >
          {pending ? "A guardar…" : sel.size ? `Guardar ${sel.size} tópicos` : "Guardar (UC toda)"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost py-2 text-sm">
          Cancelar
        </button>
      </div>
      {msg && <p className="text-xs font-bold text-ok">{msg}</p>}
    </div>
  );
}
