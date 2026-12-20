// Shown instantly inside the app shell while a page renders on the server, so switching tabs never looks frozen.
// Plain blocks in the page's shape; no spinner, and still under prefers-reduced-motion.
export default function Loading() {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="A carregar">
      <div className="h-9 w-56 rounded-xl bg-surface-3 motion-safe:animate-pulse" />
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="h-56 rounded-[22px] border-2 border-line bg-surface motion-safe:animate-pulse" />
        <div className="h-56 rounded-[22px] border-2 border-line bg-surface motion-safe:animate-pulse" />
      </div>
      <div className="h-32 rounded-[22px] border-2 border-line bg-surface motion-safe:animate-pulse" />
    </div>
  );
}
