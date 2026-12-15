import { afterAll, describe, expect, it } from "vitest";
import {
  asUser,
  createSession,
  createSubject,
  createUser,
  errorOf,
  reserve,
  session,
  sql,
} from "./helpers";

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe("hồ sơ", () => {
  it("từ chối email ngoài tên miền trường", async () => {
    const id = crypto.randomUUID();
    await sql`insert into auth.users (id, email) values (${id}, 'abc@gmail.com')`;
    const err = await errorOf(asUser({ id, email: "abc@gmail.com" }, (tx) => tx`select ensure_profile()`));
    expect(err).toBe("NOT_HUST");
  });

  it("tạo hồ sơ và tự cấp super admin theo bootstrap_super_admins", async () => {
    await sql`update settings set value = '["boss@hust.edu.vn"]' where key = 'bootstrap_super_admins'`;
    const u = await createUser({ email: "boss@hust.edu.vn", complete: false });
    const [p] = await sql`select role from profiles where id = ${u.id}`;
    expect(p.role).toBe("super_admin");
    await sql`update settings set value = '[]' where key = 'bootstrap_super_admins'`;
  });

  it("kiểm tra CCCD 12 số, SĐT, ngày sinh, trùng số giấy tờ", async () => {
    const u = await createUser({ complete: false });
    const upd = (data: object) =>
      asUser(u, (tx) => tx`select update_my_profile(${sql.json(data as never)})`);
    expect(await errorOf(upd({ id_number: "12345" }))).toBe("INVALID_INPUT");
    expect(await errorOf(upd({ phone: "12345" }))).toBe("INVALID_INPUT");
    expect(await errorOf(upd({ dob: "2024-01-01" }))).toBe("INVALID_DOB");
    expect(await errorOf(upd({ id_number: "001204000001", phone: "0912 345 678", consent: true }))).toBe("NO_ERROR");
    const [p] = await sql`select phone, consent_at from profiles where id = ${u.id}`;
    expect(p.phone).toBe("0912345678");
    expect(p.consent_at).not.toBeNull();

    const other = await createUser({ complete: false });
    const err = await errorOf(
      asUser(other, (tx) => tx`select update_my_profile(${sql.json({ id_number: "001204000001" })})`),
    );
    expect(err).toBe("ID_NUMBER_TAKEN");
  });

  it("khóa họ tên/giấy tờ khi đã có đăng ký chờ duyệt", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 5, subjects: [subj] });
    const u = await createUser();
    const r = await reserve(u, s, subj);
    await asUser(u, (tx) => tx`select submit_receipt(${r.id}, ${u.id + "/a.png"})`);
    const err = await errorOf(
      asUser(u, (tx) => tx`select update_my_profile(${sql.json({ full_name: "Tên Khác" })})`),
    );
    expect(err).toBe("PROFILE_LOCKED");
    // trường khác vẫn sửa được
    expect(
      await errorOf(asUser(u, (tx) => tx`select update_my_profile(${sql.json({ class_name: "CNTT-01" })})`)),
    ).toBe("NO_ERROR");
  });
});

