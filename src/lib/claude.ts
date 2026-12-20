import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { codexGenerate } from "./codex";
import { commandCodeGenerate } from "./commandcode";
import type { Hit } from "./search";
import { logAiCall, reserveQuota } from "./usage";

// baseURL is pinned so a stray ANTHROPIC_BASE_URL in the shell can't reroute student data.
export const claude = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  baseURL: process.env.TURNU_ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
});

// Provider switch (TURNU_PROVIDER):
//  - codex (default): Codex CLI with the user's ChatGPT login, no API key. Local dev only.
//  - openai: OpenAI API key (OPENAI_API_KEY).
//  - anthropic: Claude API key (ANTHROPIC_API_KEY).
//  - commandcode: Command Code CLI (DeepSeek) with the developer's login. Local demos only.
const PROVIDERS = ["codex", "openai", "anthropic", "commandcode"] as const;
export const PROVIDER: (typeof PROVIDERS)[number] = PROVIDERS.find((p) => p === process.env.TURNU_PROVIDER) ?? "codex";
const DEFAULT_MODEL = { codex: "gpt-6-luna", openai: "gpt-6-luna", anthropic: "claude-opus-5-5", commandcode: "deepseek/deepseek-v4.1-flash" };
export const MODEL = process.env.TURNU_MODEL ?? DEFAULT_MODEL[PROVIDER];

/** False online until the API key exists: the app then says so instead of failing (test phase on Render). */
export const AI_READY = PROVIDER === "openai" ? !!process.env.OPENAI_API_KEY : PROVIDER === "anthropic" ? !!process.env.ANTHROPIC_API_KEY : true;
export const AI_OFF = "A IA ainda não está ativa nesta versão de testes.";

// Pinned for the same reason as Anthropic's baseURL.
export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "missing", // "" (a blank secret) would make the client throw on import
  baseURL: process.env.TURNU_OPENAI_BASE_URL ?? "https://api.openai.com/v1",
});

// Haiku 4.5 (cheap, for testing) takes neither `effort` nor the server-side refusal fallback.
const CHEAP = /haiku/.test(MODEL);

type Effort = "low" | "medium" | "high";

/** Model-appropriate extras: refusal fallback + effort on current models, nothing on Haiku. */
export function tuning(effort: Effort) {
  if (CHEAP) return {} as { betas?: Anthropic.Beta.AnthropicBeta[]; fallbacks?: "default"; output_config?: { effort: Effort } };
  return {
    betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[],
    fallbacks: "default" as const,
    output_config: { effort },
  };
}

export const SAFETY = `O Turnu é uma ferramenta de estudo para alunos de Enfermagem, não de decisão clínica. Nunca dês indicações para um doente real; se o aluno descrever uma situação real em curso, diz-lhe para seguir o protocolo do serviço e o enfermeiro orientador.`;

export const VOICE = `Escreve em português europeu (PT-PT), nunca brasileiro: "equipa", "utente", "facto", "registo", "casa de banho", tratamento por "tu". Ortografia do Acordo Ortográfico de 1990 ("corretamente", "ação", "ótimo"; nunca "correctamente" ou "acção"). Terminologia de enfermagem portuguesa (CIPE quando falares de diagnósticos e intervenções).`;

/** Excerpts labelled [S1]..[Sn] for prompts that return structured JSON (citations API is unavailable there). */
export function excerptBlock(hits: Hit[]) {
  return hits.map((h, i) => `[S${i + 1}] ${h.title}, p. ${h.page}\n${h.content}`).join("\n\n---\n\n");
}

export function hitFromRef(hits: Hit[], ref: string | null | undefined) {
  const m = ref?.match(/S(\d+)/);
  return m ? hits[Number(m[1]) - 1] ?? null : null;
}

export class NoMaterialError extends Error {
  constructor() {
    super("Ainda não há materiais carregados nesta UC.");
  }
}

