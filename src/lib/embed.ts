import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

// Local multilingual embeddings (384d). e5 models expect "query: " / "passage: " prefixes.
const MODEL = "Xenova/multilingual-e5-small";

const g = globalThis as unknown as { extractor?: Promise<FeatureExtractionPipeline> };

function extractor() {
  g.extractor ??= pipeline("feature-extraction", MODEL, { dtype: "q8" }) as Promise<FeatureExtractionPipeline>;
  return g.extractor;
}

/** Loads the model in the background (~0.6 s) so the first Tutor question after a server start doesn't pay for it. */
export function warmEmbeddings() {
  extractor().catch((e) => console.error("warmEmbeddings", e));
}

async function embed(texts: string[]): Promise<number[][]> {
  const fx = await extractor();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const tensor = await fx(texts.slice(i, i + 16), { pooling: "mean", normalize: true });
    out.push(...(tensor.tolist() as number[][]));
  }
  return out;
}

export const embedPassages = (texts: string[]) => embed(texts.map((t) => `passage: ${t}`));
export const embedQuery = async (text: string) => (await embed([`query: ${text}`]))[0];
