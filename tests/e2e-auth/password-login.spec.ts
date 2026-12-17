import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres("postgres://postgres@127.0.0.1:54329/mos", { max: 2, onnotice: () => {} });
const PW = "MatKhau2026";
let n = 0;
const email = (p = "pw") => `${p}.${Date.now().toString(36)}${n++}@sis.hust.edu.vn`;

async function ctx(browser: Browser, ip = "10.0.0.1"): Promise<Page> {
  const c = await browser.newContext({
    baseURL: "http://localhost:3300", locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh",
    extraHTTPHeaders: { "x-forwarded-for": ip },
  });
  return c.newPage();
}

async function signup(page: Page, addr: string, pw = PW, next = "/") {
  await page.goto(`/dang-nhap?next=${encodeURIComponent(next)}`);
  await page.getByRole("tab", { name: "Tạo tài khoản" }).click();
  await page.locator("#pw-email").fill(addr);
  await page.locator("#pw-password").fill(pw);
  await page.locator("#pw-password2").fill(pw);
  await page.locator("form:has(#pw-email)").getByRole("button").click();
}

/** Chờ đăng nhập xong (rời trang đăng nhập). */
async function signedIn(page: Page) {
  await page.waitForURL((u) => !u.pathname.startsWith("/dang-nhap"));
  await expect(page.getByRole("button", { name: "Đăng xuất" })).toBeVisible();
}

async function login(page: Page, addr: string, pw = PW, next = "/") {
  await page.goto(`/dang-nhap?next=${encodeURIComponent(next)}`);
  await page.locator("#pw-email").fill(addr);
  await page.locator("#pw-password").fill(pw);
  await page.locator("form:has(#pw-email)").getByRole("button").click();
}

test.afterAll(async () => sql.end({ timeout: 2 }));

test("tạo tài khoản: chặn email ngoài trường, mật khẩu ngắn, nhập lại sai; thành công vào hồ sơ và lưu IP", async ({ browser }) => {
  const page = await ctx(browser, "203.0.113.7");
  await signup(page, "abc@gmail.com");
  await expect(page.getByText("chỉ dành cho sinh viên Đại học Bách khoa Hà Nội")).toBeVisible();
  await signup(page, email(), "123");
  await expect(page.getByText("Mật khẩu cần ít nhất 8 ký tự.")).toBeVisible();
  await page.goto("/dang-nhap");
  await page.getByRole("tab", { name: "Tạo tài khoản" }).click();
  await page.locator("#pw-email").fill(email());
  await page.locator("#pw-password").fill(PW);
  await page.locator("#pw-password2").fill(PW + "x");
  await page.locator("form:has(#pw-email)").getByRole("button").click();
  await expect(page.getByText("Hai lần nhập mật khẩu không khớp.")).toBeVisible();

  const addr = email();
  await signup(page, addr, PW, "/lich-thi");
  await page.waitForURL(/\/ho-so\?next=%2Flich-thi/);
  await expect(page.locator("#email")).toHaveValue(addr);
  await expect(page.getByRole("heading", { name: "Đổi mật khẩu" })).toBeVisible();
  const [p] = await sql`select created_ip, created_user_agent, last_login_at from profiles where email = ${addr}`;
  expect(p.created_ip).toBe("203.0.113.7");
  expect(p.created_user_agent).toContain("Chrome");
  await page.context().close();
});

test("đăng nhập sai/đúng mật khẩu, email đã có tài khoản, đăng xuất", async ({ browser }) => {
  const page = await ctx(browser);
  const addr = email();
  await signup(page, addr);
  await page.waitForURL(/\/ho-so/);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();

  await signup(page, addr);
  await expect(page.getByText("Email này đã có tài khoản")).toBeVisible();
  await login(page, addr, "SaiMatKhau1");
  await expect(page.getByText("Sai email hoặc mật khẩu.")).toBeVisible();
  await login(page, addr, PW, "/huong-dan");
  await page.waitForURL(/\/ho-so\?next=%2Fhuong-dan/); // hồ sơ chưa xong nên vẫn về hồ sơ
  await expect(page.getByRole("button", { name: "Đăng xuất" })).toBeVisible();
  await page.context().close();
});

