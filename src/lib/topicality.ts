import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { embedPassages } from "./embed";

// Is an uploaded sebenta nursing material? No AI call: each chunk's embedding is compared with short
// reference texts for nursing / health sciences and for other areas, and counts towards the closer side.
// multilingual-e5 squeezes similarities together, so the contrast (nursing − other) is what separates them.
// Measured on 15/12/2026, average margin per chunk: nursing sebentas 0.013–0.074 (anatomy the lowest),
// computation theory −0.029, economics −0.026, law −0.003, general biology 0.002, garbled text 0.009.

const NURSING = [
  "Cuidados de enfermagem ao doente internado: avaliação, planeamento e intervenções de enfermagem.",
  "Administração de medicação, cálculo de doses e vias de administração de fármacos.",
  "Higiene das mãos, prevenção e controlo de infeção associada aos cuidados de saúde.",
  "Avaliação de sinais vitais: tensão arterial, frequência cardíaca, temperatura e saturação.",
  "Ética e deontologia profissional do enfermeiro, consentimento informado e sigilo profissional.",
  "Anatomia e fisiologia do corpo humano: sistemas cardiovascular, respiratório e renal.",
  "Saúde mental e psiquiatria: comunicação terapêutica e cuidados à pessoa com doença mental.",
  "Enfermagem de saúde materna, pediátrica e comunitária, promoção da saúde e prevenção da doença.",
  "Fisiologia humana: órgãos, células, tecidos e funcionamento do organismo, como o coração, os pulmões e os rins.",
  "Doenças, sintomas, diagnóstico e tratamento; patologia e farmacologia clínica.",
  "Microbiologia, imunologia e bioquímica aplicadas à saúde e ao corpo humano.",
  "Feridas, úlceras por pressão, pensos e posicionamento do doente acamado.",
  "Urgência e emergência: suporte básico de vida, reanimação e triagem.",
];

const OTHER = [
  "Autómatos finitos, linguagens formais, gramáticas e máquinas de Turing em teoria da computação.",
  "Programação, algoritmos, estruturas de dados e complexidade computacional.",
  "Cálculo diferencial e integral, álgebra linear, matrizes e equações.",
  "Economia, gestão de empresas, contabilidade, finanças e marketing.",
  "Macroeconomia: inflação, taxas de juro, banco central, PIB, procura agregada e desemprego.",
  "Microeconomia: oferta e procura, mercados, preços, custo de oportunidade e utilidade.",
  "Gestão: estratégia empresarial, recursos humanos, vendas, clientes e investimento.",
  "Direito civil, contratos, código penal e processo judicial.",
  "Engenharia mecânica, eletrónica, circuitos e resistência de materiais.",
  "História, geografia, literatura, gramática e análise de textos.",
  "Física e química: forças, energia, reações químicas e termodinâmica.",
];

/** Below this average margin a document is flagged for the student to confirm. */
const MIN_MARGIN = Number(process.env.TURNU_OFFTOPIC_MARGIN ?? 0.01);

const g = globalThis as unknown as { topicAnchors?: Promise<[number[][], number[][]]> };
const anchors = () => (g.topicAnchors ??= Promise.all([embedPassages(NURSING), embedPassages(OTHER)]));

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Average (nursing − other) margin over up to 200 of the document's chunks; null when it has none. */
export async function nursingMargin(documentId: string): Promise<number | null> {
  const res = await db.execute<{ e: string }>(sql`
    select embedding::text as e from chunks where document_id = ${documentId}
    order by random() limit 200`);
  if (res.rows.length === 0) return null;
  const [nursing, other] = await anchors();
  let total = 0;
  for (const row of res.rows) {
    const v = JSON.parse(row.e) as number[];
    total += Math.max(...nursing.map((a) => dot(a, v))) - Math.max(...other.map((a) => dot(a, v)));
  }
  return total / res.rows.length;
}

/** True when the document does not look like nursing material. */
export async function looksOffTopic(documentId: string) {
  const margin = await nursingMargin(documentId);
  return margin !== null && margin < MIN_MARGIN;
}
