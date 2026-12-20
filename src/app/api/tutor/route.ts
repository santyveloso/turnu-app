import type Anthropic from "@anthropic-ai/sdk";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Segment, Source } from "@/db/schema";
import { AI_OFF, AI_READY, claude, MODEL, openai, PROVIDER, SAFETY, tuning, VOICE } from "@/lib/claude";
import { codexGenerate } from "@/lib/codex";
import { commandCodeStream } from "@/lib/commandcode";
import { search } from "@/lib/search";
import { currentUser, logActivity } from "@/lib/session";
import { persona } from "@/lib/personas";
import { logAiCall, reserveQuota } from "@/lib/usage";
import { weakSpots } from "@/lib/weak";
import { logEvent } from "@/lib/events";

const SYSTEM = `És o Turnu, tutor de estudo de alunos de Enfermagem.

${VOICE}

Como respondes:
- Baseia-te nos excertos das sebentas da UC que vêm com cada pergunta e cita-os. As citações são o que dá confiança ao aluno.
- Responde só com o que está nos excertos. Nunca uses conhecimento geral fora deles, nem marcado como "fora dos materiais". Se os excertos cobrem só parte da pergunta, responde a essa parte e diz numa frase o que não está nas sebentas, sem o explicar.
- Se os excertos não cobrem a pergunta, responde só: "Isto não está nas sebentas desta UC. Pergunta-me sobre a matéria que carregaste."
- Ensina, não despejes: começa pela ideia central, depois o porquê fisiopatológico/farmacológico, depois a implicação para os cuidados de enfermagem. Usa exemplos clínicos curtos.
- Respostas curtas por defeito (até ~200 palavras); listas quando ajudam. Se o aluno pedir, aprofunda.
- Quando fizer sentido, termina com uma pergunta rápida para o aluno verificar se percebeu.
- Cálculos de doses: mostra o raciocínio passo a passo com unidades.
- Às vezes recebes os pontos fracos do aluno nesta UC. Se a pergunta tocar num deles, explica essa parte com mais cuidado e verifica se ficou percebida; podes dizer com tato que é um ponto que lhe tem falhado. Nunca listes os pontos fracos nem dês números. Se a pergunta não tiver a ver com eles, ignora-os.

${SAFETY}`;

type Style = { name: string; voice: string; tutor: string };

/** The persona the student picked for this conversation; its rules win over the general length and closing rules. */
const styleBlock = (p: Style) =>
  `Persona escolhida pelo aluno: ${p.name}.\nTom: ${p.voice}\nComo conduzes a conversa (tem prioridade sobre as regras gerais de tamanho e de como terminar): ${p.tutor}`;

type Hitish = { id: string; title: string; page: number; content: string };

/**
 * OpenAI path: no native citations, so excerpts are labelled [S1].. and the model cites them inline.
 * Markers are stripped from the streamed text and turned into the same Segment[] shape Claude produces.
 */
async function openaiTutor(opts: {
  send: (o: unknown) => void;
  hits: Hitish[];
  history: { role: "user" | "assistant"; content: string }[];
  message: string;
  style: Style;
  weak: string;
}): Promise<Segment[]> {
  const { send, hits } = opts;
  const excerpts = hits.length
    ? hits.map((h, i) => `[S${i + 1}] ${h.title} — p. ${h.page}\n${h.content}`).join("\n\n---\n\n")
    : "(Não há excertos relevantes nos materiais desta UC.)";
  const stream = openai.responses.stream({
    model: MODEL,
    instructions: `${SYSTEM}\n\n${styleBlock(opts.style)}\n\nCita os excertos colocando a etiqueta logo a seguir à frase que se baseia neles, assim: [S2]. Usa só etiquetas que existam.`,
    input: [
      ...opts.history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: `${opts.weak ? `${opts.weak}\n\n` : ""}Excertos das sebentas:\n\n${excerpts}\n\nPergunta: ${opts.message}` },
    ],
  });
  const push = streamWithoutMarkers(send);
  stream.on("response.output_text.delta", (e) => push(e.delta));
  const final = await stream.finalResponse();
  const text = final.output_text ?? "";
  return toSegments(text, hits);
}

/** Sends text deltas to the client with the [S2] citation markers stripped, holding back a partial "[S12" so it never flashes. */
function streamWithoutMarkers(send: (o: unknown) => void) {
  let pending = "";
  return (delta: string) => {
    pending += delta;
    const cut = pending.lastIndexOf("[");
    const safe = cut >= 0 && !pending.slice(cut).includes("]") ? pending.slice(0, cut) : pending;
    pending = pending.slice(safe.length);
    const clean = safe.replace(/\s?\[S\d+(?:\s*,\s*S?\d+)*\]/g, "");
    if (clean) send({ t: "d", v: clean });
  };
}

