import { Suspense } from "react";
import { Alert, Button, Card, EmptyState, Input, PageHeader, Skeleton } from "@/components/ui";
import { ResetPasswordButton, RevokeAccountForm } from "@/components/admin/account-actions";
import { requireRole } from "@/lib/auth";
import { env } from "@/lib/env";
import { ROLE_LABEL, fmtDateTime } from "@/lib/format";
import { findAccounts, suspiciousAccounts } from "@/lib/queries/admin";

type SP = Promise<Record<string, string | undefined>>;

async function Content({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v = await requireRole("admin", "/admin/tai-khoan-thi-sinh");
  const q = sp.q ?? "";
  const [accounts, suspicious] = await Promise.all([findAccounts(v.claims, q), suspiciousAccounts(v.claims)]);
  const passwordMode = env().AUTH_MODE === "supabase";

  return (
    <div className="space-y-5">
      {sp.revoked && <Alert tone="ok">Đã thu hồi tài khoản. Chủ email có thể tạo tài khoản mới ngay.</Alert>}
      <Card title="Tìm tài khoản">
        <form className="flex flex-wrap gap-2" role="search">
          <Input name="q" defaultValue={q} placeholder="Email, MSSV hoặc số CCCD" aria-label="Tìm tài khoản" className="min-w-72 flex-1" />
          <Button type="submit">Tìm</Button>
        </form>
        {q && q.trim().length < 3 && <p className="mt-2 text-sm text-ink-2">Nhập ít nhất 3 ký tự.</p>}
      </Card>

      {q.trim().length >= 3 &&
        (accounts.length === 0 ? (
          <EmptyState title="Không tìm thấy tài khoản" />
        ) : (
          accounts.map((a) => (
            <Card key={a.id} title={<span>{a.email} <span className="font-normal text-ink-2">· {ROLE_LABEL[a.role]}</span></span>}>
              <dl className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
                <div><dt className="text-ink-2">Họ tên · MSSV</dt><dd>{a.full_name ?? "—"} · {a.student_code ?? "—"}</dd></div>
                <div><dt className="text-ink-2">Tạo lúc</dt><dd>{fmtDateTime(a.created_at)}</dd></div>
                <div><dt className="text-ink-2">IP lúc tạo</dt><dd className="font-mono">{a.created_ip ?? "—"}</dd></div>
                <div><dt className="text-ink-2">Đăng nhập gần nhất</dt><dd>{a.last_login_at ? `${fmtDateTime(a.last_login_at)} · ${a.last_login_ip ?? ""}` : "—"}</dd></div>
                <div><dt className="text-ink-2">Đăng ký</dt><dd>{a.active_regs} còn hiệu lực / {a.total_regs} tổng</dd></div>
                <div className="sm:col-span-3"><dt className="text-ink-2">Thiết bị lúc tạo</dt><dd className="truncate text-xs">{a.created_user_agent ?? "—"}</dd></div>
              </dl>
              {a.role === "candidate" || v.profile.role === "super_admin" ? (
                <div className="space-y-4 border-t border-line-soft pt-4">
                  {passwordMode ? <ResetPasswordButton userId={a.id} email={a.email} /> : <p className="text-sm text-ink-2">Cấp mật khẩu tạm chỉ dùng được khi đăng nhập bằng Supabase.</p>}
                  {a.role === "candidate" && (
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-danger">Thu hồi tài khoản (bị người khác dùng email)…</summary>
                      <div className="mt-2 space-y-2 rounded-[var(--radius-bk)] border border-danger/30 bg-danger-50 p-3 text-sm">
                        <p>
                          Chỉ làm khi chủ thật của email đã xuất trình thẻ sinh viên/CCCD. Tài khoản và hồ sơ bị xóa (giữ lại trong nhật
                          ký), giữ chỗ bị hủy. Không thu hồi được tài khoản đã có đăng ký chờ duyệt/đã thanh toán.
                        </p>
                        <RevokeAccountForm userId={a.id} />
                      </div>
                    </details>
                  )}
                </div>
              ) : null}
            </Card>
          ))
        ))}

      <Card title="Tài khoản nghi vấn">
        <p className="mb-3 text-sm text-ink-2">
          Từ 3 tài khoản thí sinh trở lên được tạo từ cùng một địa chỉ IP. Có thể là phòng máy/wifi chung (bình thường) hoặc
          một người tạo nhiều tài khoản bằng email của người khác.
        </p>
        {suspicious.length === 0 ? (
          <p className="text-sm">Chưa có.</p>
        ) : (
          <ul className="space-y-3" data-testid="suspicious-list">
            {suspicious.map((g) => (
              <li key={g.ip} className="rounded border border-line p-3 text-sm">
                <p className="font-semibold">
                  <span className="font-mono">{g.ip}</span> · {g.n} tài khoản · {fmtDateTime(g.first_at)} → {fmtDateTime(g.last_at)}
                </p>
                <p className="mt-1 text-ink-2">
                  {g.accounts.map((x, i) => (
                    <span key={x.id}>
                      {i > 0 && ", "}
                      <a className="text-bk-red underline" href={`/admin/tai-khoan-thi-sinh?q=${encodeURIComponent(x.email)}`}>{x.email}</a>
                      {x.full_name ? ` (${x.full_name})` : ""}
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function CandidateAccountsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Tài khoản thí sinh" description="Cấp mật khẩu tạm khi thí sinh quên, thu hồi tài khoản bị chiếm email, theo dõi tài khoản nghi vấn." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
