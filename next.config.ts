import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cho phép build song song (vd. kiểm thử với Supabase Auth giả lập) mà không ghi đè bản build chính
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "6mb", // ảnh biên lai tối đa 5 MB
      // Demo trên GitHub Codespaces chạy sau proxy *.app.github.dev – chỉ bật khi build trong Codespaces
      ...(process.env.CODESPACES === "true" ? { allowedOrigins: ["*.app.github.dev", "localhost:3000"] } : {}),
    },
  },
  serverExternalPackages: ["@react-pdf/renderer", "exceljs"],
  outputFileTracingIncludes: {
    "/api/registrations/[id]/ticket": ["./src/assets/fonts/**/*"],
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        // biên lai do người dùng tải lên: không cho chạy script dù là PDF/HTML giả dạng
        source: "/api/receipts/:path*",
        headers: [{ key: "Content-Security-Policy", value: "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }],
      },
    ];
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
