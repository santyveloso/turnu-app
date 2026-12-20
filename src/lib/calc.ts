// Deterministic medication-calculation drills. The answer is computed here, never by the LLM.

export type CalcKind = "volume" | "peso" | "bomba" | "gotas" | "reconstituicao" | "perfusao";

export type CalcProblem = {
  kind: CalcKind;
  statement: string;
  unit: string;
  answer: number;
  decimals: number;
  steps: string[];
};

export const CALC_KINDS: { kind: CalcKind; label: string; hint: string }[] = [
  { kind: "volume", label: "Volume a administrar", hint: "dose prescrita ÷ dose disponível × volume" },
  { kind: "peso", label: "Dose por peso", hint: "mg/kg × kg, depois converter em ml" },
  { kind: "bomba", label: "Bomba infusora (ml/h)", hint: "volume ÷ tempo em horas" },
  { kind: "gotas", label: "Gotas por minuto", hint: "volume × fator ÷ minutos" },
  { kind: "reconstituicao", label: "Reconstituição", hint: "concentração após diluir o pó" },
  { kind: "perfusao", label: "Perfusão µg/kg/min", hint: "dose × peso × 60 ÷ concentração" },
];

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const fmt = (n: number, d = 2) => round(n, d).toLocaleString("pt-PT", { maximumFractionDigits: d });

type Drug = { name: string; unit: string; box: string; stock: [number, number][]; dose: number[]; hard: number[] };

const DRUGS: Drug[] = [
  { name: "paracetamol", unit: "mg", box: "frasco", stock: [[1000, 100]], dose: [500, 750, 1000], hard: [650, 875, 420] },
  { name: "metoclopramida", unit: "mg", box: "ampola", stock: [[10, 2]], dose: [5, 10], hard: [7.5, 2.5, 4] },
  { name: "furosemida", unit: "mg", box: "ampola", stock: [[20, 2]], dose: [10, 20, 40], hard: [15, 25, 35] },
  { name: "morfina", unit: "mg", box: "ampola", stock: [[10, 1]], dose: [2, 3, 4, 5], hard: [2.5, 3.5, 7.5] },
  { name: "cloreto de potássio", unit: "mEq", box: "ampola", stock: [[20, 10]], dose: [10, 20], hard: [15, 30, 5] },
  { name: "heparina", unit: "UI", box: "frasco-ampola", stock: [[5000, 1], [25000, 5]], dose: [2500, 5000, 7500], hard: [3500, 12500, 17500] },
];

function volume(hard: boolean): CalcProblem {
  const d = pick(DRUGS);
  const [amount, ml] = pick(d.stock);
  const dose = pick(hard ? d.hard : d.dose);
  const answer = (dose * ml) / amount;
  return {
    kind: "volume",
    statement: `Prescrição: ${fmt(dose)} ${d.unit} de ${d.name}. Disponível: ${d.box} de ${fmt(amount)} ${d.unit} em ${fmt(ml)} ml. Quantos ml administras?`,
    unit: "ml",
    answer: round(answer, 2),
    decimals: 2,
    steps: [
      `Concentração disponível: ${fmt(amount)} ${d.unit} / ${fmt(ml)} ml = ${fmt(amount / ml)} ${d.unit}/ml`,
      `Volume = dose prescrita ÷ concentração = ${fmt(dose)} ÷ ${fmt(amount / ml)}`,
      `Volume = ${fmt(answer)} ml`,
    ],
  };
}

