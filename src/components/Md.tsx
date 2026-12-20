import clsx from "clsx";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

// Kept out of ui.tsx on purpose: react-markdown + remark-gfm are ~45 KB gzipped, and ui.tsx is imported by
// client components on every page (login included). Only screens that render AI text should pay for it.
// Images are not rendered: AI or sebenta text could otherwise make the browser load external URLs.
export function Md({ children, className }: { children: string; className?: string }) {
  return (
    <div className={clsx("prose-turnu text-base leading-relaxed", className)}>
      <Markdown remarkPlugins={[remarkGfm]} components={{ img: () => null }}>
        {children}
      </Markdown>
    </div>
  );
}
