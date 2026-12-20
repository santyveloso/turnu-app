// Downloads the embeddings model during the build, so the first request after a deploy doesn't wait for it.
import { pipeline } from "@huggingface/transformers";

await pipeline("feature-extraction", "Xenova/multilingual-e5-small", { dtype: "q8" });
console.log("modelo de embeddings pronto");