test("admin cấp mật khẩu tạm; thí sinh đăng nhập bằng mật khẩu tạm rồi đổi mật khẩu", async ({ browser }) => {
  const student = await ctx(browser, "10.1.1.1");
  const addr = email("quen");
  await signup(student, addr);
  await student.waitForURL(/\/ho-so/);
  await student.context().close();

  const admin = await ctx(browser, "10.9.9.9");
  await signup(admin, "admin@hust.edu.vn", PW, "/admin/tai-khoan-thi-sinh");
  await signedIn(admin);
  await admin.goto(`/admin/tai-khoan-thi-sinh?q=${encodeURIComponent(addr)}`);
  await admin.getByRole("button", { name: "Cấp mật khẩu tạm" }).click();
  const temp = (await admin.getByTestId("temp-password").textContent())!.trim();
  expect(temp).toMatch(/^Mos-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/);
  await admin.screenshot({ path: "test-results/shots/admin-tai-khoan-thi-sinh.png", fullPage: true });
  const [log] = await sql`select a.action from audit_logs a join profiles p on p.id::text = a.entity_id where p.email = ${addr} and a.action = 'account.password_reset'`;
  expect(log).toBeTruthy();

  const s2 = await ctx(browser, "10.1.1.2");
  await login(s2, addr, PW);
  await expect(s2.getByText("Sai email hoặc mật khẩu.")).toBeVisible();
  await login(s2, addr, temp);
  await s2.waitForURL(/\/ho-so/);
  await s2.locator("#new_password").fill("MatKhauMoi2027");
  await s2.locator("#new_password2").fill("MatKhauMoi2027");
  await s2.locator("form:has(#new_password)").getByRole("button").click();
  await expect(s2.getByText("Đã đổi mật khẩu.")).toBeVisible();
  await s2.getByRole("button", { name: "Đăng xuất" }).click();
  await login(s2, addr, "MatKhauMoi2027");
  await s2.waitForURL(/\/ho-so/);
  await s2.context().close();
  await admin.context().close();
});

test("thu hồi tài khoản bị chiếm email: chủ thật tạo lại được; tài khoản nghi vấn theo IP", async ({ browser }) => {
  const victim = email("nannhan");
  // kẻ xấu tạo 3 tài khoản từ cùng một IP, trong đó có email của nạn nhân
  const bad = await ctx(browser, "198.51.100.66");
  for (const addr of [victim, email("x"), email("y")]) {
    await signup(bad, addr);
    await bad.waitForURL(/\/ho-so/);
    await bad.getByRole("button", { name: "Đăng xuất" }).click();
    await expect(bad.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
  }
  await bad.context().close();

  // nạn nhân không tạo được tài khoản
  const real = await ctx(browser, "10.2.2.2");
  await signup(real, victim);
  await expect(real.getByText("Email này đã có tài khoản")).toBeVisible();

  const admin = await ctx(browser, "10.9.9.9");
  await login(admin, "admin@hust.edu.vn", PW, "/admin/tai-khoan-thi-sinh");
  await signedIn(admin);
  await admin.goto("/admin/tai-khoan-thi-sinh");
  const group = admin.getByTestId("suspicious-list").locator("li", { hasText: "198.51.100.66" });
  await expect(group).toContainText("3 tài khoản");
  await expect(group).toContainText(victim);

  await admin.goto(`/admin/tai-khoan-thi-sinh?q=${encodeURIComponent(victim)}`);
  await admin.getByText("Thu hồi tài khoản (bị người khác dùng email)…").click();
  await admin.getByLabel("Lý do thu hồi").fill("Chủ email xuất trình thẻ SV");
  await admin.getByRole("button", { name: "Thu hồi tài khoản" }).click();
  await expect(admin.getByText("Đã thu hồi tài khoản.")).toBeVisible();
  expect(await sql`select 1 from profiles where email = ${victim}`).toHaveLength(0);

  await signup(real, victim, "MatKhauChuThat1");
  await real.waitForURL(/\/ho-so/);
  const [p] = await sql`select created_ip from profiles where email = ${victim}`;
  expect(p.created_ip).toBe("10.2.2.2");
  await real.context().close();
  await admin.context().close();
});
