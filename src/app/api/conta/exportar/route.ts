import { sql } from "drizzle-orm";
import { db } from "@/db";
import { currentUser } from "@/lib/session";

// Everything that belongs to the signed-in student, as JSON (RGPD access/portability).
// Every table with a user_id is included automatically, so new tables are never forgotten.
// Left out: login secrets (token hashes) and embeddings (numbers, not data about the student).
const SKIP_TABLES = new Set(["auth_sessions", "auth_tokens"]);
const SKIP_COLUMNS = new Set(["embedding", "token_hash", "tsv"]);

const ident = (s: string) => sql.raw(`"${s.replace(/"/g, '""')}"`);

export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Precisas de entrar.", { status: 401 });

  const cols = await db.execute<{ table_name: string; column_name: string }>(sql`
    select table_name, column_name from information_schema.columns
    where table_schema = 'public' and table_name in (
      select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id')
    order by table_name, ordinal_position`);
  const byTable = new Map<string, string[]>();
  for (const c of cols.rows) if (!SKIP_COLUMNS.has(c.column_name)) byTable.set(c.table_name, [...(byTable.get(c.table_name) ?? []), c.column_name]);

  const data: Record<string, unknown> = {};
  data.conta = user;
  for (const [table, columns] of byTable) {
    if (SKIP_TABLES.has(table)) continue;
    const list = sql.join(columns.map(ident), sql`, `);
    data[table] = (await db.execute(sql`select ${list} from ${ident(table)} where user_id = ${user.id}`)).rows;
  }
  // Rows that hang off the student's own rows rather than carrying user_id.
  data.messages = (await db.execute(sql`
    select m.id, m.conversation_id, m.role, m.content, m.created_at from messages m
    join conversations c on c.id = m.conversation_id where c.user_id = ${user.id} order by m.created_at`)).rows;
  data.chunks = (await db.execute(sql`
    select c.document_id, c.page, c.position, c.content from chunks c
    join documents d on d.id = c.document_id where d.user_id = ${user.id} order by c.document_id, c.position`)).rows;

  const body = JSON.stringify({ exportado_em: new Date().toISOString(), nota: "Os originais das sebentas abrem-se em Sebentas.", ...data }, null, 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="turnu-dados-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
