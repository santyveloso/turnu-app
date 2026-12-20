// Creates the private Supabase Storage bucket (if missing) and checks a write/read/delete round trip.
// Reads .env.production.local; prints only what worked, never a key or URL.
// Usage: npm run storage:setup
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), false);
const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Faltam SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const { BUCKET, STORAGE_BACKEND, saveFile, readStored, removeFile } = await import("@/lib/storage");
const headers = { Authorization: `Bearer ${key}`, apikey: key, "content-type": "application/json" };

const existing = await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { headers });
if (existing.ok) {
  const b = (await existing.json()) as { public: boolean };
  console.log(`bucket "${BUCKET}" já existe · público: ${b.public ? "SIM (mal!)" : "não"}`);
  if (b.public) {
    const fix = await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { method: "PUT", headers, body: JSON.stringify({ public: false }) });
    console.log(`passei a privado: ${fix.ok ? "ok" : fix.status}`);
  }
} else {
  const res = await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers,
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 45 * 1024 * 1024 }),
  });
  console.log(`bucket "${BUCKET}" criado: ${res.ok ? "ok" : `falhou (${res.status})`}`);
  if (!res.ok) process.exit(1);
}

console.log(`adaptador: ${STORAGE_BACKEND}`);
const probe = new TextEncoder().encode(`teste ${Date.now()}`);
await saveFile("teste/ligacao.txt", probe);
const back = await readStored("teste/ligacao.txt");
console.log(`escrever e ler: ${back && Buffer.from(back).equals(Buffer.from(probe)) ? "ok" : "falhou"}`);
const anon = await fetch(`${url}/storage/v1/object/public/${BUCKET}/teste/ligacao.txt`);
console.log(`acesso público ao ficheiro: ${anon.ok ? "ABERTO (mal!)" : `fechado (${anon.status})`}`);
await removeFile("teste/ligacao.txt");
console.log(`apagar: ${(await readStored("teste/ligacao.txt")) === null ? "ok" : "falhou"}`);
console.log(`ficheiro em falta devolve null: ${(await readStored("teste/nao-existe")) === null ? "ok" : "falhou"}`);
process.exit(0);
