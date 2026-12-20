"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { FormMessage, StudioCard, SuggestionChips } from "@/components/ui";

/** A one-field generator (Casos, Ensino clínico) presented as a question from Bolus. */
export function GenerateForm(props: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  courseId: string;
  question: string;
  placeholder: string;
  cta: string;
  pending: string;
  examples?: string[];
  examplesLabel?: string;
  tone?: string;
  field?: string;
  required?: boolean;
}) {
  const [state, action] = useActionState(props.action, undefined);
  const [value, setValue] = useState("");
  return (
    <StudioCard question={props.question} tone={props.tone}>
      <form action={action} className="grid min-w-0 gap-4">
        <input type="hidden" name="courseId" value={props.courseId} />
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <label className="sr-only" htmlFor={`gen-${props.field ?? "topic"}`}>
            {props.question}
          </label>
          <input
            id={`gen-${props.field ?? "topic"}`}
            name={props.field ?? "topic"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="input min-w-0"
            placeholder={props.placeholder}
            required={props.required}
          />
          <Submit pending={props.pending} className="btn-primary min-h-12 px-6">
            {props.cta}
          </Submit>
        </div>
        <SuggestionChips label={props.examplesLabel ?? "Por exemplo"} items={props.examples ?? []} onPick={setValue} />
        <FormMessage state={state} />
      </form>
    </StudioCard>
  );
}
