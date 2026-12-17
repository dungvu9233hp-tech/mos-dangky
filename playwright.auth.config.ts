import { defineConfig, devices } from "@playwright/test";

/** Kiểm thử đăng nhập Supabase (mã email) với máy chủ Auth giả lập. Chạy: npx playwright test -c playwright.auth.config.ts */
const PORT = 3300;
const AUTH = "http://127.0.0.1:54400";

export default defineConfig({
  testDir: "tests/e2e-auth",
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "auth", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" } } },
  ],
  webServer: [
    { command: "node tests/e2e-auth/mock-gotrue.mjs", url: `${AUTH}/auth/v1/.well-known/jwks.json`, reuseExistingServer: false },
    {
      // build riêng (thư mục .next-auth) vì NEXT_PUBLIC_* được gắn cứng vào mã trình duyệt lúc build
      command: `npx next build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/availability`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        NEXT_DIST_DIR: ".next-auth",
        APP_URL: `http://localhost:${PORT}`,
        AUTH_MODE: "supabase",
        LOGIN_METHODS: "password,email,microsoft",
        NEXT_PUBLIC_SUPABASE_URL: AUTH,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "mock-anon-key",
        SUPABASE_SERVICE_ROLE_KEY: "mock-service-key",
        STORAGE_DRIVER: "local",
      },
    },
  ],
});