function peso(hard: boolean): CalcProblem {
  const drugs = [
    { name: "gentamicina", mgkg: [3, 5], conc: [40] },
    { name: "amicacina", mgkg: [15], conc: [250] },
    { name: "enoxaparina", mgkg: [1], conc: [100] },
    { name: "ceftriaxona", mgkg: [50], conc: [100] },
  ];
  const d = pick(drugs);
  const mgkg = pick(d.mgkg);
  const conc = pick(d.conc);
  const kg = pick(hard ? [12.5, 18.4, 23.7, 64.5, 71.2, 83.6] : [12, 18, 24, 55, 62, 70, 78, 85]);
  const mg = mgkg * kg;
  const answer = mg / conc;
  return {
    kind: "peso",
    statement: `Utente com ${fmt(kg, 1)} kg. Prescrição: ${d.name} ${fmt(mgkg)} mg/kg. Disponível: ${fmt(conc)} mg/ml. Quantos ml administras?`,
    unit: "ml",
    answer: round(answer, 2),
    decimals: 2,
    steps: [`Dose total = ${fmt(mgkg)} mg/kg × ${fmt(kg, 1)} kg = ${fmt(mg)} mg`, `Volume = ${fmt(mg)} mg ÷ ${fmt(conc)} mg/ml = ${fmt(answer)} ml`],
  };
}

function bomba(hard: boolean): CalcProblem {
  const vol = pick(hard ? [125, 750, 1500, 50] : [100, 250, 500, 1000]);
  const h = pick(hard ? [0.75, 1.5, 5.5, 7, 16] : [0.5, 1, 2, 4, 6, 8, 12, 24]);
  const answer = vol / h;
  const tempo = h < 1 ? `${h * 60} minutos` : Number.isInteger(h) ? `${h} horas` : `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min`;
  return {
    kind: "bomba",
    statement: `Prescrição: ${vol} ml de soro fisiológico a correr em ${tempo}, em bomba infusora. Qual o ritmo em ml/h?`,
    unit: "ml/h",
    answer: round(answer, 1),
    decimals: 1,
    steps: [h < 1 || !Number.isInteger(h) ? `Converter o tempo: ${tempo} = ${fmt(h)} h` : `Tempo = ${h} h`, `Ritmo = ${vol} ml ÷ ${h} h = ${fmt(answer, 1)} ml/h`],
  };
}

function gotas(hard: boolean): CalcProblem {
  const vol = pick(hard ? [750, 1250, 100, 350] : [250, 500, 1000, 1500]);
  const h = pick(hard ? [1.5, 2.5, 5, 7, 10] : [2, 4, 6, 8, 12, 24]);
  const micro = Math.random() < (hard ? 0.5 : 0.3);
  const factor = micro ? 60 : 20;
  const min = h * 60;
  const exact = (vol * factor) / min;
  return {
    kind: "gotas",
    statement: `Prescrição: ${vol} ml em ${h} h, por gravidade, com sistema de ${micro ? "microgotas (60 gotas/ml)" : "macrogotas (20 gotas/ml)"}. Quantas gotas por minuto? (arredonda às unidades)`,
    unit: "gotas/min",
    answer: Math.round(exact),
    decimals: 0,
    steps: [
      `Tempo em minutos = ${h} × 60 = ${min} min`,
      `Gotas/min = volume × fator ÷ minutos = ${vol} × ${factor} ÷ ${min}`,
      `= ${fmt(exact)} ≈ ${Math.round(exact)} gotas/min`,
    ],
  };
}

function reconstituicao(hard: boolean): CalcProblem {
  const opts = [
    { name: "amoxicilina + ácido clavulânico", powder: 1000, dil: 20, dose: [500, 1000] },
    { name: "ceftriaxona", powder: 1000, dil: 10, dose: [500, 750, 1000] },
    { name: "vancomicina", powder: 500, dil: 10, dose: [250, 500] },
    { name: "omeprazol", powder: 40, dil: 10, dose: [20, 40] },
  ];
  const o = pick(opts);
  const dose = hard ? Math.round(o.powder * pick([0.35, 0.6, 0.75, 0.9])) : pick(o.dose);
  const conc = o.powder / o.dil;
  const answer = dose / conc;
  return {
    kind: "reconstituicao",
    statement: `Frasco de ${o.name} ${o.powder} mg em pó, reconstituído com ${o.dil} ml de água para preparações injetáveis. Prescrição: ${dose} mg. Quantos ml retiras?`,
    unit: "ml",
    answer: round(answer, 2),
    decimals: 2,
    steps: [`Concentração = ${o.powder} mg ÷ ${o.dil} ml = ${fmt(conc)} mg/ml`, `Volume = ${dose} mg ÷ ${fmt(conc)} mg/ml = ${fmt(answer)} ml`],
  };
}

