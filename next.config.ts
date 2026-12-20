import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: import.meta.dirname },
  devIndicators: false,
  // Native/ONNX deps must stay out of the server bundle.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "pg"],
  experimental: {
    serverActions: { bodySizeLimit: "45mb" },
    proxyClientMaxBodySize: "45mb",
  },
};

export default nextConfig;
