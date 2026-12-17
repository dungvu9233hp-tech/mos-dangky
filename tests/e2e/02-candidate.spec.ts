import { statSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { fillProfile, login, logout, outbox, sql, uniqueEmail } from "./helpers";

// PNG 1x1 hợp lệ
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082",
  "hex",
);

/** PNG RGB w×h có nhiễu (khó nén) – mô phỏng ảnh chụp biên lai dung lượng lớn. */
function noisyPng(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let seed = 12345;
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let i = 1; i <= w * 3; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      raw[row + i] = ((i * 7 + y * 3) & 0xff) ^ (seed >> 16) & 0x3f;
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function sessionIdBy(startHourVN: string, subjectCode: string): Promise<string> {
  const [r] = await sql`
    select s.id from sessions s join session_subjects ss on ss.session_id = s.id join subjects sj on sj.id = ss.subject_id
    where sj.code = ${subjectCode} and to_char(s.starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') = ${startHourVN}
      and s.status = 'open' order by s.starts_at limit 1`;
  return r.id;
}

async function register(page: Page, sessionId: string, subjectName: string) {
  await page.goto(`/dang-ky/${sessionId}`);
  await page.getByRole("radio", { name: new RegExp(subjectName) }).check();
  await page.getByLabel(/hệ thống không hỗ trợ đổi ca/).check();
  await page.getByRole("button", { name: /Giữ chỗ/ }).click();
  await page.waitForURL(/\/dang-ky-cua-toi\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

test.describe.configure({ mode: "serial" });

test("hồ sơ: bắt lỗi rồi lưu được; đăng ký yêu cầu hồ sơ đầy đủ", async ({ page }) => {
  const email = uniqueEmail();
  await login(page, email, "Lê Thị Hoa");
  const sid = await sessionIdBy("08:00", "WORD-365");
  await page.goto(`/dang-ky/${sid}`);
  await expect(page.getByText("Bạn cần hoàn thiện hồ sơ trước")).toBeVisible();

  await page.goto("/ho-so");
  await expect(page.locator("#full_name")).toHaveValue("Lê Thị Hoa"); // lấy từ tài khoản
  await page.locator("#id_number").fill("123");
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText("CCCD gồm đúng 12 chữ số")).toBeVisible();
  await expect(page.getByText("Bạn cần đồng ý để tiếp tục")).toBeVisible();
  await expect(page.locator("#id_number")).toHaveValue("123"); // không mất dữ liệu đã nhập
  await expect(page.locator("#full_name")).toHaveValue("Lê Thị Hoa");
  await page.screenshot({ path: "test-results/shots/ho-so-loi.png", fullPage: true });
  await fillProfile(page, { name: "Lê Thị Hoa" });
});

test("giữ chỗ → chuyển khoản → gửi biên lai → khóa hồ sơ", async ({ page }) => {
  const email = uniqueEmail();
  await login(page, email);
  await fillProfile(page);
  const sid = await sessionIdBy("08:00", "EXCEL-365");
  const regId = await register(page, sid, "Excel 365 Apps");

  await expect(page.getByText("Đang giữ chỗ cho bạn")).toBeVisible();
  await expect(page.getByTestId("countdown")).toHaveText(/1[45]:\d\d/);
  const [reg] = await sql`select code, status from registrations where id = ${regId}`;
  expect(reg.status).toBe("held");
  await expect(page.getByText(`MOS ${reg.code}`).first()).toBeVisible();
  const qr = page.getByRole("img", { name: /Mã VietQR/ });
  await expect(qr).toHaveAttribute("src", new RegExp(`addInfo=MOS\\+${reg.code}`));
  await page.screenshot({ path: "test-results/shots/giu-cho.png", fullPage: true });

  // email giữ chỗ được gửi qua outbox (sau phản hồi)
  await expect.poll(() => outbox().filter((m) => m.to === email).map((m) => m.subject)).toContainEqual(
    expect.stringContaining(`Đã giữ chỗ – mã ${reg.code}`),
  );

  await page.getByLabel("Ảnh biên lai").setInputFiles({ name: "bienlai.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Gửi biên lai" }).click();
  await expect(page.getByText("Đã nhận biên lai – chờ CLB xác nhận")).toBeVisible();
  const [after] = await sql`select status from registrations where id = ${regId}`;
  expect(after.status).toBe("pending_review");

  await page.goto("/ho-so");
  await expect(page.locator("#full_name")).toHaveAttribute("readonly", "");
  await expect(page.getByText("đã khóa vì bạn có đăng ký đang chờ duyệt")).toBeVisible();

  // không đăng ký trùng môn ở ca khác
  const other = await sessionIdBy("09:30", "EXCEL-365");
  await page.goto(`/dang-ky/${other}`);
  await expect(page.getByRole("radio", { name: /Excel 365 Apps/ })).toBeDisabled();
  await expect(page.getByText("Bạn đã có đăng ký môn này")).toBeVisible();
});

test("tệp biên lai giả mạo bị từ chối", async ({ page }) => {
  await login(page, uniqueEmail());
  await fillProfile(page);
  const sid = await sessionIdBy("09:30", "PPT-365");
  await register(page, sid, "PowerPoint 365 Apps");
  await page.getByLabel("Ảnh biên lai").setInputFiles({ name: "virus.png", mimeType: "image/png", buffer: Buffer.from("MZ not an image") });
  await page.getByRole("button", { name: "Gửi biên lai" }).click();
  await expect(page.getByText("Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc PDF.")).toBeVisible();
});

test("ảnh biên lai lớn (> 5 MB) được tự nén trên trình duyệt rồi mới gửi", async ({ page }) => {
  const big = noisyPng(3000, 2400);
  expect(big.length).toBeGreaterThan(5 * 1024 * 1024); // bản gốc vượt giới hạn 5 MB của server
  await login(page, uniqueEmail());
  await fillProfile(page);
  const sid = await sessionIdBy("09:30", "PPT-365");
  const regId = await register(page, sid, "PowerPoint 365 Apps");
  await page.getByLabel("Ảnh biên lai").setInputFiles({ name: "IMG_2041.PNG", mimeType: "image/png", buffer: big });
  await expect(page.getByTestId("receipt-compressed")).toContainText(/Đã nén .*MB → .*(KB|MB)/);
  await page.getByRole("button", { name: "Gửi biên lai" }).click();
  await expect(page.getByText("Đã nhận biên lai – chờ CLB xác nhận")).toBeVisible();
  const [pay] = await sql`select receipt_path from payments where registration_id = ${regId}`;
  expect(pay.receipt_path).toMatch(/\.jpg$/);
  const size = statSync(`.data/uploads/${pay.receipt_path}`).size;
  expect(size).toBeLessThan(big.length / 4);
  expect(size).toBeLessThan(5 * 1024 * 1024);
});

test("tự hủy khi đang giữ chỗ trả slot ngay", async ({ page }) => {
  await login(page, uniqueEmail());
  await fillProfile(page);
  const sid = await sessionIdBy("09:30", "WORD-365");
  const [before] = await sql`select seats_taken from sessions where id = ${sid}`;
  const regId = await register(page, sid, "Word 365 Apps");
  await page.getByRole("button", { name: "Hủy đăng ký" }).click();
  await page.getByRole("button", { name: "Xác nhận hủy" }).click();
  await expect(page.getByText("Lý do: Thí sinh tự hủy")).toBeVisible();
  const [s] = await sql`select seats_taken from sessions where id = ${sid}`;
  expect(s.seats_taken).toBe(before.seats_taken);
  const [r] = await sql`select status from registrations where id = ${regId}`;
  expect(r.status).toBe("cancelled");
});

test("hết chỗ → danh sách chờ → có người hủy thì được giữ chỗ", async ({ browser }) => {
  const sid = await sessionIdBy("14:00", "EXCEL-365"); // ca 2 slot
  const users = [uniqueEmail("a"), uniqueEmail("b"), uniqueEmail("c")];
  const pages: Page[] = [];
  for (const email of users) {
    const ctx = await browser.newContext({ locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", baseURL: "http://localhost:3100" });
    const p = await ctx.newPage();
    await login(p, email);
    await fillProfile(p);
    pages.push(p);
  }
  const [pa, pb, pc] = pages;
  const regA = await register(pa, sid, "Excel 365 Apps");
  await register(pb, sid, "Excel 365 Apps");

  await pc.goto("/lich-thi");
  const row = pc.locator(`tr[data-session-id="${sid}"]`);
  await expect(row.getByText("Hết chỗ")).toBeVisible();
  await row.getByRole("link", { name: "Vào danh sách chờ" }).click();
  await pc.getByRole("button", { name: "Vào danh sách chờ" }).click();
  await expect(pc.getByText("Bạn đã vào danh sách chờ")).toBeVisible();
  await expect(pc.getByText("vị trí thứ 1")).toBeVisible();

  // A hủy → C được giữ chỗ tự động
  await pa.goto(`/dang-ky-cua-toi/${regA}`);
  await pa.getByRole("button", { name: "Hủy đăng ký" }).click();
  await pa.getByRole("button", { name: "Xác nhận hủy" }).click();
  await expect(pa.getByText("Lý do: Thí sinh tự hủy")).toBeVisible();

  await pc.goto("/dang-ky-cua-toi");
  await expect(pc.getByTestId("my-registrations").getByText("Đang giữ chỗ")).toBeVisible();
  await expect.poll(() => outbox().filter((m) => m.to === users[2]).map((m) => m.subject).join("|")).toContain(
    "Có chỗ từ danh sách chờ",
  );
  for (const p of pages) await p.context().close();
});

test("phiếu dự thi chỉ tải được khi đã xác nhận và chỉ chủ đăng ký", async ({ page, request }) => {
  const email = uniqueEmail();
  await login(page, email);
  await fillProfile(page);
  const sid = await sessionIdBy("08:00", "PPT-365");
  const regId = await register(page, sid, "PowerPoint 365 Apps");
  let res = await page.request.get(`/api/registrations/${regId}/ticket`);
  expect(res.status()).toBe(409);

  // admin xác nhận (gọi hàm SQL với quyền admin)
  const [adm] = await sql`select id, email from profiles where role in ('admin','super_admin') limit 1`.catch(() => []);
  const admin = adm ?? (await (async () => {
    const id = crypto.randomUUID();
    const em = uniqueEmail("admin");
    await sql`insert into auth.users (id, email) values (${id}, ${em})`;
    await sql`insert into profiles (id, email, role) values (${id}, ${em}, 'admin')`;
    return { id, email: em };
  })());
  await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: admin.id, email: admin.email })}, true)`;
    await tx.unsafe("set local role authenticated");
    await tx`select admin_review_payment(${regId}, true, null)`;
  });

  await page.reload();
  await expect(page.getByText("Đăng ký đã được xác nhận")).toBeVisible();
  res = await page.request.get(`/api/registrations/${regId}/ticket`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect((await res.body()).subarray(0, 4).toString()).toBe("%PDF");

  await logout(page);
  await login(page, uniqueEmail("x"));
  res = await page.request.get(`/api/registrations/${regId}/ticket`);
  expect(res.status()).toBe(404);
  expect((await request.get(`/api/registrations/${regId}/ticket`)).status()).toBe(401);
});
