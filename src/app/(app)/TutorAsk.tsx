"use client";

import { ArrowUp, Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";
import { Bolus, MASCOT_NAME } from "@/components/Mascot";
import { PersonaPicker } from "@/components/PersonaPicker";

function Send() {
  const { pending } = useFormStatus();
  return (
    <button
      className="btn-primary size-11 shrink-0 rounded-full p-0"
      aria-label={`Perguntar ao ${MASCOT_NAME}`}
      disabled={pending}
    >
      {pending ? (
        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
      ) : (
        <ArrowUp size={20} strokeWidth={2.6} aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * Top of Hoje, chat-style: one centred question box. Sending opens the conversation on the
 * Tutor page with the question already asked. Enter sends, Shift+Enter breaks the line.
 */
export function TutorAsk({
  action,
  course,
  persona,
}: {
  action: (form: FormData) => void | Promise<void>;
  course: string;
  persona: string;
}) {
  return (
    <section
      className="mx-auto grid w-full max-w-2xl justify-items-center gap-4 py-2 sm:py-4"
      aria-labelledby="tutor-ask"
    >
      <div className="flex items-center gap-3">
        <Bolus pose="welcome" size={52} className="-my-2 shrink-0" />
        <h2
          id="tutor-ask"
          className="font-display text-[clamp(1.5rem,3vw,2rem)] leading-tight font-extrabold tracking-tight"
        >
          O que queres perceber hoje?
        </h2>
      </div>
      <form action={action} className="grid w-full gap-3">
        <PersonaPicker initial={persona} />
        <div className="grid w-full grid-cols-[minmax(0,1fr)] gap-1 rounded-[28px] border-2 border-edge bg-surface p-2.5 pl-4 shadow-[0_4px_0_var(--edge)] focus-within:ring-4 focus-within:ring-brand/20">
          <label htmlFor="hoje-q" className="sr-only">
            A tua dúvida sobre {course}
          </label>
          <textarea
            id="hoje-q"
            name="q"
            rows={2}
            required
            maxLength={2000}
            placeholder={`Pergunta ao ${MASCOT_NAME} sobre ${course}…`}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                if (e.currentTarget.value.trim())
                  e.currentTarget.form?.requestSubmit();
              }
            }}
            className="min-h-14 resize-none bg-transparent pt-1.5 text-base leading-relaxed font-semibold outline-none placeholder:text-ink-3"
          />
          <div className="flex justify-end">
            <Send />
          </div>
        </div>
      </form>
    </section>
  );
}
