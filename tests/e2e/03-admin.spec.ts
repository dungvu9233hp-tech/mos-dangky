import { expect, test, type Browser, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { fillProfile, login, makeRole, outbox, sql, uniqueEmail } from "./helpers";

const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082",
  "hex",
);
const ADMIN = "admin@hust.edu.vn"; // bootstrap super admin trong seed

test.describe.configure({ mode: "serial" });

async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", baseURL: "http://localhost:3100" });
  return ctx.newPage();
}

async function sessionAt(hhmm: string, code: string) {
  const [r] = await sql`
    select s.id from sessions s join session_subjects ss on ss.session_id = s.id join subjects sj on sj.id = ss.subject_id
    where sj.code = ${code} and to_char(s.starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') = ${hhmm}
    order by s.starts_at limit 1`;
  return r.id as string;
}

/** Thí sinh mới giữ chỗ và (tùy chọn) gửi biên lai. Trả về id đăng ký. */
async function candidateRegisters(browser: Browser, sessionId: string, subject: string, receipt = true, name = "Phạm Minh Anh") {
  const p = await newPage(browser);
  const email = uniqueEmail();
  await login(p, email, name);
  await fillProfile(p, { name });
  await p.goto(`/dang-ky/${sessionId}`);
  await p.getByRole("radio", { name: new RegExp(subject) }).check();
  await p.getByLabel(/hệ thống không hỗ trợ đổi ca/).check();
  await p.getByRole("button", { name: /Giữ chỗ/ }).click();
  await p.waitForURL(/\/dang-ky-cua-toi\/[0-9a-f-]{36}$/);
  const id = p.url().split("/").pop()!;
  if (receipt) {
    await p.getByLabel("Ảnh biên lai").setInputFiles({ name: "bl.png", mimeType: "image/png", buffer: PNG });
    await p.getByRole("button", { name: "Gửi biên lai" }).click();
    await expect(p.getByText("Đã nhận biên lai")).toBeVisible();
  }
  await p.context().close();
  return { id, email };
}

test("thí sinh thường không vào được trang quản trị", async ({ page }) => {
  await login(page, uniqueEmail());
  await page.goto("/admin");
  await expect(page.getByText("Bạn không có quyền truy cập trang này")).toBeVisible();
  await expect(page.getByRole("link", { name: "Quản trị" })).toHaveCount(0);
  const res = await page.request.get("/api/export?session=" + (await sessionAt("08:00", "WORD-365")));
  expect(res.status()).toBe(403);
});

test("điều chỉnh slot tại chỗ: +1, hoàn tác, chặn giảm dưới số đang chiếm, nhật ký", async ({ page, browser }) => {
  const sid = await sessionAt("14:00", "EXCEL-365"); // ca 2 slot
  await sql`update registrations set status = 'cancelled' where session_id = ${sid}`; // dọn dữ liệu test trước
  await candidateRegisters(browser, sid, "Excel 365 Apps", false);

  await login(page, ADMIN, "Chủ nhiệm CLB", "/admin/ca-thi");
  const row = page.locator(`tr[data-session-id="${sid}"]`);
  const input = row.getByLabel("Tổng slot");
  await expect(input).toHaveValue("2");
  await page.screenshot({ path: "test-results/shots/admin-ca-thi.png", fullPage: true });

  await row.getByRole("button", { name: "Tăng 1 slot" }).click();
  await expect(row.getByText("Đã lưu 2 → 3")).toBeVisible();
  await expect(input).toHaveValue("3");
  expect((await sql`select capacity from sessions where id = ${sid}`)[0].capacity).toBe(3);

  // thí sinh thấy ngay khi tải lại lịch thi
  const pub = await newPage(browser);
  await pub.goto("/lich-thi");
  await expect(pub.locator(`tr[data-session-id="${sid}"]`)).toContainText("2 / 3 chỗ");

  await row.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(row.getByText("Đã lưu 3 → 2")).toBeVisible();
  expect((await sql`select capacity from sessions where id = ${sid}`)[0].capacity).toBe(2);

  await input.fill("0");
  await input.press("Enter");
  await expect(row.getByText("Không thể giảm số slot xuống dưới số chỗ đang có người giữ")).toBeVisible();
  await expect(input).toHaveValue("2");

  // admin khác vừa sửa: version cũ bị từ chối
  await sql`update sessions set capacity = 7, version = version + 1 where id = ${sid}`;
  await row.getByRole("button", { name: "Tăng 5 slot" }).click();
  await expect(row.getByText("vừa được người khác thay đổi")).toBeVisible();
  await expect(input).toHaveValue("7");

  await page.goto("/admin/nhat-ky?action=session.capacity");
  await expect(page.getByTestId("audit-table")).toContainText("2 → 3");
  await expect(page.getByTestId("audit-table")).toContainText("Chủ nhiệm CLB");
  await pub.context().close();
});

