import { afterAll, describe, expect, it } from "vitest";
import {
  asAnon,
  asUser,
  createSession,
  createSubject,
  createUser,
  createVenue,
  errorOf,
  reserve,
  session,
  sql,
} from "./helpers";

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

async function paidReg(capacity = 5) {
  const subj = await createSubject();
  const s = await createSession({ capacity, subjects: [subj] });
  const u = await createUser();
  const r = await reserve(u, s, subj);
  await asUser(u, (tx) => tx`select submit_receipt(${r.id}, ${u.id + "/r.png"})`);
  return { subj, s, u, r };
}

describe("duyệt thanh toán", () => {
  it("admin duyệt -> confirmed, payment paid, email, nhật ký", async () => {
    const admin = await createUser({ role: "admin" });
    const { r, u } = await paidReg();
    await asUser(admin, (tx) => tx`select admin_review_payment(${r.id}, true, null)`);
    const [after] = await sql`select status, confirmed_at from registrations where id = ${r.id}`;
    expect(after.status).toBe("confirmed");
    const [pay] = await sql`select status, reviewed_by from payments where registration_id = ${r.id}`;
    expect(pay).toMatchObject({ status: "paid", reviewed_by: admin.id });
    const mails = await sql`select template from email_outbox where to_email = ${u.email}`;
    expect(mails.map((m) => m.template)).toContain("confirmed");
    const logs = await sql`select action, actor_id from audit_logs where entity_id = ${r.id}`;
    expect(logs[0]).toMatchObject({ action: "payment.approve", actor_id: admin.id });
  });

  it("từ chối cần lý do, trả slot", async () => {
    const admin = await createUser({ role: "admin" });
    const { r, s } = await paidReg();
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_review_payment(${r.id}, false, ' ')`))).toBe(
      "REASON_REQUIRED",
    );
    await asUser(admin, (tx) => tx`select admin_review_payment(${r.id}, false, 'Sai số tiền')`);
    const [after] = await sql`select status, cancel_reason from registrations where id = ${r.id}`;
    expect(after).toMatchObject({ status: "rejected", cancel_reason: "Sai số tiền" });
    expect((await session(s)).seats_taken).toBe(0);
  });

  it("thí sinh/staff không duyệt được", async () => {
    const { r, u } = await paidReg();
    const staff = await createUser({ role: "staff" });
    expect(await errorOf(asUser(u, (tx) => tx`select admin_review_payment(${r.id}, true, null)`))).toBe("FORBIDDEN");
    expect(await errorOf(asUser(staff, (tx) => tx`select admin_review_payment(${r.id}, true, null)`))).toBe(
      "FORBIDDEN",
    );
  });
});

describe("webhook ngân hàng", () => {
  it("khớp mã và đủ tiền -> xác nhận, gộp với biên lai, idempotent", async () => {
    const { r } = await paidReg();
    const content = `NGUYEN VAN A chuyen tien MOS${r.code} FT2612`;
    const [{ confirm_bank_transfer: res }] = await sql`
      select confirm_bank_transfer('TX-1-' || ${r.id}, ${r.fee}, ${content}, '{}')`;
    expect(res).toBe("confirmed");
    const pays = await sql`select status, method from payments where registration_id = ${r.id}`;
    expect(pays).toHaveLength(1);
    expect(pays[0].status).toBe("paid");
    const [again] = await sql`select confirm_bank_transfer('TX-1-' || ${r.id}, ${r.fee}, ${content}, '{}') as v`;
    expect(again.v).toBe("duplicate");
  });

  it("thiếu tiền / không có mã", async () => {
    const subj = await createSubject(800000);
    const s = await createSession({ capacity: 5, subjects: [subj] });
    const r = await reserve(await createUser(), s, subj);
    const [a] = await sql`select confirm_bank_transfer(${"TX-2-" + r.id}, 100000, ${"MOS " + r.code}, '{}') as v`;
    expect(a.v).toBe("needs_review");
    const [b] = await sql`select confirm_bank_transfer(${"TX-3-" + r.id}, 800000, 'chuyen tien hoc phi', '{}') as v`;
    expect(b.v).toBe("unmatched");
    const [st] = await sql`select status from registrations where id = ${r.id}`;
    expect(st.status).toBe("held");
  });

  it("người dùng không gọi được hàm hệ thống", async () => {
    const u = await createUser();
    const err = await errorOf(asUser(u, (tx) => tx`select confirm_bank_transfer('x', 1, 'MOS AAAAAA', '{}')`));
    expect(err).toMatch(/^42501/);
    expect(await errorOf(asUser(u, (tx) => tx`select expire_holds()`))).toMatch(/^42501/);
    expect(await errorOf(asUser(u, (tx) => tx`select process_waitlist(gen_random_uuid())`))).toMatch(/^42501/);
  });
});

describe("điều chỉnh slot", () => {
  it("không giảm dưới số đang chiếm, kiểm tra version, ghi nhật ký", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const s = await createSession({ capacity: 3, subjects: [subj] });
    await reserve(await createUser(), s, subj);
    await reserve(await createUser(), s, subj);
    const v = (await session(s)).version;
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 1, ${v})`))).toBe("BELOW_TAKEN");
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 10, ${v + 5})`))).toBe("STALE");
    await asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 2, ${v})`);
    const after = await session(s);
    expect(after.capacity).toBe(2);
    expect(after.version).toBe(v + 1);
    const [log] = await sql`select before, after from audit_logs where entity_id = ${s} and action = 'session.capacity'`;
    expect(log.before).toEqual({ capacity: 3 });
    expect(log.after).toEqual({ capacity: 2 });
  });

  it("vượt sức chứa phòng cần super admin", async () => {
    const admin = await createUser({ role: "admin" });
    const sup = await createUser({ role: "super_admin" });
    const subj = await createSubject();
    const venue = await createVenue(30);
    const s = await createSession({ capacity: 20, subjects: [subj], venueId: venue });
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 35, null)`))).toBe("ABOVE_ROOM");
    expect(await errorOf(asUser(sup, (tx) => tx`select admin_set_capacity(${s}, 35, null)`))).toBe("NO_ERROR");
  });

  it("chỉnh hàng loạt: xem trước, áp dụng, từ chối khi có ca không hợp lệ", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const a = await createSession({ capacity: 10, subjects: [subj] });
    const b = await createSession({ capacity: 20, subjects: [subj] });
    const preview = await asUser(admin, (tx) => tx`select * from admin_bulk_capacity(${[a, b]}::uuid[], 'delta', 5, false)`);
    expect(preview.map((p) => p.new_capacity).sort()).toEqual([15, 25]);
    expect((await session(a)).capacity).toBe(10);
    await asUser(admin, (tx) => tx`select * from admin_bulk_capacity(${[a, b]}::uuid[], 'delta', 5, true)`);
    expect((await session(a)).capacity).toBe(15);
    expect((await session(b)).capacity).toBe(25);
    await reserve(await createUser(), a, subj);
    expect(
      await errorOf(asUser(admin, (tx) => tx`select * from admin_bulk_capacity(${[a, b]}::uuid[], 'set', 0, true)`)),
    ).toBe("BULK_INVALID");
    expect((await session(b)).capacity).toBe(25);
  });
});

describe("chốt danh sách", () => {
  it("không chốt khi còn giữ chỗ/chờ duyệt; sau khi chốt mọi thứ bị khóa", async () => {
    const admin = await createUser({ role: "admin" });
    const sup = await createUser({ role: "super_admin" });
    const { r, s, u } = await paidReg();
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_finalize_session(${s})`))).toBe("HAS_PENDING");
    await asUser(admin, (tx) => tx`select admin_review_payment(${r.id}, true, null)`);
    await asUser(admin, (tx) => tx`select admin_finalize_session(${s})`);
    const fin = await session(s);
    expect(fin.status).toBe("finalized");
    expect(fin.finalized_by).toBe(admin.id);

    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 50, null)`))).toBe("LOCKED");
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_cancel_registration(${r.id}, 'x')`))).toBe("LOCKED");
    expect(await errorOf(asUser(u, (tx) => tx`select cancel_my_registration(${r.id})`))).toBe("CANNOT_CANCEL");
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_session_status(${s}, 'open', null)`))).toBe(
      "INVALID_TRANSITION",
    );
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_unfinalize_session(${s}, 'nhầm')`))).toBe("FORBIDDEN");
    await asUser(sup, (tx) => tx`select admin_unfinalize_session(${s}, 'IIG yêu cầu sửa danh sách')`);
    expect((await session(s)).status).toBe("closed");
  });

  it("chốt tự trả giữ chỗ quá hạn trước khi kiểm tra", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const s = await createSession({ capacity: 5, subjects: [subj] });
    const r = await reserve(await createUser(), s, subj);
    await sql`update registrations set hold_expires_at = now() - interval '1 minute' where id = ${r.id}`;
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_finalize_session(${s})`))).toBe("NO_ERROR");
  });
});

describe("trạng thái ca, hủy ca", () => {
  it("chuyển trạng thái hợp lệ; hủy ca hủy đăng ký và gửi email", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const s = await createSession({ capacity: 5, subjects: [subj], status: "draft" });
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_session_status(${s}, 'closed', null)`))).toBe(
      "INVALID_TRANSITION",
    );
    await asUser(admin, (tx) => tx`select admin_set_session_status(${s}, 'open', null)`);
    const u = await createUser();
    const r = await reserve(u, s, subj);
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_session_status(${s}, 'cancelled', '')`))).toBe(
      "REASON_REQUIRED",
    );
    await asUser(admin, (tx) => tx`select admin_set_session_status(${s}, 'cancelled', 'Phòng máy hỏng')`);
    const [after] = await sql`select status, cancel_reason from registrations where id = ${r.id}`;
    expect(after.status).toBe("cancelled");
    expect(after.cancel_reason).toContain("Phòng máy hỏng");
    expect((await session(s)).seats_taken).toBe(0);
    const mails = await sql`select template from email_outbox where to_email = ${u.email}`;
    expect(mails.map((m) => m.template)).toContain("session_cancelled");
  });

  it("tạo/sửa ca thi qua admin_save_session", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const subj2 = await createSubject();
    const venue = await createVenue(40);
    const starts = new Date(Date.now() + 10 * 864e5);
    const data = {
      venue_id: venue,
      subject_ids: [subj, subj2],
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + 50 * 60e3).toISOString(),
      capacity: 30,
      reg_opens_at: new Date().toISOString(),
      reg_closes_at: new Date(starts.getTime() - 3 * 864e5).toISOString(),
    };
    const [created] = await asUser(admin, (tx) => tx`select * from admin_save_session(null, ${sql.json(data)})`);
    expect(created.status).toBe("draft");
    const subs = await sql`select count(*)::int as n from session_subjects where session_id = ${created.id}`;
    expect(subs[0].n).toBe(2);
    expect(
      await errorOf(
        asUser(admin, (tx) => tx`select admin_save_session(null, ${sql.json({ ...data, capacity: 41 })})`),
      ),
    ).toBe("ABOVE_ROOM");
    expect(
      await errorOf(
        asUser(admin, (tx) =>
          tx`select admin_save_session(null, ${sql.json({ ...data, reg_closes_at: new Date(starts.getTime() + 864e5).toISOString() })})`,
        ),
      ),
    ).toBe("INVALID_INPUT");
    // không bỏ môn đang có người đăng ký
    await asUser(admin, (tx) => tx`select admin_set_session_status(${created.id}, 'open', null)`);
    await reserve(await createUser(), created.id, subj2);
    expect(
      await errorOf(
        asUser(admin, (tx) => tx`select admin_save_session(${created.id}, ${sql.json({ ...data, subject_ids: [subj] })})`),
      ),
    ).toBe("SUBJECT_IN_USE");
  });
});

describe("đăng ký hộ, chuyển ca, check-in", () => {
  it("admin đăng ký hộ, chuyển ca, staff check-in", async () => {
    const admin = await createUser({ role: "admin" });
    const staff = await createUser({ role: "staff" });
    const subj = await createSubject();
    const s1 = await createSession({ capacity: 1, subjects: [subj] });
    const s2 = await createSession({ capacity: 1, subjects: [subj] });
    const u = await createUser();
    const [r] = await asUser(admin, (tx) => tx`select * from admin_create_registration(${u.email}, ${s1}, ${subj}, 'Thu tiền mặt')`);
    expect(r).toMatchObject({ status: "confirmed", source: "admin" });
    const late = await createUser();
    expect(
      await errorOf(asUser(admin, (tx) => tx`select admin_create_registration(${late.email}, ${s1}, ${subj}, null)`)),
    ).toBe("FULL");
    await asUser(admin, (tx) => tx`select admin_move_registration(${r.id}, ${s2})`);
    expect((await session(s1)).seats_taken).toBe(0);
    expect((await session(s2)).seats_taken).toBe(1);
    expect(await errorOf(asUser(u, (tx) => tx`select check_in(${r.id}, 'present')`))).toBe("FORBIDDEN");
    await asUser(staff, (tx) => tx`select check_in(${r.id}, 'present')`);
    const [after] = await sql`select attendance, checked_in_by from registrations where id = ${r.id}`;
    expect(after).toMatchObject({ attendance: "present", checked_in_by: staff.id });
  });
});

describe("danh sách chờ", () => {
  it("chỉ vào hàng chờ khi hết slot; có chỗ thì người đầu tiên được giữ chỗ", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const s = await createSession({ capacity: 1, subjects: [subj] });
    const a = await createUser();
    const b = await createUser();
    const c = await createUser();
    expect(await errorOf(asUser(b, (tx) => tx`select join_waitlist(${s}, ${subj})`))).toBe("SLOTS_AVAILABLE");
    const ra = await reserve(a, s, subj);
    await asUser(b, (tx) => tx`select join_waitlist(${s}, ${subj})`);
    await asUser(c, (tx) => tx`select join_waitlist(${s}, ${subj})`);
    expect(await errorOf(asUser(b, (tx) => tx`select join_waitlist(${s}, ${subj})`))).toBe("ALREADY_WAITING");

    await asUser(a, (tx) => tx`select cancel_my_registration(${ra.id})`);
    const [rb] = await sql`select * from registrations where user_id = ${b.id} and session_id = ${s}`;
    expect(rb).toMatchObject({ status: "held", source: "waitlist" });
    expect((new Date(rb.hold_expires_at).getTime() - Date.now()) / 36e5).toBeGreaterThan(11);
    const [wb] = await sql`select status from waitlist where user_id = ${b.id}`;
    expect(wb.status).toBe("invited");
    const mails = await sql`select template from email_outbox where to_email = ${b.email}`;
    expect(mails.map((m) => m.template)).toContain("waitlist_invited");

    // B hết hạn -> C được mời
    await sql`update registrations set hold_expires_at = now() - interval '1 second' where id = ${rb.id}`;
    await sql`select expire_holds()`;
    const [rc] = await sql`select status from registrations where user_id = ${c.id} and session_id = ${s}`;
    expect(rc.status).toBe("held");

    // tăng slot -> không còn ai chờ, không lỗi
    await asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 3, null)`);
    expect((await session(s)).seats_taken).toBe(1);
  });

  it("tăng slot mời người chờ ngay; người đã có môn đó bị bỏ qua", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const s = await createSession({ capacity: 1, subjects: [subj] });
    const other = await createSession({ capacity: 5, subjects: [subj] });
    await reserve(await createUser(), s, subj);
    const d = await createUser();
    const e = await createUser();
    await asUser(d, (tx) => tx`select join_waitlist(${s}, ${subj})`);
    await asUser(e, (tx) => tx`select join_waitlist(${s}, ${subj})`);
    await reserve(d, other, subj); // D đăng ký được ở ca khác
    await asUser(admin, (tx) => tx`select admin_set_capacity(${s}, 2, null)`);
    const [wd] = await sql`select status from waitlist where user_id = ${d.id}`;
    expect(wd.status).toBe("skipped");
    const [re] = await sql`select status from registrations where user_id = ${e.id} and session_id = ${s}`;
    expect(re.status).toBe("held");
  });
});

