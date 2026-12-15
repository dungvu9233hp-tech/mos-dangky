import { expect, test } from "@playwright/test";
import { login, sql } from "./helpers";

test("mọi trang quản trị hiển thị không lỗi (super admin)", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/img\.vietqr|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await login(page, "admin@hust.edu.vn", "Chủ nhiệm CLB", "/admin");
  const [s] = await sql`select id from sessions where status = 'open' order by starts_at limit 1`;
  const [r] = await sql`select id from registrations order by created_at desc limit 1`;
  const routes = [
    "/admin", "/admin/ca-thi", "/admin/ca-thi?scope=all", `/admin/ca-thi/${s.id}`, `/admin/ca-thi/${s.id}/sua`, "/admin/ca-thi/moi",
    `/admin/ca-thi/moi?from=${s.id}`, "/admin/dang-ky", "/admin/dang-ky?status=", `/admin/dang-ky/${r.id}`, "/admin/dang-ky/moi",
    "/admin/thanh-toan", "/admin/cho", "/admin/check-in", "/admin/danh-muc", "/admin/nhat-ky", "/admin/cau-hinh", "/admin/tai-khoan",
  ];
  for (const path of routes) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator(".animate-pulse")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText("Có lỗi xảy ra")).toHaveCount(0);
    const name = path.replace(/[/?=&]+/g, "_").replace(/[0-9a-f-]{36}/g, "id");
    await page.screenshot({ path: `test-results/shots/admin${name}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});

test("trang thí sinh trên điện thoại", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", baseURL: "http://localhost:3100" });
  const page = await ctx.newPage();
  const [r] = await sql`select r.id, p.email from registrations r join profiles p on p.id = r.user_id where r.status = 'held' order by r.created_at desc limit 1`;
  if (r) {
    await login(page, r.email, "x", `/dang-ky-cua-toi/${r.id}`);
    await expect(page.locator(".animate-pulse")).toHaveCount(0);
    await page.screenshot({ path: "test-results/shots/m-giu-cho.png", fullPage: true });
  }
  const [s] = await sql`select id from sessions where status = 'open' order by starts_at limit 1`;
  await page.goto(`/dang-ky/${s.id}`);
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
  await page.screenshot({ path: "test-results/shots/m-dang-ky.png", fullPage: true });
  await page.goto("/ho-so");
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
  await page.screenshot({ path: "test-results/shots/m-ho-so.png", fullPage: true });
  await ctx.close();
});
