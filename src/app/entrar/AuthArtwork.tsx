import { Check, RotateCcw } from "lucide-react";
import Image from "next/image";
import { Bolus, MASCOT_NAME } from "@/components/Mascot";
import { SubjectCard } from "@/components/SubjectCard";
import { Logo } from "@/components/ui";
import { InView } from "./InView";
import styles from "./auth-artwork.module.css";

export type AuthVariant = "signup" | "login";

const COPY = {
  signup: {
    title: (
      <>
        Prepara a próxima <Bolus pose="welcome" size={0} className={styles.inlineBolus} /> frequência.
      </>
    ),
    plain: "Prepara a próxima frequência.",
    body: "Traz a sebenta. O Turnu transforma-a em sessões de cinco minutos e diz-te o que vale a pena rever.",
  },
  login: {
    title: <>Volta à página marcada.</>,
    plain: "Volta à página marcada.",
    body: "A tua sessão de hoje e os erros por rever estão onde os deixaste.",
  },
} as const;

/** Desktop: the stage beside the form. Mobile: a compact set after it. Images carry no text. */
export function AuthArtwork({ variant }: { variant: AuthVariant }) {
  const copy = COPY[variant];
  return (
    <section className={styles.stage} aria-label="Sobre o Turnu">
      <Logo className={styles.stageLogo} />
      <div className={styles.copy}>
        <h2 className={styles.headline}>
          <span className="sr-only">{copy.plain}</span>
          <span aria-hidden="true">{copy.title}</span>
        </h2>
        <p className={styles.description}>{copy.body}</p>
      </div>

      <InView className={styles.scene} data-variant={variant}>
        <span className={styles.example}>Exemplo</span>

        <div className={styles.peek} aria-hidden="true">
          <span className={styles.nameTag}>{MASCOT_NAME}</span>
          <Bolus pose="welcome" size={112} className="animate-peek" />
        </div>

        <div className={styles.sheet} aria-hidden="true">
          {variant === "signup" ? (
            <Image src="/study/vellum-fold.webp" alt="" fill priority sizes="(min-width: 960px) 46vw, 92vw" className={styles.sheetImage} />
          ) : (
            <Image src="/study/study-reticle.webp" alt="" fill priority sizes="(min-width: 960px) 46vw, 92vw" className={styles.sheetImage} />
          )}
          <span className={styles.sheen} />
        </div>

        {variant === "signup" ? (
          <>
            <SubjectCard
              className={styles.subject}
              name="Fundamentos de Enfermagem I"
              tag="1.º ano"
              topics={[
                { title: "SNS e níveis de cuidados", state: "done" },
                { title: "Direitos e deveres do cidadão", state: "current" },
                { title: "Plano Nacional de Saúde", state: "todo" },
              ]}
            />
            <div className={styles.question}>
              <p className={styles.qMeta}>Cálculo · Ampolas simples</p>
              <p className={styles.qText}>7500 UI de heparina. Disponível: 25&nbsp;000&nbsp;UI em 5&nbsp;ml. Quantos ml administras?</p>
              <p className={styles.qAnswer}>
                <span>1,5 ml</span>
                <span className={styles.qOk}><Check size={15} strokeWidth={3} aria-hidden="true" /> Certo</span>
              </p>
            </div>
          </>
        ) : (
          <>
            <div className={styles.cardsImage}>
              <Image src="/study/review-cards.webp" alt="" fill sizes="(min-width: 960px) 24vw, 50vw" className={styles.sheetImage} />
            </div>
            <div className={styles.question}>
              <p className={styles.qMeta}>Revisão do dia</p>
              <p className={styles.qText}>3 perguntas que falhaste ontem voltam hoje, com perguntas novas.</p>
              <p className={styles.qAnswer}>
                <span className={styles.qReview}><RotateCcw size={14} strokeWidth={2.4} aria-hidden="true" /> Rever erros</span>
              </p>
            </div>
          </>
        )}
      </InView>
    </section>
  );
}
