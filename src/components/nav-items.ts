import {
  Calculator,
  ChartLine,
  ClipboardList,
  FileText,
  Layers,
  ListChecks,
  MessageCircle,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";

export type Tone = "yellow" | "blue" | "pink" | "green" | "purple" | "orange" | "navy";
export type Item = { href: string; label: string; icon: LucideIcon; blurb: string };

export const TUTOR: Item = { href: "/tutor", label: "Tutor", icon: MessageCircle, blurb: "Tira dúvidas com as tuas sebentas" };
export const SIMULADOS: Item = { href: "/simulados", label: "Simulados", icon: ListChecks, blurb: "Treina como na frequência" };

export const PROGRESSO: Item = { href: "/progresso", label: "Progresso", icon: ChartLine, blurb: "Vê o que já dominas e se chegas a tempo" };

export const TOOLS: Item[] = [
  SIMULADOS,
  PROGRESSO,
  { href: "/resumos", label: "Resumos", icon: FileText, blurb: "Organiza a matéria das sebentas" },
  { href: "/calculos", label: "Cálculos", icon: Calculator, blurb: "Doses, perfusões e gotas/min" },
  { href: "/cartas", label: "Cartas", icon: Layers, blurb: "Revê conceitos com repetição espaçada" },
  { href: "/casos", label: "Casos clínicos", icon: Stethoscope, blurb: "Faz o plano de cuidados" },
  { href: "/ensino-clinico", label: "Ensino clínico", icon: ClipboardList, blurb: "Prepara o próximo turno" },
];