/**
 * CLI paths, local only. Command Code streams the answer as it is written; Codex is one structured call
 * (no token streaming). Citation markers are parsed like the OpenAI path.
 */
async function codexTutor(opts: Parameters<typeof openaiTutor>[0]): Promise<Segment[]> {
  const { send, hits } = opts;
  const excerpts = hits.length
    ? hits.map((h, i) => `[S${i + 1}] ${h.title} — p. ${h.page}\n${h.content}`).join("\n\n---\n\n")
    : "(Não há excertos relevantes nos materiais desta UC.)";
  const history = opts.history.map((m) => `${m.role === "user" ? "Aluno" : "Turnu"}: ${m.content}`).join("\n\n");
  const instructions = `${SYSTEM}\n\n${styleBlock(opts.style)}\n\nCita os excertos colocando a etiqueta logo a seguir à frase que se baseia neles, assim: [S2]. Usa só etiquetas que existam. Resposta em markdown.`;
  const prompt = `${history ? `Conversa até agora:\n${history}\n\n` : ""}${opts.weak ? `${opts.weak}\n\n` : ""}Excertos das sebentas:\n\n${excerpts}\n\nPergunta: ${opts.message}`;
  if (PROVIDER === "commandcode") {
    const answer = await commandCodeStream({ model: MODEL, instructions, prompt, onDelta: streamWithoutMarkers(send) });
    return toSegments(answer, hits);
  }
  const out = await codexGenerate({ model: MODEL, instructions, prompt, schema: z.object({ answer: z.string() }) });
  send({ t: "d", v: out.answer.replace(/\s?\[S\d+(?:\s*,\s*S?\d+)*\]/g, "") });
  return toSegments(out.answer, hits);
}

function toSegments(text: string, hits: Hitish[]): Segment[] {
  const segments: Segment[] = [];
  const re = /\s?\[(S\d+(?:\s*,\s*S?\d+)*)\]/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const refs = m[1].split(/\s*,\s*/).map((r) => Number(r.replace("S", "")) - 1);
    const sources: Source[] = [];
    for (const i of refs) {
      const h = hits[i];
      if (h && !sources.some((x) => x.chunkId === h.id)) sources.push({ chunkId: h.id, title: h.title, page: h.page, quote: h.content.slice(0, 300) });
    }
    segments.push({ text: text.slice(last, m.index), sources });
    last = m.index + m[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), sources: [] });
  return segments.length ? segments : [{ text, sources: [] }];
}

/** "e porquê?", "explica melhor", "dá-me um exemplo": short replies that only make sense with the previous question. */
function isFollowUp(message: string) {
  const m = message.trim().toLowerCase();
  return m.split(/\s+/).length <= 4 || /^(e |porqu|explica|d[aá][- ]me|mais |outro|outra|exemplo|ok|e se|então|entao|não percebi|nao percebi)/.test(m);
}

const REFUSAL = "Isto não está nas sebentas desta UC. Pergunta-me sobre a matéria que carregaste.";

