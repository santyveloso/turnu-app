import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

// Local-dev provider: runs the Codex CLI, which authenticates with the user's own ChatGPT login.
// Turnu never reads or stores that credential. Not usable in production (no CLI on the server).

const BIN = process.env.CODEX_BIN ?? (existsSync(join(homedir(), ".local/bin/codex")) ? join(homedir(), ".local/bin/codex") : "codex");
const TIMEOUT_MS = 150_000;

/** Zod → JSON Schema in the strict shape structured outputs require (closed objects, every key required). */
function strictSchema(schema: z.ZodType) {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (n.type === "object" && n.properties) {
      n.additionalProperties = false;
      n.required = Object.keys(n.properties as object);
    }
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(walk);
      else walk(v);
    }
  };
  walk(json);
  return json;
}

export async function codexGenerate<T extends z.ZodType>(opts: { model: string; instructions: string; prompt: string; schema: T }): Promise<z.infer<T>> {
  const dir = await mkdtemp(join(tmpdir(), "turnu-codex-"));
  try {
    const schemaPath = join(dir, "schema.json");
    const outPath = join(dir, "out.json");
    await writeFile(schemaPath, JSON.stringify(strictSchema(opts.schema)));
    const input = `${opts.instructions}\n\n---\n\n${opts.prompt}\n\nResponde apenas com o JSON pedido. Não uses ferramentas nem leias ficheiros.`;

    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        BIN,
        ["exec", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-m", opts.model, "--output-schema", schemaPath, "-o", outPath, "-C", dir, "-"],
        { stdio: ["pipe", "ignore", "pipe"] },
      );
      let err = "";
      child.stderr.on("data", (d) => (err += String(d)));
      const timer = setTimeout(() => {
        child.kill("SIGTERM");
        reject(new Error("A IA demorou demasiado. Tenta outra vez."));
      }, TIMEOUT_MS);
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(new Error(`Não encontrei o Codex CLI (${e.message}). Faz login com \`codex login\`.`));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else if (/usage limit/i.test(err)) reject(new Error("O Codex chegou ao limite de uso da conta do ChatGPT. Espera pelo reset ou usa uma chave de API."));
        else reject(new Error(/login|auth/i.test(err) ? "O Codex não tem sessão iniciada: corre `codex login`." : "A IA falhou. Tenta outra vez."));
      });
      child.stdin.end(input);
    });

    const raw = await readFile(outPath, "utf8");
    return opts.schema.parse(JSON.parse(raw)) as z.infer<T>;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
