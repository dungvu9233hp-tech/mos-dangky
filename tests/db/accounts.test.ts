import { afterAll, describe, expect, it } from "vitest";
import { asUser, createSession, createSubject, createUser, errorOf, reserve, session, sql } from "./helpers";

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe("tài khoản mật khẩu", () => {
  it("record_login lưu IP tạo tài khoản một lần, cập nhật lần đăng nhập gần nhất", async () => {
    const u = await createUser();
    await asUser(u, (tx) => tx`select record_login('1.2.3.4', 'Chrome')`);
    await asUser(u, (tx) => tx`select record_login('5.6.7.8', 'Safari')`);
    const [p] = await sql`select created_ip, created_user_agent, last_login_ip, last_login_at from profiles where id = ${u.id}`;
    expect(p).toMatchObject({ created_ip: "1.2.3.4", created_user_agent: "Chrome", last_login_ip: "5.6.7.8" });
    expect(p.last_login_at).not.toBeNull();
  });

  it("cấp lại mật khẩu: admin được với thí sinh, không với super admin; ghi nhật ký", async () => {
    const admin = await createUser({ role: "admin" });
    const sup = await createUser({ role: "super_admin" });
    const u = await createUser();
    const [{ email }] = await asUser(admin, (tx) => tx`select admin_authorize_password_reset(${u.id}) as email`);
    expect(email).toBe(u.email);
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_authorize_password_reset(${sup.id})`))).toBe("FORBIDDEN");
    expect(await errorOf(asUser(u, (tx) => tx`select admin_authorize_password_reset(${u.id})`))).toBe("FORBIDDEN");
    const logs = await sql`select actor_id from audit_logs where action = 'account.password_reset' and entity_id = ${u.id}`;
    expect(logs[0].actor_id).toBe(admin.id);
  });

  it("thu hồi: hủy giữ chỗ, trả slot; chặn khi có đăng ký chờ duyệt/đã thanh toán", async () => {
    const admin = await createUser({ role: "admin" });
    const subj = await createSubject();
    const s = await createSession({ capacity: 3, subjects: [subj] });
    const squatter = await createUser();
    await reserve(squatter, s, subj);
    await asUser(squatter, (tx) => tx`select join_waitlist(${s}, ${subj})`).catch(() => {});
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_prepare_revoke(${squatter.id}, '')`))).toBe("REASON_REQUIRED");
    const [{ email }] = await asUser(admin, (tx) => tx`select admin_prepare_revoke(${squatter.id}, 'Chủ email xuất trình thẻ SV') as email`);
    expect(email).toBe(squatter.email);
    expect((await session(s)).seats_taken).toBe(0);
    // server xóa auth user -> hồ sơ và đăng ký bị xóa theo, bộ đếm slot vẫn đúng
    await sql`delete from auth.users where id = ${squatter.id}`;
    expect(await sql`select 1 from profiles where id = ${squatter.id}`).toHaveLength(0);
    expect((await session(s)).seats_taken).toBe(0);
    const [log] = await sql`select after from audit_logs where action = 'account.revoke' and entity_id = ${squatter.id}`;
    expect(log.after.reason).toBe("Chủ email xuất trình thẻ SV");

    const paid = await createUser();
    const r = await reserve(paid, s, subj);
    await asUser(paid, (tx) => tx`select submit_receipt(${r.id}, ${paid.id + "/a.png"})`);
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_prepare_revoke(${paid.id}, 'x')`))).toBe("HAS_ACTIVE_REGISTRATIONS");
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_prepare_revoke(${admin.id}, 'x')`))).toBe("INVALID_INPUT");
    const staff = await createUser({ role: "staff" });
    expect(await errorOf(asUser(admin, (tx) => tx`select admin_prepare_revoke(${staff.id}, 'x')`))).toBe("FORBIDDEN");
  });

  it("xóa người dùng đang giữ chỗ (không qua thu hồi) vẫn trả slot", async () => {
    const subj = await createSubject();
    const s = await createSession({ capacity: 2, subjects: [subj] });
    const u = await createUser();
    await reserve(u, s, subj);
    expect((await session(s)).seats_taken).toBe(1);
    await sql`delete from auth.users where id = ${u.id}`;
    expect((await session(s)).seats_taken).toBe(0);
  });
});