test("chỉnh slot hàng loạt: xem trước rồi áp dụng", async ({ page }) => {
  await login(page, ADMIN, "Chủ nhiệm CLB", "/admin/ca-thi");
  const a = await sessionAt("08:00", "WORD-365");
  const b = await sessionAt("09:30", "WORD-365");
  const before = await sql`select id, capacity from sessions where id in (${a}, ${b})`;
  await page.locator(`tr[data-session-id="${a}"]`).getByLabel("Chọn ca").check();
  await page.locator(`tr[data-session-id="${b}"]`).getByLabel("Chọn ca").check();
  const panel = page.getByTestId("bulk-panel");
  await panel.getByLabel("Giá trị").fill("4");
  await panel.getByRole("button", { name: "Xem trước" }).click();
  await expect(panel.locator("li")).toHaveCount(2);
  await panel.getByRole("button", { name: "Áp dụng" }).click();
  await expect(page.getByText("Đã cập nhật 2 ca thi")).toBeVisible();
  const after = await sql`select id, capacity from sessions where id in (${a}, ${b})`;
  for (const r of after) expect(r.capacity).toBe(before.find((x) => x.id === r.id)!.capacity + 4);
});

test("tạo ca thi mới, mở đăng ký, hiện trên lịch thi", async ({ page }) => {
  await login(page, ADMIN, "Chủ nhiệm CLB", "/admin/ca-thi/moi");
  const d = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  await page.getByLabel("Excel 365 Apps (Specialist)").check();
  await page.getByLabel("Ngày thi").fill(d);
  await page.getByLabel("Giờ bắt đầu").fill("13:30");
  await page.getByLabel("Phòng thi").selectOption({ label: "P.302 · D9 (tối đa 40)" });
  await page.getByLabel("Số slot").fill("45");
  await page.getByRole("button", { name: "Tạo ca thi (nháp)" }).click();
  // super admin được vượt sức chứa phòng (40)
  await expect(page.getByText("Đã lưu ca thi.")).toBeVisible();
  await expect(page.getByText("Nháp", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mở đăng ký" }).click();
  await expect(page.getByText("Đang mở", { exact: true })).toBeVisible();
  const sid = page.url().split("/").pop()!.split("?")[0];
  const [s] = await sql`select capacity, status, to_char(reg_closes_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') as closes,
                        to_char(starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as t from sessions where id = ${sid}`;
  expect(s).toMatchObject({ capacity: 45, status: "open", t: "13:30" });
  const closeExpected = new Date(Date.parse(d) - 3 * 864e5).toISOString().slice(0, 10) + " 23:59";
  expect(s.closes).toBe(closeExpected);
  await page.goto("/lich-thi");
  await expect(page.locator(`tr[data-session-id="${sid}"]`)).toBeVisible();
});

test("duyệt biên lai, từ chối có lý do, thí sinh nhận email", async ({ page, browser }) => {
  const sid = await sessionAt("08:00", "PPT-365");
  const ok = await candidateRegisters(browser, sid, "PowerPoint 365 Apps", true, "Đỗ Thu Trang");
  const bad = await candidateRegisters(browser, await sessionAt("09:30", "PPT-365"), "PowerPoint 365 Apps", true, "Vũ Hải Nam");

  await login(page, ADMIN, "Chủ nhiệm CLB", "/admin/thanh-toan");
  const queue = page.getByTestId("payment-queue");
  const itemOk = queue.locator("li", { hasText: "Đỗ Thu Trang" });
  await expect(itemOk).toBeVisible();
  const img = itemOk.getByRole("img", { name: /Biên lai/ });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1); // ảnh tải được qua route có kiểm quyền
  await page.screenshot({ path: "test-results/shots/admin-thanh-toan.png", fullPage: true });
  await itemOk.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã xác nhận thanh toán." })).toBeVisible(); // toast
  await expect(itemOk).toHaveCount(0); // rời khỏi hàng chờ

  const itemBad = queue.locator("li", { hasText: "Vũ Hải Nam" });
  await itemBad.getByRole("textbox").fill("Số tiền chưa đúng");
  await itemBad.getByRole("button", { name: "Từ chối" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã từ chối." })).toBeVisible();

  expect((await sql`select status from registrations where id = ${ok.id}`)[0].status).toBe("confirmed");
  expect((await sql`select status, cancel_reason from registrations where id = ${bad.id}`)[0]).toMatchObject({
    status: "rejected", cancel_reason: "Số tiền chưa đúng",
  });
  await expect.poll(() => outbox().filter((m) => m.to === ok.email).map((m) => m.subject).join("|")).toContain("Đăng ký đã được xác nhận");
  await expect.poll(() => outbox().filter((m) => m.to === bad.email).map((m) => m.text).join("|")).toContain("Số tiền chưa đúng");
});

test("chốt danh sách: chặn khi còn chờ duyệt, sau khi chốt bị khóa, xuất Excel đúng", async ({ page, browser }) => {
  const sid = await sessionAt("08:00", "EXCEL-E-365");
  const r1 = await candidateRegisters(browser, sid, "Excel Expert 365 Apps", true, "Hoàng Gia Bảo");
  await login(page, ADMIN, "Chủ nhiệm CLB", `/admin/ca-thi/${sid}`);
  await page.getByRole("button", { name: "Chốt danh sách" }).click();
  await expect(page.getByText("Còn đăng ký đang giữ chỗ hoặc chờ duyệt")).toBeVisible();

  await page.goto(`/admin/dang-ky/${r1.id}`);
  await page.getByRole("button", { name: "Xác nhận đã thanh toán" }).click();
  await expect(page.getByText("Đã xác nhận thanh toán.")).toBeVisible();

  await page.goto(`/admin/ca-thi/${sid}`);
  await page.getByRole("button", { name: "Chốt danh sách" }).click();
  await expect(page.getByText("Đã chốt", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Tổng slot")).toHaveCount(0); // ô slot bị khóa
  await expect(page.getByRole("button", { name: "Mở khóa" })).toBeVisible(); // super admin

  const dl = page.waitForEvent("download");
  await page.getByRole("link", { name: "Xuất Excel (đã xác nhận)" }).click();
  const file = await (await dl).path();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file!);
  const ws = wb.getWorksheet("Danh sách")!;
  const header = (ws.getRow(4).values as string[]).slice(1);
  const row = ws.getRow(5);
  const cell = (h: string) => row.getCell(header.indexOf(h) + 1).value;
  expect(cell("Họ và tên")).toBe("Hoàng Gia Bảo");
  expect(String(cell("Số CCCD/Hộ chiếu"))).toMatch(/^\d{12}$/);
  expect(cell("Ngày sinh")).toBe("06/05/2004");

  // thí sinh thấy thông báo đã chốt; admin không hủy được
  await page.goto(`/admin/dang-ky/${r1.id}`);
  await expect(page.getByText("Ca thi đã chốt danh sách – không thể thay đổi đăng ký.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hủy đăng ký" })).toHaveCount(0);
});

test("check-in bằng mã đăng ký (cộng tác viên)", async ({ page }) => {
  const [r] = await sql`select r.id, r.code, r.session_id, p.full_name from registrations r join profiles p on p.id = r.user_id
                        where r.status = 'confirmed' order by r.confirmed_at desc limit 1`;
  const staff = uniqueEmail("ctv");
  await login(page, staff, "Cộng tác viên");
  await makeRole(staff, "staff");
  await page.goto(`/admin/check-in?session=${r.session_id}`);
  await expect(page.getByRole("link", { name: "Ca thi & Slot" })).toHaveCount(0); // staff không có mục này
  await page.getByLabel("Mã đăng ký").fill(r.code.toLowerCase());
  await page.getByRole("button", { name: "Điểm danh" }).click();
  await expect(page.getByText(`✓ ${r.full_name} (${r.code})`)).toBeVisible();
  await expect(page.getByTestId("checkin-list").locator("li", { hasText: r.code }).getByText("Có mặt").first()).toBeVisible();
  expect((await sql`select attendance from registrations where id = ${r.id}`)[0].attendance).toBe("present");
  await page.getByLabel("Mã đăng ký").fill("ZZZZZZ");
  await page.getByRole("button", { name: "Điểm danh" }).click();
  await expect(page.getByText("Không tìm thấy đăng ký với mã này.")).toBeVisible();
  const res = await page.request.get(`/admin/ca-thi`);
  expect(await res.text()).toContain("Bạn không có quyền truy cập trang này");
});

test("cấu hình thông báo & tài khoản quản trị", async ({ page }) => {
  await login(page, ADMIN, "Chủ nhiệm CLB", "/admin/cau-hinh");
  const card = page.locator("section", { hasText: "Thông báo trang chủ" });
  await card.getByLabel("Nội dung thông báo").fill("Lịch thi đợt 2 đã có!");
  await card.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Đã lưu cấu hình.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Lịch thi đợt 2 đã có!")).toBeVisible();

  const someone = uniqueEmail("bcn");
  const p2 = await page.context().browser()!.newPage({ baseURL: "http://localhost:3100" } as never);
  await login(p2, someone, "Thành viên BCN");
  await p2.close();
  await page.goto("/admin/tai-khoan");
  await page.getByLabel("Email").fill(someone);
  await page.getByLabel("Vai trò").selectOption("admin");
  await page.getByRole("button", { name: "Cập nhật quyền" }).click();
  await expect(page.getByText("Đã cập nhật quyền.")).toBeVisible();
  await expect(page.locator("table")).toContainText(someone);
  await page.getByLabel("Email").fill(ADMIN);
  await page.getByLabel("Vai trò").selectOption("candidate");
  await page.getByRole("button", { name: "Cập nhật quyền" }).click();
  await expect(page.getByText("Phải còn ít nhất một quản trị cấp cao.")).toBeVisible();
});