describe("giữ chỗ", () => {
  it("giữ chỗ thành công: trạng thái held, đếm slot, mã 6 ký tự, email", async () => {
    const subj = await createSubject(750000);
    const s = await createSession({ capacity: 3, subjects: [subj] });
    const u = await createUser();
    const r = await reserve(u, s, subj);
    expect(r.status).toBe("held");
    expect(r.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(r.fee).toBe(750000);
    const left = (new Date(r.hold_expires_at).getTime() - Date.now()) / 60000;
    expect(left).toBeGreaterThan(14);
    expect(left).toBeLessThanOrEqual(15);
    expect((await session(s)).seats_taken).toBe(1);
    const mails = await sql`select template from email_outbox where to_email = ${u.email}`;
    expect(mails.map((m) => m.template)).toContain("hold_created");
  });

  it("lệ phí riêng của ca thi ghi đè lệ phí môn", async () => {
    const subj = await createSubject(750000);
    const s = await createSession({ capacity: 3, subjects: [subj], fee: 500000 });
    const r = await reserve(await createUser(), s, subj);
    expect(r.fee).toBe(500000);
  });

  it("bắt buộc hồ sơ đầy đủ", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 3, subjects: [subj] });
    const u = await createUser({ complete: false });
    expect(await errorOf(reserve(u, s, subj))).toBe("PROFILE_INCOMPLETE");
  });

  it("ca chưa mở / nháp / sai môn", async () => {
    const subj = await createSubject();
    const other = await createSubject();
    const draft = await createSession({ capacity: 3, subjects: [subj], status: "draft" });
    const paused = await createSession({ capacity: 3, subjects: [subj], status: "paused" });
    const open = await createSession({ capacity: 3, subjects: [subj] });
    const u = await createUser();
    expect(await errorOf(reserve(u, draft, subj))).toBe("SESSION_NOT_OPEN");
    expect(await errorOf(reserve(u, paused, subj))).toBe("SESSION_NOT_OPEN");
    expect(await errorOf(reserve(u, open, other))).toBe("SUBJECT_NOT_IN_SESSION");
    await sql`update sessions set reg_opens_at = now() + interval '1 hour' where id = ${open}`;
    expect(await errorOf(reserve(u, open, subj))).toBe("SESSION_NOT_OPEN");
  });

  it("không đăng ký trùng môn, không trùng giờ", async () => {
    const excel = await createSubject();
    const word = await createSubject();
    const s1 = await createSession({ capacity: 5, subjects: [excel, word], startsInHours: 500 });
    const s2 = await createSession({ capacity: 5, subjects: [excel], startsInHours: 700 });
    const u = await createUser();
    await reserve(u, s1, excel);
    expect(await errorOf(reserve(u, s2, excel))).toBe("DUPLICATE");
    expect(await errorOf(reserve(u, s1, word))).toBe("OVERLAP");
  });

  it("hết slot", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 2, subjects: [subj] });
    await reserve(await createUser(), s, subj);
    await reserve(await createUser(), s, subj);
    expect(await errorOf(reserve(await createUser(), s, subj))).toBe("FULL");
    expect((await session(s)).seats_taken).toBe(2);
  });

  it("CHECK seats_taken <= capacity chặn cả khi ghi trực tiếp", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 1, subjects: [subj] });
    await reserve(await createUser(), s, subj);
    const err = await errorOf(sql`update sessions set capacity = 0 where id = ${s}`);
    expect(err).toContain("sessions_not_overbooked");
  });
});

describe("đồng thời", () => {
  it("1.000 yêu cầu cùng lúc vào ca 30 slot: đúng 30 thành công", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 30, subjects: [subj] });
    const users = [];
    for (let i = 0; i < 1000; i += 100) {
      users.push(...(await Promise.all(Array.from({ length: 100 }, () => createUser()))));
    }
    const started = Date.now();
    const results = await Promise.all(users.map((u) => errorOf(reserve(u, s, subj))));
    const ms = Date.now() - started;
    const ok = results.filter((r) => r === "NO_ERROR").length;
    const full = results.filter((r) => r === "FULL").length;
    expect(ok).toBe(30);
    expect(full).toBe(970);
    const [{ count }] = await sql`select count(*)::int as count from registrations
      where session_id = ${s} and status = 'held'`;
    expect(count).toBe(30);
    expect((await session(s)).seats_taken).toBe(30);
    console.log(`1000 concurrent reservations in ${ms} ms`);
  }, 180_000);

  it("một người bấm 20 lần vào 2 ca cùng môn: chỉ 1 đăng ký", async () => {
    const subj = await createSubject();
    const s1 = await createSession({ capacity: 10, subjects: [subj] });
    const s2 = await createSession({ capacity: 10, subjects: [subj] });
    const u = await createUser();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => errorOf(reserve(u, i % 2 ? s1 : s2, subj))),
    );
    expect(results.filter((r) => r === "NO_ERROR").length).toBe(1);
    expect(results.filter((r) => r !== "NO_ERROR").every((r) => r === "DUPLICATE")).toBe(true);
    const [{ total }] = await sql`select (select seats_taken from sessions where id = ${s1})
      + (select seats_taken from sessions where id = ${s2}) as total`;
    expect(total).toBe(1);
  });
});

