"use client";

import { BookOpen, ChevronDown } from "lucide-react";
import { useTransition } from "react";
import { setCourse } from "@/app/actions";

type Course = { id: string; name: string; year: number; docs: number };

export function CourseSwitcher({ courses, activeId }: { courses: Course[]; activeId: string | null }) {
  const [pending, start] = useTransition();
  if (courses.length === 0) return null;
  return (
    <label className="relative block">
      <span className="sr-only">Cadeira</span>
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base">
        <BookOpen size={15} strokeWidth={1.8} className="text-ink-2" />
      </span>
      <select
        value={activeId ?? ""}
        disabled={pending}
        onChange={(e) => start(() => setCourse(e.target.value))}
        title={courses.find((c) => c.id === activeId)?.name}
        className="w-full cursor-pointer appearance-none truncate rounded-2xl border-2 border-edge bg-surface py-2.5 pr-8 pl-9 text-sm font-extrabold shadow-[0_3px_0_var(--edge)] text-ink focus-visible:border-brand disabled:opacity-60"
      >
        {courses.map((c) => (
          <option key={c.id} value={c.id}>
            {c.year}.º · {c.name}
          </option>
        ))}
      </select>
      <ChevronDown size={16} strokeWidth={1.8} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-3" />
    </label>
  );
}
