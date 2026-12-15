import { Suspense } from "react";
import { Card, Field, Input, PageHeader, Skeleton, Textarea } from "@/components/ui";
import { ActionForm } from "@/components/admin/action-form";
import { hasRole, requireRole } from "@/lib/auth";
import { EXPORT_COLUMNS, resolveColumns } from "@/lib/export-columns";
import { getSettings } from "@/lib/queries/settings";
import { saveSetting } from "../actions";

async function Content() {
  const v = await requireRole("admin", "/admin/cau-hinh");
  const s = await getSettings();
  const sup = hasRole(v.profile, "super_admin");
  const chosen = resolveColumns(s.export_columns).map((c) => c.key);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card title="Thông tin CLB">
        <ActionForm action={saveSetting} submitLabel="Lưu">
          <input type="hidden" name="key" value="club" />
          <Field label="Tên CLB" htmlFor="club-name"><Input id="club-name" name="name" defaultValue={s.club.name} required /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email" htmlFor="club-email"><Input id="club-email" name="email" type="email" defaultValue={s.club.email} /></Field>
            <Field label="Điện thoại" htmlFor="club-phone"><Input id="club-phone" name="phone" defaultValue={s.club.phone} /></Field>
          </div>
          <Field label="Fanpage" htmlFor="club-fb"><Input id="club-fb" name="facebook" type="url" defaultValue={s.club.facebook} /></Field>
          <Field label="Địa chỉ" htmlFor="club-addr"><Input id="club-addr" name="address" defaultValue={s.club.address} /></Field>
        </ActionForm>
      </Card>

      <Card title="Tài khoản nhận lệ phí (VietQR)">
        <ActionForm action={saveSetting} submitLabel="Lưu">
          <input type="hidden" name="key" value="bank" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mã BIN ngân hàng" htmlFor="bank-bin" hint="6 chữ số theo danh sách Napas (vd. Vietcombank 970436)"><Input id="bank-bin" name="bank_bin" inputMode="numeric" defaultValue={s.bank.bank_bin} /></Field>
            <Field label="Tên ngân hàng" htmlFor="bank-name"><Input id="bank-name" name="bank_name" defaultValue={s.bank.bank_name} /></Field>
            <Field label="Số tài khoản" htmlFor="bank-acc"><Input id="bank-acc" name="account_no" defaultValue={s.bank.account_no} /></Field>
            <Field label="Chủ tài khoản" htmlFor="bank-holder"><Input id="bank-holder" name="account_name" defaultValue={s.bank.account_name} /></Field>
          </div>
        </ActionForm>
      </Card>

      <Card title="Thông báo trang chủ">
        <ActionForm action={saveSetting} submitLabel="Lưu">
          <input type="hidden" name="key" value="announcement" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={s.announcement.enabled} className="h-4 w-4 accent-bk-red" />Hiển thị thông báo</label>
          <Textarea name="text" aria-label="Nội dung thông báo" defaultValue={s.announcement.text} rows={3} />
        </ActionForm>
      </Card>

      <Card title="Quy định thời gian">
        <div className="space-y-4">
          <ActionForm action={saveSetting} submitLabel="Lưu" inline>
            <input type="hidden" name="key" value="registration_close_days" />
            <Field label="Gợi ý đóng đăng ký trước ngày thi (ngày)" htmlFor="close-days"><Input id="close-days" name="value" type="number" min={1} defaultValue={s.registration_close_days} className="w-28" /></Field>
          </ActionForm>
          {sup ? (
            <>
              <ActionForm action={saveSetting} submitLabel="Lưu" inline>
                <input type="hidden" name="key" value="hold_minutes" />
                <Field label="Thời gian giữ chỗ (phút)" htmlFor="hold-min"><Input id="hold-min" name="value" type="number" min={1} defaultValue={s.hold_minutes} className="w-28" /></Field>
              </ActionForm>
              <ActionForm action={saveSetting} submitLabel="Lưu" inline>
                <input type="hidden" name="key" value="waitlist_hold_hours" />
                <Field label="Giữ chỗ cho người từ danh sách chờ (giờ)" htmlFor="wl-hours"><Input id="wl-hours" name="value" type="number" min={1} defaultValue={s.waitlist_hold_hours} className="w-28" /></Field>
              </ActionForm>
              <ActionForm action={saveSetting} submitLabel="Lưu" inline>
                <input type="hidden" name="key" value="allowed_email_domains" />
                <Field label="Tên miền email được đăng nhập" htmlFor="domains" hint="Cách nhau bằng dấu phẩy"><Input id="domains" name="value" defaultValue={s.allowed_email_domains.join(", ")} className="min-w-72" /></Field>
              </ActionForm>
            </>
          ) : (
            <p className="text-sm text-ink-2">Giữ chỗ {s.hold_minutes} phút · danh sách chờ {s.waitlist_hold_hours} giờ · tên miền {s.allowed_email_domains.join(", ")} (chỉ quản trị cấp cao sửa).</p>
          )}
        </div>
      </Card>

      <Card title="Cột trong file Excel gửi IIG">
        <ActionForm action={saveSetting} submitLabel="Lưu">
          <input type="hidden" name="key" value="export_columns" />
          <p className="text-sm text-ink-2">Chọn cột khớp mẫu IIG yêu cầu. Cột STT luôn có ở đầu.</p>
          <div className="grid gap-1 sm:grid-cols-2">
            {EXPORT_COLUMNS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="columns" value={c.key} defaultChecked={chosen.includes(c.key)} className="h-4 w-4 accent-bk-red" />
                {c.header}
              </label>
            ))}
          </div>
        </ActionForm>
      </Card>

      <Card title="Nội dung trang Hướng dẫn" className="xl:col-span-2">
        <ActionForm action={saveSetting} submitLabel="Lưu">
          <input type="hidden" name="key" value="guide_markdown" />
          <p className="text-sm text-ink-2">Markdown đơn giản: ## tiêu đề, - danh sách, **đậm**, [liên kết](https://…). Để trống để dùng nội dung mặc định.</p>
          <Textarea name="guide_markdown" aria-label="Nội dung hướng dẫn" defaultValue={s.guide_markdown} rows={14} className="font-mono text-xs" />
        </ActionForm>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Cấu hình" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content />
      </Suspense>
    </>
  );
}