describe("phân quyền đọc (RLS)", () => {
  it("thí sinh chỉ thấy dữ liệu của mình; staff thấy tất cả", async () => {
    const { u: a, r: ra } = await paidReg();
    const { u: b } = await paidReg();
    const staff = await createUser({ role: "staff" });
    const seeA = await asUser(a, (tx) => tx`select id, user_id from registrations`);
    expect(seeA.every((x) => x.user_id === a.id)).toBe(true);
    expect(seeA.map((x) => x.id)).toContain(ra.id);
    const profA = await asUser(a, (tx) => tx`select id from profiles`);
    expect(profA.map((p) => p.id)).toEqual([a.id]);
    const paysA = await asUser(a, (tx) => tx`select registration_id from payments`);
    expect(paysA.map((p) => p.registration_id)).toEqual([ra.id]);
    const staffSees = await asUser(staff, (tx) => tx`select count(*)::int as n from profiles where id in (${a.id}, ${b.id})`);
    expect(staffSees[0].n).toBe(2);
    const auditA = await asUser(a, (tx) => tx`select count(*)::int as n from audit_logs`);
    expect(auditA[0].n).toBe(0);
  });

  it("không ghi trực tiếp vào bảng; khách không thấy ca nháp và hàng đợi email", async () => {
    const u = await createUser();
    expect(await errorOf(asUser(u, (tx) => tx`update profiles set role = 'super_admin' where id = ${u.id}`))).toMatch(
      /^42501/,
    );
    expect(await errorOf(asUser(u, (tx) => tx`update sessions set capacity = 999`))).toMatch(/^42501/);
    expect(await errorOf(asUser(u, (tx) => tx`select * from email_outbox`))).toMatch(/^42501/);
    const subj = await createSubject();
    const draft = await createSession({ capacity: 5, subjects: [subj], status: "draft" });
    const open = await createSession({ capacity: 5, subjects: [subj] });
    const seen = await asAnon((tx) => tx`select id from sessions where id in (${draft}, ${open})`);
    expect(seen.map((x) => x.id)).toEqual([open]);
    expect(await errorOf(asAnon((tx) => tx`select * from registrations`))).toMatch(/^42501/);
  });
});

