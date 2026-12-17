import { expect, test, type Page } from "@playwright/test";

const AUTH = "http://127.0.0.1:54400";
let n = 0;
const email = () => `otp.${Date.now().toString(36)}${n++}@sis.hust.edu.vn`;

async function lastCode(addr: string) {
  const r = await fetch(`${AUTH}/__test/last-code?email=${encodeURIComponent(addr)}`);
  return (await r.json()) as { code: string; redirect_to: string };
}

async function openCodeLogin(page: Page, next = "/") {
  await page.goto(`/dang-nhap?next=${encodeURIComponent(next)}`);
  await page.getByText("Đăng nhập bằng mã gửi về email").click();
}

async function requestCode(page: Page, addr: string, next = "/") {
  await openCodeLogin(page, next);
  await page.locator("#login-email").fill(addr);
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await expect(page.getByText(`Đã gửi mã đăng nhập tới ${addr}`)).toBeVisible();
}

test("màn hình đăng nhập có mật khẩu, mã email và Microsoft", async ({ page }) => {
  await openCodeLogin(page);
  await expect(page.getByRole("tab", { name: "Tạo tài khoản" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gửi mã đăng nhập" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đăng nhập bằng Microsoft/ })).toBeVisible();
  await expect(page.getByText("Chế độ phát triển")).toHaveCount(0);
  await page.screenshot({ path: "test-results/shots/login-code.png", fullPage: true });
});

test("email ngoài trường không được gửi mã", async ({ page }) => {
  await openCodeLogin(page);
  await page.locator("#login-email").fill("someone@gmail.com");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await expect(page.getByText("chỉ dành cho sinh viên Đại học Bách khoa Hà Nội")).toBeVisible();
  expect((await fetch(`${AUTH}/__test/last-code?email=someone%40gmail.com`)).status).toBe(404);
});

test("nhập sai mã báo lỗi, nhập đúng thì vào hồ sơ; phiên đăng nhập còn khi tải lại; đăng xuất được", async ({ page }) => {
  const addr = email();
  await requestCode(page, addr, "/lich-thi");
  await page.getByLabel("Mã đăng nhập").fill("000000");
  await page.locator("form:has(#login-code)").getByRole("button").click();
  await expect(page.getByText("Mã không đúng hoặc đã hết hạn")).toBeVisible();

  const { code } = await lastCode(addr);
  await page.getByLabel("Mã đăng nhập").fill(code);
  await page.locator("form:has(#login-code)").getByRole("button").click();
  await page.waitForURL(/\/ho-so\?next=%2Flich-thi/); // lần đầu: hoàn thiện hồ sơ trước
  await expect(page.locator("#email")).toHaveValue(addr);
  await page.reload();
  await expect(page.getByRole("button", { name: "Đăng xuất" })).toBeVisible();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
});

test("bấm link trong email (PKCE) cũng đăng nhập được, quay về đúng trang", async ({ page }) => {
  const addr = email();
  await requestCode(page, addr, "/huong-dan");
  await page.goto(`${AUTH}/__test/magic-link?email=${encodeURIComponent(addr)}`);
  await page.waitForURL(/\/ho-so\?next=%2Fhuong-dan/);
  await expect(page.getByRole("button", { name: "Đăng xuất" })).toBeVisible();
});

test("quá giới hạn gửi email hiển thị thông báo dễ hiểu; gửi lại mã hoạt động", async ({ page }) => {
  await openCodeLogin(page);
  await page.locator("#login-email").fill("ratelimit.x@sis.hust.edu.vn");
  await page.getByRole("button", { name: "Gửi mã đăng nhập" }).click();
  await expect(page.getByText("Hệ thống đang gửi quá nhiều email")).toBeVisible();

  const addr = email();
  await requestCode(page, addr);
  const first = (await lastCode(addr)).code;
  await page.getByRole("button", { name: "Gửi lại mã" }).click();
  await expect.poll(async () => (await lastCode(addr)).code).not.toBe(first);
  await page.getByLabel("Mã đăng nhập").fill((await lastCode(addr)).code);
  await page.locator("form:has(#login-code)").getByRole("button").click();
  await page.waitForURL(/\/ho-so/);
});

test("email trong danh sách quản trị cấp cao vào được /admin", async ({ page }) => {
  await requestCode(page, "admin@hust.edu.vn", "/admin");
  await page.getByLabel("Mã đăng nhập").fill((await lastCode("admin@hust.edu.vn")).code);
  await page.locator("form:has(#login-code)").getByRole("button").click();
  await page.waitForURL(/\/ho-so|\/admin/);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Tổng quan" })).toBeVisible();
});
