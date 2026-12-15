import { expect, test } from "@playwright/test";
import { fillProfile, login, outbox, sql, uniqueEmail } from "./helpers";

test("webhook SePay: sai khóa bị chặn, đúng mã + đủ tiền thì tự xác nhận, gửi lại không trùng", async ({ page, request }) => {
  const email = uniqueEmail();
  await login(page, email, "Ngô Bảo Châu");
  await fillProfile(page, { name: "Ngô Bảo Châu" });
  const [s] = await sql`select s.id from sessions s join session_subjects ss on ss.session_id = s.id join subjects sj on sj.id = ss.subject_id
                        where sj.code = 'WORD-2016' and s.status = 'open' limit 1`;
  await page.goto(`/dang-ky/${s.id}`);
  await page.getByRole("radio", { name: /^Word 2016/ }).check();
  await page.getByLabel(/hệ thống không hỗ trợ đổi ca/).check();
  await page.getByRole("button", { name: /Giữ chỗ/ }).click();
  await page.waitForURL(/\/dang-ky-cua-toi\/[0-9a-f-]{36}$/);
  const regId = page.url().split("/").pop()!;
  const [r] = await sql`select code, fee from registrations where id = ${regId}`;

  const payload = {
    id: 92704 + Math.floor(Math.random() * 1e6), gateway: "Vietcombank", transactionDate: "2026-12-15 20:10:00",
    accountNumber: "0000000000", code: null, content: `NGO BAO CHAU chuyen tien MOS${r.code}`, transferType: "in",
    transferAmount: r.fee, accumulated: 1, subAccount: null, referenceCode: "FT123", description: "",
  };
  let res = await request.post("/api/webhooks/payment", { data: payload, headers: { Authorization: "Apikey wrong" } });
  expect(res.status()).toBe(401);

  res = await request.post("/api/webhooks/payment", { data: payload, headers: { Authorization: "Apikey test-webhook-key" } });
  expect(await res.json()).toEqual({ success: true, result: "confirmed" });
  res = await request.post("/api/webhooks/payment", { data: payload, headers: { Authorization: "Apikey test-webhook-key" } });
  expect(await res.json()).toEqual({ success: true, result: "duplicate" });

  await page.reload();
  await expect(page.getByText("Đăng ký đã được xác nhận")).toBeVisible();
  await expect.poll(() => outbox().filter((m) => m.to === email).map((m) => m.subject).join("|")).toContain("Đăng ký đã được xác nhận");

  res = await request.post("/api/webhooks/payment", {
    data: { ...payload, id: payload.id + 1, transferType: "out" },
    headers: { Authorization: "Apikey test-webhook-key" },
  });
  expect((await res.json()).result).toBe("ignored");
});

test("cron: cần CRON_SECRET; trả slot quá hạn và gửi email", async ({ request }) => {
  expect((await request.get("/api/cron/minute")).status()).toBe(401);
  expect((await request.get("/api/cron/daily", { headers: { Authorization: "Bearer nope" } })).status()).toBe(401);
  const [r] = await sql`select id from registrations where status = 'held' limit 1`;
  if (r) await sql`update registrations set hold_expires_at = now() - interval '1 minute' where id = ${r.id}`;
  const res = await request.get("/api/cron/minute", { headers: { Authorization: "Bearer test-cron-secret" } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.failed).toBe(0);
  if (r) {
    expect(body.expired).toBeGreaterThanOrEqual(1);
    expect((await sql`select status from registrations where id = ${r.id}`)[0].status).toBe("expired");
  }
  const daily = await request.get("/api/cron/daily", { headers: { Authorization: "Bearer test-cron-secret" } });
  expect(daily.status()).toBe(200);
  expect(await daily.json()).toMatchObject({ failed: 0 });
});