describe("tài khoản, cấu hình, email", () => {
  it("không hạ quyền super admin cuối cùng; admin không đổi tên miền", async () => {
    await sql`update profiles set role = 'admin' where role = 'super_admin'`;
    const sup = await createUser({ role: "super_admin" });
    const admin = await createUser({ role: "admin" });
    expect(await errorOf(asUser(sup, (tx) => tx`select admin_set_role(${sup.email}, 'admin')`))).toBe(
      "LAST_SUPER_ADMIN",
    );
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_set_role(${sup.email}, 'admin')`))).toBe("FORBIDDEN");
    await asUser(sup, (tx) => tx`select admin_set_role(${admin.email}, 'staff')`);
    expect(
      await errorOf(asUser(admin, (tx) => tx`select admin_set_setting('allowed_email_domains', '["gmail.com"]')`)),
    ).toBe("FORBIDDEN");
    await asUser(sup, (tx) => tx`select admin_set_setting('announcement', ${sql.json({ enabled: true, text: "Mở đăng ký đợt 1" })})`);
    const [a] = await sql`select value from settings where key = 'announcement'`;
    expect(a.value.text).toBe("Mở đăng ký đợt 1");
    expect(
      await errorOf(asUser(sup, (tx) => tx`select admin_set_setting('hold_minutes', '0')`)),
    ).toBe("INVALID_INPUT");
  });

  it("hàng đợi email: lấy lô, đánh dấu gửi, thử lại khi lỗi", async () => {
    await sql`update email_outbox set status = 'sent'`;
    await sql`select enqueue_email('a@sis.hust.edu.vn', 'confirmed', '{}')`;
    await sql`select enqueue_email('b@sis.hust.edu.vn', 'confirmed', '{}')`;
    const batch = [...(await sql`select * from claim_emails(10)`)].sort((a, b) => Number(a.id) - Number(b.id));
    expect(batch).toHaveLength(2);
    expect(await sql`select * from claim_emails(10)`).toHaveLength(0);
    await sql`select finish_email(${batch[0].id}, true, null)`;
    await sql`select finish_email(${batch[1].id}, false, 'smtp down')`;
    const rows = await sql`select status, send_after > now() as later from email_outbox where id in (${batch[0].id}, ${batch[1].id}) order by id`;
    expect(rows[0].status).toBe("sent");
    expect(rows[1]).toMatchObject({ status: "pending", later: true });
  });

  it("nhắc lịch thi ngày mai chỉ một lần", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const tomorrowNoonVN = await sql`select (((now() at time zone 'Asia/Ho_Chi_Minh')::date + 1) + time '13:00')
      at time zone 'Asia/Ho_Chi_Minh' as t`;
    const hoursAhead = Math.round((new Date(tomorrowNoonVN[0].t).getTime() - Date.now()) / 36e5);
    const s = await createSession({ capacity: 5, subjects: [subj], startsInHours: hoursAhead });
    const u = await createUser();
    const [r] = await asUser(admin, (tx) => tx`select * from admin_create_registration(${u.email}, ${s}, ${subj}, null)`);
    const [{ n1 }] = await sql`select enqueue_exam_reminders() as n1`;
    const [{ n2 }] = await sql`select enqueue_exam_reminders() as n2`;
    expect(n1).toBeGreaterThanOrEqual(1);
    expect(n2).toBe(0);
    const mails = await sql`select payload from email_outbox where template = 'reminder' and payload->>'registration_id' = ${r.id}`;
    expect(mails).toHaveLength(1);
  });
});
