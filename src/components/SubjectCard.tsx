import clsx from "clsx";
import {
  Baby,
  BookOpen,
  Bone,
  Brain,
  HeartPulse,
  House,
  Microscope,
  Scale,
  Stethoscope,
  Syringe,
  Users,
  type LucideIcon,
} from "lucide-react";
import styles from "./subject-card.module.css";

export type Block = "lavender" | "sage" | "ochre" | "sky" | "clay" | "rose";
const BLOCKS: Block[] = ["lavender", "sage", "ochre", "sky", "clay"];
// Literal class names so Tailwind generates them.
export const BLOCK_CLASS: Record<Block, string> = {
  lavender: "block-lavender",
  sage: "block-sage",
  ochre: "block-ochre",
  sky: "block-sky",
  clay: "block-clay",
  rose: "block-rose",
};

const ICONS: [RegExp, LucideIcon][] = [
  [/c[aá]lculo|medica|ampola|dose|perfus|gota|dilui|mg\/kg|peso/i, Syringe],
  [/anatom/i, Bone],
  [/biom[eé]d/i, Microscope],
  [/sociais|humanas/i, Users],
  [/[ée]tica|deontolog/i, Scale],
  [/mental|psiq/i, Brain],
  [/matern|infantil|crian|jovem/i, Baby],
  [/famil|comunit/i, House],
  [/fundamentos/i, HeartPulse],
  [/pessoa|cl[ií]nic|cuidados/i, Stethoscope],
];

/** Stable colour and line icon for a course, so the same UC looks the same on every screen. */
export function subjectLook(name: string, id = name): { block: Block; icon: LucideIcon } {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { block: BLOCKS[h % BLOCKS.length], icon: ICONS.find(([re]) => re.test(name))?.[1] ?? BookOpen };
}

type Row = { label: string; value: React.ReactNode };

/**
 * The subject card: Turnu's signature block. Solid colour, large line icon,
 * course name in the study serif, real progress only.
 */
export function SubjectCard({
  name,
  id,
  tag,
  done,
  total,
  rows = [],
  topics,
  size = "md",
  className,
  children,
}: {
  name: string;
  id?: string;
  tag?: string;
  done?: number;
  total?: number;
  rows?: Row[];
  topics?: { title: string; state?: "done" | "current" | "todo" }[];
  size?: "sm" | "md";
  className?: string;
  children?: React.ReactNode;
}) {
  const { block, icon: Icon } = subjectLook(name, id);
  const hasProgress = total != null && total > 0 && done != null;
  return (
    <article className={clsx(styles.card, BLOCK_CLASS[block], size === "sm" && styles.sm, className)}>
      <div className={styles.top}>
        <Icon aria-hidden="true" className={styles.icon} strokeWidth={1.35} />
        {tag && <span className={styles.tag}>{tag}</span>}
      </div>
      <h3 className={styles.name}>{name}</h3>
      {hasProgress && (
        <div className={styles.progress}>
          <span className={styles.count}>
            <strong>{done}</strong> / {total} <span>{total === 1 ? "tópico" : "tópicos"}</span>
          </span>
          <span className={styles.bar} role="img" aria-label={`${done} de ${total} tópicos concluídos`}>
            <span style={{ width: `${Math.round((100 * done) / total)}%` }} />
          </span>
        </div>
      )}
      {topics && topics.length > 0 && (
        <ul className={styles.topics}>
          {topics.map((t) => (
            <li key={t.title} data-state={t.state ?? "todo"}>
              <span aria-hidden="true" />
              {t.title}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <dl className={styles.rows}>
          {rows.map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </article>
  );
}
