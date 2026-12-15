import { expect, type Page } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import postgres from "postgres";

export const sql = postgres(process.env.E2E_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/mos", { max: 3, onnotice: () => {} });

let n = 0;
export function uniqueEmail(prefix = "sv") {
  return `${prefix}.${Date.now().toString(36)}${n++}@sis.hust.edu.vn`;
}

export async function login(page: Page, email: string, name = "Nguyễn Văn Test", next = "/") {
  await page.goto(`/dang-nhap?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email trường").fill(email);
  await page.getByLabel("Họ tên").fill(name);
  await page.getByRole("button", { name: "Đăng nhập (dev)" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/dang-nhap"));
}

export async function logout(page: Page) {
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
}

let cccd = 0;
export async function fillProfile(page: Page, opts: { name?: string } = {}) {
  await page.goto("/ho-so");
  await page.getByLabel("Họ và tên").fill(opts.name ?? "Nguyễn Văn Test");
  await page.getByLabel("Ngày sinh").fill("2004-05-06");
  await page.getByLabel("Giới tính").selectOption("male");
  const id = String(10 ** 11 + Date.now() % 10 ** 9 * 100 + cccd++).slice(0, 12).padStart(12, "0");
  await page.getByLabel("Số CCCD/Hộ chiếu").fill(id);
  await page.getByLabel("Số điện thoại").fill("0912345678");
  await page.getByLabel("MSSV").fill("20225" + String(100 + cccd));
  await page.getByLabel(/Tôi đồng ý/).check();
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText("Đã lưu hồ sơ")).toBeVisible();
}

export async function makeRole(email: string, role: string) {
  await sql`update profiles set role = ${role} where email = ${email}`;
}

export function outbox(): { to: string; subject: string; text: string }[] {
  const f = ".data/outbox.jsonl";
  if (!existsSync(f)) return [];
  return readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
