"use client";

import clsx from "clsx";
import { lazy, Suspense } from "react";

// Markdown that only appears after the student acts (a card's back, a model answer): the ~45 KB markdown
// code is fetched when it is first shown instead of with the page. Until then the plain text shows.
const Md = lazy(() => import("./Md").then((m) => ({ default: m.Md })));

export function MdLazy({ children, className }: { children: string; className?: string }) {
  return (
    <Suspense
      fallback={<div className={clsx("prose-turnu text-base leading-relaxed whitespace-pre-wrap", className)}>{children}</div>}
    >
      <Md className={className}>{children}</Md>
    </Suspense>
  );
}