describe("hết hạn giữ chỗ, hủy, biên lai", () => {
  it("expire_holds trả slot và gửi email", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 1, subjects: [subj] });
    const u = await createUser();
    const r = await reserve(u, s, subj);
    await sql`update registrations set hold_expires_at = now() - interval '1 second' where id = ${r.id}`;
    const [{ expire_holds }] = await sql`select expire_holds()`;
    expect(expire_holds).toBeGreaterThanOrEqual(1);
    const [after] = await sql`select status from registrations where id = ${r.id}`;
    expect(after.status).toBe("expired");
    expect((await session(s)).seats_taken).toBe(0);
    const mails = await sql`select template from email_outbox where to_email = ${u.email}`;
    expect(mails.map((m) => m.template)).toContain("hold_expired");
  });

  it("giữ chỗ quá hạn được trả ngay khi người khác đăng ký (không chờ cron)", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 1, subjects: [subj] });
    const r = await reserve(await createUser(), s, subj);
    await sql`update registrations set hold_expires_at = now() - interval '1 second' where id = ${r.id}`;
    const r2 = await reserve(await createUser(), s, subj);
    expect(r2.status).toBe("held");
    expect((await session(s)).seats_taken).toBe(1);
  });

  it("thí sinh chỉ tự hủy khi đang giữ chỗ", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 2, subjects: [subj] });
    const u = await createUser();
    const r = await reserve(u, s, subj);
    const stranger = await createUser();
    expect(await errorOf(asUser(stranger, (tx) => tx`select cancel_my_registration(${r.id})`))).toBe("NOT_FOUND");
    await asUser(u, (tx) => tx`select cancel_my_registration(${r.id})`);
    expect((await session(s)).seats_taken).toBe(0);

    const r2 = await reserve(u, s, subj);
    await asUser(u, (tx) => tx`select submit_receipt(${r2.id}, ${u.id + "/r.jpg"})`);
    expect(await errorOf(asUser(u, (tx) => tx`select cancel_my_registration(${r2.id})`))).toBe("CANNOT_CANCEL");
  });

  it("nộp biên lai: đúng thư mục, chuyển chờ duyệt, quá hạn bị từ chối", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 2, subjects: [subj] });
    const u = await createUser();
    const r = await reserve(u, s, subj);
    expect(await errorOf(asUser(u, (tx) => tx`select submit_receipt(${r.id}, 'other/x.png')`))).toBe("INVALID_INPUT");
    await asUser(u, (tx) => tx`select submit_receipt(${r.id}, ${u.id + "/x.png"})`);
    const [after] = await sql`select status, hold_expires_at from registrations where id = ${r.id}`;
    expect(after.status).toBe("pending_review");
    expect(after.hold_expires_at).toBeNull();
    const [pay] = await sql`select status, amount, transfer_content from payments where registration_id = ${r.id}`;
    expect(pay).toMatchObject({ status: "review", amount: r.fee, transfer_content: "MOS " + r.code });
    // nộp lại khi đang chờ duyệt: thay ảnh
    await asUser(u, (tx) => tx`select submit_receipt(${r.id}, ${u.id + "/y.png"})`);
    const pays = await sql`select receipt_path from payments where registration_id = ${r.id}`;
    expect(pays).toHaveLength(1);
    expect(pays[0].receipt_path).toBe(u.id + "/y.png");

    const u2 = await createUser();
    const r2 = await reserve(u2, s, subj);
    await sql`update registrations set hold_expires_at = now() - interval '1 second' where id = ${r2.id}`;
    expect(await errorOf(asUser(u2, (tx) => tx`select submit_receipt(${r2.id}, ${u2.id + "/x.png"})`))).toBe(
      "HOLD_EXPIRED",
    );
    // chờ duyệt không tự hết hạn
    await sql`select expire_holds()`;
    const [still] = await sql`select status from registrations where id = ${r.id}`;
    expect(still.status).toBe("pending_review");
  });
});
