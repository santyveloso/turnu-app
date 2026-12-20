"use client";

import { useTransition } from "react";
import { resolveReport } from "@/app/actions-outputs";

export function ResolveButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button disabled={pending} onClick={() => start(() => resolveReport(id))} className="ml-auto text-xs font-bold text-brand hover:underline">
      {pending ? "…" : "Marcar resolvido"}
    </button>
  );
}
