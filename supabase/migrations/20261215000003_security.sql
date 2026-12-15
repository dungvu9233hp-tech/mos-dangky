-- =====================================================================
-- MOS registration – RLS, quyền, cấu hình mặc định, cron, realtime
-- Mọi thao tác GHI đi qua hàm security definer ở file trước;
-- người dùng chỉ được SELECT theo chính sách bên dưới.
-- =====================================================================

alter table public.settings         enable row level security;
alter table public.profiles         enable row level security;
alter table public.subjects         enable row level security;
alter table public.venues           enable row level security;
alter table public.sessions         enable row level security;
alter table public.session_subjects enable row level security;
alter table public.registrations    enable row level security;
alter table public.payments         enable row level security;
alter table public.waitlist         enable row level security;
alter table public.audit_logs       enable row level security;
alter table public.email_outbox     enable row level security;

-- ---------------------------------------------------------------------
-- Quyền bảng
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select on public.settings, public.subjects, public.venues, public.sessions, public.session_subjects
  to anon, authenticated;
grant select on public.profiles, public.registrations, public.payments, public.waitlist, public.audit_logs
  to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------
-- Chính sách đọc
-- ---------------------------------------------------------------------
create policy settings_read on public.settings for select using (true);
create policy subjects_read on public.subjects for select using (true);
create policy venues_read on public.venues for select using (true);

create policy sessions_read on public.sessions for select
  using (status <> 'draft' or public.is_admin());

create policy session_subjects_read on public.session_subjects for select
  using (exists (
    select 1 from public.sessions s
    where s.id = session_id and (s.status <> 'draft' or public.is_admin())
  ));

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());

create policy registrations_read on public.registrations for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

create policy payments_read on public.payments for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.registrations r where r.id = registration_id and r.user_id = auth.uid())
  );

create policy waitlist_read on public.waitlist for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy audit_logs_read on public.audit_logs for select to authenticated
  using (public.is_admin());
-- email_outbox: không có chính sách => chỉ hệ thống truy cập

-- ---------------------------------------------------------------------
-- Quyền gọi hàm: thu hồi tất cả rồi cấp lại đúng danh sách
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- dùng trong chính sách RLS
grant execute on function public.my_role(), public.is_staff(), public.is_admin(), public.is_super_admin(),
  public.is_active_status(text)
  to anon, authenticated;

-- thao tác của người dùng đã đăng nhập (mỗi hàm tự kiểm tra quyền)
grant execute on function
  public.ensure_profile(),
  public.update_my_profile(jsonb),
  public.reserve_slot(uuid, uuid),
  public.cancel_my_registration(uuid),
  public.submit_receipt(uuid, text),
  public.join_waitlist(uuid, uuid),
  public.leave_waitlist(uuid),
  public.admin_update_profile(uuid, jsonb),
  public.admin_review_payment(uuid, boolean, text),
  public.admin_record_refund(uuid, integer, text),
  public.admin_save_session(uuid, jsonb),
  public.admin_set_capacity(uuid, integer, integer),
  public.admin_bulk_capacity(uuid[], text, integer, boolean),
  public.admin_set_session_status(uuid, text, text),
  public.admin_finalize_session(uuid),
  public.admin_unfinalize_session(uuid, text),
  public.admin_create_registration(text, uuid, uuid, text),
  public.admin_move_registration(uuid, uuid),
  public.admin_cancel_registration(uuid, text),
  public.admin_set_note(uuid, text),
  public.check_in(uuid, text),
  public.admin_save_subject(uuid, jsonb),
  public.admin_save_venue(uuid, jsonb),
  public.admin_set_role(text, text),
  public.admin_set_setting(text, jsonb)
  to authenticated;
-- Các hàm hệ thống (expire_holds, process_waitlist, confirm_bank_transfer, claim_emails,
-- finish_email, enqueue_exam_reminders...) chỉ server gọi bằng quyền postgres/service_role.

-- ---------------------------------------------------------------------
-- Cấu hình mặc định
-- ---------------------------------------------------------------------
insert into public.settings (key, value) values
  ('hold_minutes', '15'),
  ('waitlist_hold_hours', '12'),
  ('allowed_email_domains', '["sis.hust.edu.vn", "hust.edu.vn"]'),
  ('bootstrap_super_admins', '[]'),
  ('bank', '{"bank_bin": "", "bank_name": "", "account_no": "", "account_name": ""}'),
  ('club', '{"name": "CLB", "email": "", "phone": "", "facebook": "", "address": "Đại học Bách khoa Hà Nội"}'),
  ('announcement', '{"enabled": false, "text": ""}'),
  ('guide_markdown', '""'),
  ('registration_close_days', '3')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Supabase: Realtime cho bảng sessions (slot còn lại), bucket biên lai, pg_cron
-- (bỏ qua an toàn khi chạy ngoài Supabase)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.sessions;
  end if;
end $$;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
    on conflict (id) do nothing;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('mos-expire-holds', '* * * * *', 'select public.expire_holds()');
  end if;
exception when others then
  raise notice 'pg_cron chưa bật: %. Bật pg_cron trong Supabase rồi chạy: select cron.schedule(''mos-expire-holds'', ''* * * * *'', ''select public.expire_holds()'');', sqlerrm;
end $$;
