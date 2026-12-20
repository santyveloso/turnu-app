import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Private files: original uploads (so sources open on the right page and failed ingests can be retried)
// and feedback screenshots. Keys look like "docs/<id>" or "feedback/<id>.jpg".
// With SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY they go to a private Supabase Storage bucket
// (SUPABASE_BUCKET, default "turnu"); otherwise to the local disk (development).

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const BUCKET = process.env.SUPABASE_BUCKET ?? "turnu";
export const STORAGE_BACKEND = SUPABASE_URL && SERVICE_KEY ? "supabase" : "disk";

const DIR = process.env.TURNU_STORAGE_DIR ?? join(process.cwd(), "storage");
const path = (key: string) => join(DIR, key);

const object = (key: string) => `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`;
const auth = () => ({ Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY! });

export async function saveFile(key: string, bytes: Uint8Array) {
  if (STORAGE_BACKEND === "supabase") {
    const res = await fetch(object(key), {
      method: "POST",
      headers: { ...auth(), "content-type": "application/octet-stream", "x-upsert": "true" },
      body: Buffer.from(bytes),
    });
    if (!res.ok) throw new Error(`storage: não guardei ${key} (${res.status})`);
    return;
  }
  await mkdir(dirname(path(key)), { recursive: true });
  await writeFile(path(key), bytes);
}

export async function readStored(key: string): Promise<Uint8Array | null> {
  if (STORAGE_BACKEND === "supabase") {
    const res = await fetch(object(key), { headers: auth(), cache: "no-store" });
    if (res.status === 400 || res.status === 404) return null; // Supabase answers 400 for a missing object
    if (!res.ok) throw new Error(`storage: não li ${key} (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }
  try {
    return new Uint8Array(await readFile(path(key)));
  } catch {
    return null;
  }
}

export async function removeFile(key: string) {
  if (STORAGE_BACKEND === "supabase") {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { ...auth(), "content-type": "application/json" },
      body: JSON.stringify({ prefixes: [key] }),
    });
    if (!res.ok) console.error(`storage: não apaguei ${key} (${res.status})`);
    return;
  }
  await rm(path(key), { force: true });
}

export const saveOriginal = (id: string, bytes: Uint8Array) => saveFile(`docs/${id}`, bytes);
export const readOriginal = (id: string) => readStored(`docs/${id}`);
export const removeOriginal = (id: string) => removeFile(`docs/${id}`);