function perfusao(hard: boolean): CalcProblem {
  const opts = [
    { name: "dopamina", mg: 200, ml: 50, dose: [3, 5, 8] },
    { name: "dobutamina", mg: 250, ml: 50, dose: [2.5, 5, 10] },
    { name: "noradrenalina", mg: 8, ml: 50, dose: [0.05, 0.1, 0.2] },
  ];
  const o = pick(opts);
  const dose = pick(o.dose);
  const kg = pick(hard ? [58.5, 66.2, 74.8, 92.3] : [55, 60, 70, 75, 80, 90]);
  const concMcg = (o.mg * 1000) / o.ml;
  const mcgMin = dose * kg;
  const answer = (mcgMin * 60) / concMcg;
  return {
    kind: "perfusao",
    statement: `Utente com ${fmt(kg, 1)} kg. Prescrição: ${o.name} a ${fmt(dose)} µg/kg/min. Seringa com ${o.mg} mg em ${o.ml} ml. Qual o ritmo da seringa infusora em ml/h?`,
    unit: "ml/h",
    answer: round(answer, 1),
    decimals: 1,
    steps: [
      `Concentração = ${o.mg} mg × 1000 ÷ ${o.ml} ml = ${fmt(concMcg)} µg/ml`,
      `Dose por minuto = ${fmt(dose)} µg/kg/min × ${fmt(kg, 1)} kg = ${fmt(mcgMin)} µg/min`,
      `Dose por hora = ${fmt(mcgMin)} × 60 = ${fmt(mcgMin * 60)} µg/h`,
      `Ritmo = ${fmt(mcgMin * 60)} ÷ ${fmt(concMcg)} = ${fmt(answer, 1)} ml/h`,
    ],
  };
}

const GEN: Record<CalcKind, (hard: boolean) => CalcProblem> = { volume, peso, bomba, gotas, reconstituicao, perfusao };

export function generateProblem(kind?: CalcKind | null, level = 1): CalcProblem {
  return GEN[kind ?? pick(CALC_KINDS).kind](level >= 2);
}

/** Accepts comma or dot decimals; tolerance of half the last shown decimal (min 1%). */
export function check(problem: Pick<CalcProblem, "answer" | "decimals">, input: string) {
  const value = Number(input.replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(value)) return false;
  const tol = Math.max(0.5 * 10 ** -problem.decimals, Math.abs(problem.answer) * 0.01);
  return Math.abs(value - problem.answer) <= tol + 1e-9;
}

/**
 * Names the most likely mistake behind a wrong numeric answer, so feedback teaches
 * instead of only correcting. Returns null when no known pattern fits.
 */
export function diagnose(problem: Pick<CalcProblem, "answer" | "kind">, input: string): string | null {
  const v = Number(input.replace(/\s/g, "").replace(",", "."));
  const a = problem.answer;
  if (!Number.isFinite(v) || v === 0 || a === 0) return null;
  const near = (x: number) => Math.abs(v - x) <= Math.max(0.02 * Math.abs(x), 0.05);
  if (near(a * 1000) || near(a / 1000)) return "Parece um erro de conversão (×1000): confirma mg ↔ µg ou g ↔ mg.";
  if (problem.kind === "gotas" && (near(a * 3) || near(a / 3))) return "Trocaste o fator de gotejamento: macrogotas = 20 gotas/ml, microgotas = 60.";
  if (near(a * 60) || near(a / 60)) return "Misturaste minutos e horas: converte o tempo antes de dividir.";
  if (near(a * 10) || near(a / 10)) return "A vírgula fugiu uma casa: num doente real isto é um erro de 10× na dose. Confirma sempre a concentração.";
  if (near(1 / a)) return "Inverteste a divisão: é dose prescrita ÷ concentração, não o contrário.";
  if (Number.isInteger(v) && Math.abs(v - a) < 1 && !Number.isInteger(a)) return "Arredondaste cedo demais: mantém as casas decimais até ao fim.";
  return null;
}
