import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    authInterrupts: true,
    serverActions: { bodySizeLimit: "6mb" }, // ảnh biên lai tối đa 5 MB
  },
  serverExternalPackages: ["@react-pdf/renderer", "exceljs"],
  outputFileTracingIncludes: {
    "/api/registrations/[id]/ticket": ["./src/assets/fonts/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
