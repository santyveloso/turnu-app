import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

// Demo provider: runs the Command Code CLI (DeepSeek models) with the developer's own login.
// Like the Codex path, local only: no CLI on a server, and the CLI does not enforce a JSON schema,
// so the schema goes in the prompt and the answer is validated here (one retry on bad JSON).

const CANDIDATES = [process.env.COMMANDCODE_BIN, join(homedir(), ".hermes/node/bin/command-code")];
const BIN = CANDIDATES.find((p) => p && existsSync(p)) ?? "command-code";
const TIMEOUT_MS = 150_000;

/**
 * Runs one prompt. With `onDelta`, the CLI emits NDJSON events and each text_delta is passed on as it arrives;
 * the resolved value is then the whole answer text (not the raw event stream).
 */
function run(prompt: string, model: string, cwd: string, onDelta?: (text: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = ["-p", prompt, "-m", model, "--max-turns", "1", "--no-session", "--skip-onboarding", "-t", "--safe-mode", "--no-skills", "--no-plugins", "--no-auto-update"];
    if (onDelta) args.push("--output-format", "json");
    const child = spawn(BIN, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    let line = "";
    let text = "";
    child.stdout.on("data", (d) => {
      if (!onDelta) return void (out += String(d));
      line += String(d);
      for (let nl = line.indexOf("\n"); nl >= 0; nl = line.indexOf("\n")) {
        const raw = line.slice(0, nl);
        line = line.slice(nl + 1);
        try {
          const msg = JSON.parse(raw);
          const ev = msg?.event;
          if (ev?.type === "text_delta" && typeof ev.delta === "string") {
            text += ev.delta;
            onDelta(ev.delta);
          } else if (ev?.type === "run_end" && typeof ev.result?.finalText === "string" && !text) text = ev.result.finalText;
          else if (msg?.type === "result" && msg.subtype !== "success") err += `\n${raw}`;
        } catch {
          out += `${raw}\n`;
        }
      }
    });
    child.stderr.on("data", (d) => (err += String(d)));
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("A IA demorou demasiado. Tenta outra vez."));
    }, TIMEOUT_MS);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Não encontrei o Command Code CLI (${e.message}).`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const all = `${out}\n${err}`;
      if (code === 0 && !/Authentication failed/i.test(all)) resolve(onDelta ? text : out);
      else if (/Authentication failed|401|login/i.test(all)) reject(new Error("O Command Code não tem sessão válida: corre `cmd login`."));
      else reject(new Error(`A IA falhou (Command Code saiu com ${code}). Tenta outra vez.`));
    });
  });
}

/** Pulls the JSON object out of a reply that may carry fences or a sentence around it. */
function extractJson(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, "");
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Resposta sem JSON.");
  return JSON.parse(t.slice(a, b + 1));
}

export async function commandCodeGenerate<T extends z.ZodType>(opts: { model: string; instructions: string; prompt: string; schema: T }): Promise<z.infer<T>> {
  const dir = await mkdtemp(join(tmpdir(), "turnu-cc-"));
  try {
    const schema = JSON.stringify(z.toJSONSchema(opts.schema));
    const base = `${opts.instructions}\n\n---\n\n${opts.prompt}\n\n---\n\nResponde apenas com um objeto JSON válido que siga este JSON Schema, sem texto antes nem depois e sem blocos de código. Não uses ferramentas nem leias ficheiros.\n${schema}`;
    let prompt = base;
    for (let attempt = 0; attempt < 2; attempt++) {
      const text = await run(prompt, opts.model, dir);
      try {
        return opts.schema.parse(extractJson(text)) as z.infer<T>;
      } catch (e) {
        if (attempt === 1) throw new Error("A IA devolveu uma resposta num formato inválido. Tenta outra vez.");
        prompt = `${base}\n\nA tua resposta anterior não era válida (${e instanceof Error ? e.message.slice(0, 200) : "formato"}). Devolve só o JSON.`;
      }
    }
    throw new Error("unreachable");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Free-text answer streamed piece by piece (no JSON schema): for the Tutor, whose reply is plain markdown. */
export async function commandCodeStream(opts: { model: string; instructions: string; prompt: string; onDelta: (text: string) => void }): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "turnu-cc-"));
  try {
    const text = await run(`${opts.instructions}\n\n---\n\n${opts.prompt}\n\n---\n\nResponde diretamente ao aluno. Não uses ferramentas nem leias ficheiros.`, opts.model, dir, opts.onDelta);
    if (!text.trim()) throw new Error("A IA devolveu uma resposta vazia. Tenta outra vez.");
    return text;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