// Models still slip into pre-1990 spelling now and then; fix the common words after generation.
const AO90: [RegExp, string][] = [
  [/([aeouAEOU])cç(ão|ões)/g, "$1ç$2"], // acção, reacção, protecção, selecção… (keeps ficção, convicção)
  [/([Cc])orrect/g, "$1orret"],
  [/\b([Aa])ctu(a|am|ar|ação|al|ais)\b/g, "$1tu$2"],
  [/([Dd])irect([oa]|os|as|amente|or)\b/g, "$1iret$2"],
  [/([Ee])fectiv/g, "$1fetiv"],
  [/\b([Ee])xact/g, "$1xat"],
  [/([Óó])ptim/g, "$1tim"],
  [/([Rr])ecepç/g, "$1eceç"],
  [/\b([Aa])dopt/g, "$1dot"],
  [/\b([Ss])ector/g, "$1etor"],
];
/** Fixes spelling in string values only (never in keys: "correct" is a schema field). */
function ao90<T>(v: T): T {
  if (typeof v === "string") return AO90.reduce((s, [re, to]) => s.replace(re, to), v as string) as T;
  if (Array.isArray(v)) return v.map(ao90) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ao90(x)])) as T;
  return v;
}

type GenOpts<T extends z.ZodType> = {
  system: string;
  prompt: string;
  schema: T;
  effort?: Effort;
  /** Who asked and for what: logged to ai_calls; with a userId the daily quota is enforced first. */
  meta?: { userId?: string | null; kind: string };
};

/** One structured-output call; returns the parsed object or throws with a readable message. */
export async function generate<T extends z.ZodType>(opts: GenOpts<T>): Promise<z.infer<T>> {
  if (!AI_READY) throw new Error(AI_OFF);
  const kind = opts.meta?.kind ?? "other";
  const id = opts.meta?.userId ? await reserveQuota(opts.meta.userId, kind, PROVIDER) : null;
  const t0 = performance.now();
  try {
    const out = ao90(await rawGenerate(opts));
    await logAiCall({ id, userId: opts.meta?.userId, kind, provider: PROVIDER, ms: performance.now() - t0, ok: true });
    return out;
  } catch (e) {
    await logAiCall({ id, userId: opts.meta?.userId, kind, provider: PROVIDER, ms: performance.now() - t0, ok: false, error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

async function rawGenerate<T extends z.ZodType>(opts: GenOpts<T>): Promise<z.infer<T>> {
  if (PROVIDER === "codex" || PROVIDER === "commandcode")
    return (PROVIDER === "codex" ? codexGenerate : commandCodeGenerate)({ model: MODEL, instructions: `${VOICE}\n\n${SAFETY}\n\n${opts.system}`, prompt: opts.prompt, schema: opts.schema });
  if (PROVIDER === "openai") {
    if (!process.env.OPENAI_API_KEY) throw new Error("Falta a OPENAI_API_KEY no .env.local.");
    const res = await openai.responses.parse({
      model: MODEL,
      instructions: `${VOICE}\n\n${SAFETY}\n\n${opts.system}`,
      input: opts.prompt,
      text: { format: zodTextFormat(opts.schema, "resultado") },
    });
    if (!res.output_parsed) throw new Error("Resposta incompleta do modelo. Tenta outra vez.");
    return res.output_parsed as z.infer<T>;
  }
  const t = tuning(opts.effort ?? "medium");
  const res = await claude.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    ...t,
    system: `${VOICE}\n\n${SAFETY}\n\n${opts.system}`,
    output_config: { ...t.output_config, format: betaZodOutputFormat(opts.schema) },
    messages: [{ role: "user", content: opts.prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("O modelo recusou este pedido. Reformula ou escolhe outro tema.");
  if (!res.parsed_output) throw new Error("Resposta incompleta do modelo. Tenta outra vez.");
  return res.parsed_output as z.infer<T>;
}
