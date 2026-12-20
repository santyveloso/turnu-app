"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Test-phase click log, mounted only with TURNU_TEST_PHASE=1 and the student's consent.
 * Records which control was used, never what was typed: links are kept as their path (ids → :id) and
 * aria-label; buttons as their aria-label or a short label; fields as tag/type/name, never the value.
 * Anything inside [data-private] is described without its text. Sent in batches to /api/eventos.
 */
type Ev = { name: string; path: string; at: number; el?: string; href?: string; count?: number; ms?: number; controls?: string };

const CLICKABLE =
  'a[href],button,summary,label,select,input,textarea,[contenteditable="true"],[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="radio"],[role="checkbox"],[role="option"],[role="switch"]';
const TEXT_FIELD = 'textarea,[contenteditable="true"],input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="number"],input[type="password"],input[type="url"],input[type="tel"]';
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b\d{4,}\b/gi;

export const pattern = (path: string) => path.replace(ID, ":id");

const squash = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const short = (s: string, n = 40) => (s.length <= n ? s : "");

/** A field's label text, without the text of the field inside it (a select's options). */
function labelOf(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
  const l = el.labels?.[0];
  if (!l) return "";
  const copy = l.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("select,input,textarea").forEach((n) => n.remove());
  return short(squash(copy.textContent));
}

const textOf = (el: Element) => squash(el instanceof HTMLElement ? el.innerText : el.textContent);

function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute("role");
  const head = role ? `${tag}[${role}]` : tag;
  const aria = short(squash(el.getAttribute("aria-label")), 60);
  if (aria) return `${head}:${aria}`;
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    const kind = el instanceof HTMLInputElement ? `${tag}[${el.type}]` : tag;
    const name = el.name || el.id;
    // A radio/checkbox is named by its label (UI text), never by a value the student typed.
    const label = el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox") ? squash(el.closest("label")?.textContent) : "";
    return `${kind}:${short(label) || labelOf(el) || short("placeholder" in el ? el.placeholder : "") || name || "?"}`;
  }
  if (el.closest("[data-private]")) return `${head}:(privado)`;
  if (tag === "a") return head; // the path goes in href; link text can be a sebenta or conversation title
  if (tag === "label" && el.querySelector("select,input,textarea")) return describe(el.querySelector("select,input,textarea")!);
  return `${head}:${short(textOf(el)) || "(texto longo)"}`;
}

function hrefOf(el: Element) {
  if (!(el instanceof HTMLAnchorElement)) return undefined;
  try {
    const u = new URL(el.href, location.href);
    return u.origin === location.origin ? pattern(decodeURIComponent(u.pathname)) : "(externo)";
  } catch {
    return undefined;
  }
}

/** What a dead click landed on, without its text: tag plus the nearest role or aria-label. */
function deadTarget(t: Element) {
  let n: Element | null = t;
  for (let i = 0; n && i < 4; i++, n = n.parentElement) {
    const aria = short(squash(n.getAttribute("aria-label")), 60);
    const role = n.getAttribute("role");
    if (aria || role) return `${t.tagName.toLowerCase()} em ${n.tagName.toLowerCase()}${role ? `[${role}]` : ""}${aria ? `:${aria}` : ""}`;
  }
  return t.tagName.toLowerCase();
}

export function ClickTracker() {
  const pathname = usePathname();
  const queue = useRef<Ev[]>([]);
  const path = useRef(pathname);
  const lastView = useRef<string | null>(null);
  const track = useRef<(e: Omit<Ev, "path" | "at">) => void>(() => {});

  useEffect(() => {
    const flush = () => {
      if (!queue.current.length) return;
      const body = JSON.stringify(queue.current.splice(0, 100));
      const blob = new Blob([body], { type: "application/json" });
      if (!navigator.sendBeacon?.("/api/eventos", blob)) void fetch("/api/eventos", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {});
    };
    const push = (e: Omit<Ev, "path" | "at">) => {
      queue.current.push({ ...e, path: pattern(path.current), at: Date.now() });
      if (queue.current.length >= 40) flush();
    };

    let last = { x: -99, y: -99, t: 0, n: 0, el: "" };
    const onClick = (ev: MouseEvent) => {
      const t = ev.target instanceof Element ? ev.target : null;
      if (!t) return;
      const hit = t.closest(CLICKABLE);
      const el = hit ? describe(hit) : deadTarget(t);
      const near = Math.abs(ev.clientX - last.x) < 30 && Math.abs(ev.clientY - last.y) < 30 && ev.timeStamp - last.t < 800;
      last = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, n: near ? last.n + 1 : 1, el };
      if (last.n === 3) push({ name: "click.rage", el, count: 3 });
      if (last.n > 1) return; // repeated clicks count once, plus the rage event
      push(hit ? { name: "click", el, href: hrefOf(hit) } : { name: "click.dead", el });
    };

    const focused = new WeakMap<Element, number>();
    const onFocusIn = (ev: FocusEvent) => {
      const f = ev.target instanceof Element ? ev.target.closest(TEXT_FIELD) : null;
      if (!f) return;
      focused.set(f, Date.now());
      push({ name: "field.focus", el: describe(f) });
    };
    const onFocusOut = (ev: FocusEvent) => {
      const f = ev.target instanceof Element ? ev.target.closest(TEXT_FIELD) : null;
      const since = f && focused.get(f);
      if (!f || !since) return;
      focused.delete(f);
      push({ name: "field.blur", el: describe(f), ms: Date.now() - since });
    };
    const onHide = () => document.visibilityState === "hidden" && flush();

    document.addEventListener("click", onClick, { capture: true });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    const timer = window.setInterval(flush, 20_000);
    track.current = push;
    return () => {
      flush();
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      window.clearInterval(timer);
    };
  }, []);

  // Page views, and once per page and tab the list of controls on screen (for "never clicked").
  useEffect(() => {
    path.current = pathname;
    const push = track.current;
    // Once per navigation (React runs effects twice in development).
    if (lastView.current !== pathname) push({ name: "page.view" });
    lastView.current = pathname;
    const key = `turnu-controls:${pattern(pathname)}`;
    if (sessionStorage.getItem(key)) return;
    // Wait for the page to finish streaming: 2.5 s without DOM changes and something clickable in <main>, at most 30 s.
    let timer = 0;
    const started = Date.now();
    const scan = () => {
      const late = Date.now() - started > 30_000;
      if (!late && !document.querySelector(`main :is(${CLICKABLE})`)) return settle();
      observer.disconnect();
      const seen = new Set<string>();
      for (const el of document.querySelectorAll(CLICKABLE)) {
        if (el.closest("[data-feedback-ui],[data-click-ui]") || el.getClientRects().length === 0) continue;
        if (el.matches(TEXT_FIELD) || (el.tagName === "LABEL" && el.querySelector("select,input,textarea"))) continue;
        seen.add(describe(el) + (el instanceof HTMLAnchorElement ? ` ${hrefOf(el) ?? ""}` : ""));
        if (seen.size >= 80) break;
      }
      sessionStorage.setItem(key, "1");
      push({ name: "page.controls", controls: [...seen].join("|").slice(0, 4000) });
    };
    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(scan, Date.now() - started > 30_000 ? 0 : 2500);
    };
    const observer = new MutationObserver(settle);
    observer.observe(document.body, { childList: true, subtree: true });
    settle();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [pathname]);

  return null;
}