const Body = z.object({ conversationId: z.string().uuid(), message: z.string().trim().min(1).max(4000) });

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sessão expirada." }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const { conversationId, message } = body.data;

  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, user.id)));
  if (!conv) return Response.json({ error: "Conversa não encontrada." }, { status: 404 });
  // Older conversations have no persona: they follow the user's current one.
  const style = persona(conv.persona ?? user.persona);

  const history = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conversationId))
    .orderBy(asc(schema.messages.createdAt));

  // Follow-ups like "e porquê?" retrieve poorly on their own: only for those (and only when the message alone
  // finds nothing) fold in the previous question. A new short question ("Qual é a capital da Austrália?") must
  // not inherit the previous topic's excerpts.
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const [direct, weak] = await Promise.all([search(user.id, conv.courseId, message, 8), weakSpots(user.id, conv.courseId)]);
  const hits = direct.length === 0 && lastUser && isFollowUp(message) ? await search(user.id, conv.courseId, `${lastUser.content}\n${message}`, 8) : direct;

  const saveQuestion = async () => {
    await db.insert(schema.messages).values({ conversationId, role: "user", content: message });
    if (history.length === 0) {
      await db
        .update(schema.conversations)
        .set({ title: message.length > 60 ? `${message.slice(0, 57)}…` : message })
        .where(eq(schema.conversations.id, conversationId));
    }
  };

  // Nothing in this student's materials is relevant: refuse without calling the AI (and without spending quota).
  if (hits.length === 0) {
    await saveQuestion();
    const segments: Segment[] = [{ text: REFUSAL, sources: [] }];
    const [saved] = await db
      .insert(schema.messages)
      .values({ conversationId, role: "assistant", content: REFUSAL, segments })
      .returning({ id: schema.messages.id });
    await logActivity(user.id, "tutor");
    await logEvent(user.id, "tutor.refused", { length: message.length }, `/tutor/${conversationId}`);
    const body = `${JSON.stringify({ t: "d", v: REFUSAL })}\n${JSON.stringify({ t: "end", id: saved.id, segments, refused: true })}\n`;
    return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
  }

  if (!AI_READY) return Response.json({ error: AI_OFF }, { status: 503 });

  let quotaId: number;
  try {
    quotaId = await reserveQuota(user.id, "tutor", PROVIDER);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 429 });
  }
  await saveQuestion();
  await logEvent(user.id, "tutor.message_sent", { length: message.length, excerpts: hits.length }, `/tutor/${conversationId}`);

  const messages: Anthropic.Beta.BetaMessageParam[] = history.slice(-12).map((m) => ({ role: m.role, content: m.content }));
  messages.push({
    role: "user",
    content: [
      ...hits.map((h) => ({
        type: "search_result" as const,
        source: `chunk:${h.id}`,
        title: `${h.title} — p. ${h.page}`,
        content: [{ type: "text" as const, text: h.content }],
        citations: { enabled: true },
      })),
      // Not saved with the message: it is rebuilt on every turn from the student's current results.
      ...(weak ? [{ type: "text" as const, text: weak }] : []),
      {
        type: "text" as const,
        text: message,
      },
    ],
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      const t0 = performance.now();
      const log = (ok: boolean, error?: string) => logAiCall({ id: quotaId, userId: user.id, kind: "tutor", provider: PROVIDER, ms: performance.now() - t0, ok, error });
      try {
        if (PROVIDER !== "anthropic") {
          const segments = await (PROVIDER !== "openai" ? codexTutor : openaiTutor)({ send, hits, history: history.slice(-12), message, style, weak });
          const content = segments.map((x) => x.text).join("");
          const [saved] = await db
            .insert(schema.messages)
            .values({ conversationId, role: "assistant", content, segments })
            .returning({ id: schema.messages.id });
          await logActivity(user.id, "tutor");
          await log(true);
          send({ t: "end", id: saved.id, segments });
          controller.close();
          return;
        }
        const s = claude.beta.messages.stream({
          model: MODEL,
          max_tokens: 8000,
          ...tuning("low"),
          system: `${SYSTEM}\n\n${styleBlock(style)}`,
          messages,
        });
        s.on("text", (delta) => send({ t: "d", v: delta }));
        const final = await s.finalMessage();

        if (final.stop_reason === "refusal") {
          send({ t: "err", v: "Não consigo responder a isto. Reformula a pergunta em contexto de estudo." });
          controller.close();
          return;
        }

        const segments: Segment[] = [];
        for (const block of final.content) {
          if (block.type !== "text") continue;
          const sources: Source[] = [];
          for (const c of block.citations ?? []) {
            if (c.type !== "search_result_location") continue;
            const hit = hits[c.search_result_index];
            if (hit && !sources.some((x) => x.chunkId === hit.id)) {
              sources.push({ chunkId: hit.id, title: hit.title, page: hit.page, quote: c.cited_text.slice(0, 400) });
            }
          }
          const prev = segments.at(-1);
          // Merge uncited fragments into the previous segment so markdown isn't split mid-sentence.
          if (prev && sources.length === 0 && prev.sources.length === 0) prev.text += block.text;
          else segments.push({ text: block.text, sources });
        }
        const content = segments.map((x) => x.text).join("");
        const [saved] = await db
          .insert(schema.messages)
          .values({ conversationId, role: "assistant", content, segments })
          .returning({ id: schema.messages.id });
        await logActivity(user.id, "tutor");
        await log(true);
        send({ t: "end", id: saved.id, segments });
      } catch (err) {
        console.error("tutor", err);
        await log(false, err instanceof Error ? err.message : String(err));
        const msg =
          err instanceof Error && /api[_ ]?key|authentication|401|sessão|login/i.test(err.message)
            ? "A IA não está disponível: confirma o login do fornecedor (ou a chave no .env.local)."
            : "O tutor falhou. Tenta outra vez daqui a pouco.";
        send({ t: "err", v: msg });
      }
      controller.close();
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
