"use client";

import { useEffect, useRef, useState } from "react";

/** Marks a decorative scene as in view, so ambient motion only runs while someone can see it. */
export function InView({ children, ...props }: React.HTMLAttributes<HTMLDivElement> & { "data-variant"?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} data-inview={inView || undefined} {...props}>
      {children}
    </div>
  );
}
