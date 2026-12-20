// One-time admin entry link for the test phase (see src/app/entrar/admin). Prints the link, never the email.
// Usage: npm run admin:link                        (local database, http://127.0.0.1:3000)
//        npm run admin:link -- --prod https://…    (production database from .env.production.local, public URL)
import { createHash, randomBytes } from "node:crypto";
import nextEnv from "@next/env";

const prod = process.argv.includes("--prod");
nextEnv.loadEnvConfig(process.cwd(), !prod);
const base = (process.argv.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:3000").replace(/\/$/, "");

const { db, schema } = await import("@/db");
const email = (process.env.TURNU_ADMINS ?? "").split(",")[0]?.trim().toLowerCase();
if (!email) {
  console.error("TURNU_ADMINS não está definido.");
  process.exit(1);
}
const token = randomBytes(32).toString("base64url");
await db.insert(schema.authTokens).values({
  tokenHash: createHash("sha256").update(token).digest("hex"),
  email: `admin:${email}`,
  expiresAt: new Date(Date.now() + 10 * 60_000),
});
console.log(`${base}/entrar/admin?t=${token}\n(uso único, válido 10 minutos; só funciona com TURNU_TEST_PHASE=1)`);
process.exit(0);
