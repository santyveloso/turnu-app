"use client";

import clsx from "clsx";
import { Camera, Loader2, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const TYPES = ["Bug", "Sugestão", "Outro"] as const;
type Type = (typeof TYPES)[number];

/**
 * Floating "?" for test-phase feedback (rendered only when TURNU_TEST_PHASE=1). The optional screenshot is
 * taken in the browser of what is on screen, without this panel, and shown to the student before sending.
 * `placement` keeps it clear of the mobile nav (app) or the answer footer (session).
 */
export function FeedbackButton({ placement = "app" }: { placement?: "app" | "session" }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<Type>("Bug");
  const [text, setText] = useState("");
  const [shot, setShot] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<"shot" | "send" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function reset() {
    setText("");
    setShot(null);
    setPreview(null);
    setType("Bug");
  }

  async function capture() {
    setBusy("shot");
    setMsg(null);
    try {
      const { toJpeg } = await import("html-to-image");
      // Only what is on screen right now, at 1x, without the feedback UI itself.
      const w = window.innerWidth;
      const h = window.innerHeight;
      const url = await toJpeg(document.body, {
        quality: 0.75,
        pixelRatio: 1,
        width: w,
        height: h,
        backgroundColor: getComputedStyle(document.body).backgroundColor || "#fff",
        style: { transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)` },
        filter: (node) => !(node instanceof HTMLElement && node.dataset.feedbackUi !== undefined),
      });
      const blob = await (await fetch(url)).blob();
      setShot(blob);
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      console.error(e);
      setMsg({ ok: false, text: "Não consegui tirar a captura. Envia só o texto." });
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    setBusy("send");
    setMsg(null);
    const form = new FormData();
    form.set("type", type);
    form.set("text", text);
    form.set("route", pathname);
    form.set("viewport", `${window.innerWidth}x${window.innerHeight}`);
    if (shot) form.set("screenshot", new File([shot], "captura.jpg", { type: "image/jpeg" }));
    try {
      const r = await fetch("/api/feedback", { method: "POST", body: form });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? "Não consegui enviar. Tenta outra vez.");
      reset();
      setMsg({ ok: true, text: "Obrigado! Recebido." });
      setTimeout(() => {
        setMsg(null);
        setOpen(false);
      }, 1800);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const pos = placement === "session" ? "bottom-28 right-4 md:bottom-28 md:right-6" : "bottom-24 right-4 md:bottom-6 md:right-6";

  return (
    <div data-feedback-ui="" className={clsx("fixed z-40", pos)}>
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="feedback-title"
          className="animate-bounce-in panel absolute right-0 bottom-14 grid w-[min(22rem,calc(100vw-2rem))] gap-3 rounded-3xl p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="feedback-title" className="font-display text-lg font-extrabold tracking-tight">
                Ajuda-nos a melhorar
              </h2>
              <p className="text-xs font-semibold text-ink-2">Vai para quem está a construir o Turnu.</p>
            </div>
            <button type="button" onClick={close} className="grid size-8 place-items-center rounded-full hover:bg-surface-2" aria-label="Fechar">
              <X size={17} />
            </button>
          </div>

          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Tipo</legend>
            {TYPES.map((t) => (
              <label key={t} className="cursor-pointer">
                <input type="radio" name="feedback-type" className="peer sr-only" checked={type === t} onChange={() => setType(t)} />
                <span className="chip inline-block border-2 border-line bg-surface px-3 py-1 text-sm font-bold text-ink-2 peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-ink peer-focus-visible:ring-4 peer-focus-visible:ring-brand/30">
                  {t}
                </span>
              </label>
            ))}
          </fieldset>

          <label className="grid gap-1 text-sm font-bold">
            <span className="sr-only">O que se passou?</span>
            <textarea
              ref={box}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder={type === "Bug" ? "O que fizeste e o que aconteceu?" : type === "Sugestão" ? "O que mudavas ou acrescentavas?" : "Diz-nos."}
              className="input resize-none py-2 text-sm"
            />
          </label>

          {preview ? (
            <div className="grid gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={preview} alt="Captura do ecrã que vai ser enviada" className="max-h-40 w-full rounded-xl border-2 border-line object-cover object-top" />
              <button type="button" onClick={() => { setShot(null); setPreview(null); }} className="w-fit text-xs font-bold text-ink-2 hover:text-ink hover:underline">
                Tirar a captura
              </button>
            </div>
          ) : (
            <button type="button" onClick={capture} disabled={busy !== null} className="btn w-fit text-sm">
              {busy === "shot" ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />} Juntar captura do ecrã
            </button>
          )}

          {msg && (
            <p role="status" className={clsx("text-sm font-bold", msg.ok ? "text-ok" : "text-bad")}>
              {msg.text}
            </p>
          )}

          <button type="button" onClick={send} disabled={busy !== null || text.trim().length < 3} className="btn-primary text-sm">
            {busy === "send" ? <Loader2 size={15} className="animate-spin" /> : null}
            {busy === "send" ? "A enviar…" : "Enviar"}
          </button>
        </div>
      )}

      <button
        ref={trigger}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-label="Enviar feedback sobre o Turnu"
        title="Enviar feedback"
        className="grid size-12 place-items-center rounded-full border-2 border-edge bg-surface font-display text-xl font-black text-ink shadow-[0_3px_0_var(--edge)] hover:bg-surface-2 active:translate-y-0.5 active:shadow-[0_1px_0_var(--edge)]"
      >
        ?
      </button>
    </div>
  );
}
