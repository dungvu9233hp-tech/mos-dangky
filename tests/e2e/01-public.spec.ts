import { expect, test } from "@playwright/test";

test("trang chủ: thông báo, hero, ca thi đang mở", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Đăng ký thi chứng chỉ MOS" })).toBeVisible();
  await expect(page.getByText("Đợt thi tháng 01/2027 đang mở đăng ký")).toBeVisible();
  await expect(page.getByText("CLB Tin học Demo").first()).toBeVisible();
  await expect(page.getByText("Đăng ký thi MOS", { exact: true })).toBeVisible();
  await expect(page.getByTestId("session-table").locator("tbody tr")).toHaveCount(5);
  await page.screenshot({ path: "test-results/shots/home.png", fullPage: true });
});

test("lịch thi: không hiện ca nháp, lọc theo phiên bản và cấp độ", async ({ page }) => {
  await page.goto("/lich-thi");
  const rows = page.getByTestId("session-table").locator("tbody tr");
  await expect(rows).toHaveCount(5);
  await page.getByLabel("Phiên bản").selectOption("2016");
  await page.getByRole("button", { name: "Lọc" }).click();
  await expect(page).toHaveURL(/version=2016/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Word Expert 2016");
  await page.goto("/lich-thi?level=expert");
  await expect(rows).toHaveCount(2);
  await page.goto("/lich-thi");
  await page.screenshot({ path: "test-results/shots/lich-thi.png", fullPage: true });
});

test("hướng dẫn hiển thị nội dung mặc định", async ({ page }) => {
  await page.goto("/huong-dan");
  await expect(page.getByRole("heading", { name: "Quy trình đăng ký" })).toBeVisible();
  await expect(page.getByText("Hệ thống không hỗ trợ đổi ca.")).toBeVisible();
});

test("đăng nhập từ chối email ngoài trường", async ({ page }) => {
  await page.goto("/dang-nhap");
  await page.getByLabel("Email trường").fill("someone@gmail.com");
  await page.getByRole("button", { name: "Đăng nhập (dev)" }).click();
  await expect(page.getByText("chỉ dành cho sinh viên Đại học Bách khoa Hà Nội")).toBeVisible();
});

test("giao diện điện thoại", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3100/lich-thi");
  await expect(page.locator("ul li[data-session-id]")).toHaveCount(5);
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: "test-results/shots/lich-thi-mobile.png", fullPage: true });
  await ctx.close();
});
