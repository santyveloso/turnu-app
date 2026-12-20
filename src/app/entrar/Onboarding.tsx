"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useActionState, useState } from "react";
import { enter, enterDemo } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { TermsCheckbox } from "@/components/TermsCheckbox";
import { FormMessage } from "@/components/ui";
import styles from "./auth-artwork.module.css";

type Course = { id: string; name: string; year: number };

export function Onboarding({ courses, email: knownEmail = "", showDemo }: { courses: Course[]; email?: string; showDemo: boolean }) {
  const [state, action] = useActionState(enter, undefined);
  const [demoState, demoAction] = useActionState(enterDemo, undefined);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(knownEmail);
  const [year, setYear] = useState("");
  const [courseId, setCourseId] = useState("");
  const visibleCourses = courses.filter((course) => String(course.year) === year);

  return (
    <>
      <form action={action} className={styles.formStack}>
        <h1 className={styles.formTitle}>Cria a tua conta</h1>
        <p className={styles.formLead}>Sem palavra-passe. Da próxima vez, entras com um link no email.</p>
        <div className="grid gap-1.5">
          <label htmlFor="name" className="text-sm font-semibold">Nome</label>
          <input id="name" name="name" autoComplete="name" minLength={2} maxLength={40} required className={`input ${styles.field}`} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="email" className="text-sm font-semibold">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" spellCheck={false} maxLength={120} required className={`input ${styles.field}`} value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm font-semibold">Ano de Enfermagem</legend>
          <div className={styles.yearGroup}>
            {[1, 2, 3, 4].map((value) => (
              <label key={value} className="min-w-0 cursor-pointer">
                <input
                  className="peer sr-only"
                  type="radio"
                  name="year"
                  value={value}
                  required
                  checked={String(value) === year}
                  onChange={(event) => {
                    setYear(event.target.value);
                    setCourseId("");
                  }}
                  aria-label={`${value}.º ano`}
                />
                <span className={styles.yearOption}>
                  {value}.º
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {visibleCourses.length > 0 && (
          <div className="grid gap-1.5">
            <label htmlFor="courseId" className="text-sm font-semibold">Cadeira <span className="font-normal text-ink-2">(opcional)</span></label>
            <div className="relative">
              <select id="courseId" name="courseId" className={`input ${styles.field} appearance-none pr-10`} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
                <option value="">Escolher mais tarde</option>
                {visibleCourses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </select>
              <ChevronDown aria-hidden="true" size={17} className="pointer-events-none absolute inset-y-0 right-4 my-auto text-ink-2" />
            </div>
          </div>
        )}
        <TermsCheckbox />
        <FormMessage state={state} />
        <Submit className={styles.primaryAction} pending="A criar conta…">Criar conta</Submit>
      </form>

      <p className={styles.formFooter}>
        Já tens conta? <Link href="/entrar/conta" className="font-semibold text-brand underline-offset-4 hover:underline">Entrar</Link>
      </p>
      {showDemo && (
        <form action={demoAction} className="mt-2 grid justify-items-center gap-1">
          <Submit className={styles.demoAction} pending="A abrir demo…">Entrar em modo demo</Submit>
          <FormMessage state={demoState} />
        </form>
      )}
    </>
  );
}
