-- =====================================================================
-- MOS registration – quản lý tài khoản đăng nhập bằng mật khẩu
-- (truy vết tạo tài khoản, thu hồi tài khoản bị chiếm email, cấp lại mật khẩu)
-- =====================================================================

alter table public.profiles
  add column if not exists created_ip text,
  add column if not exists created_user_agent text,
  add column if not exists last_login_at timestamptz,
  add column if not exists last_login_ip text;

create index if not exists profiles_created_ip_idx on public.profiles (created_ip) where created_ip is not null;

-- Ghi IP/thiết bị khi đăng nhập (lần đầu = lúc tạo tài khoản)
create or replace function public.record_login(p_ip text, p_user_agent text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
begin
  update profiles set
    created_ip = coalesce(created_ip, left(nullif(trim(p_ip), ''), 64)),
    created_user_agent = coalesce(created_user_agent, left(nullif(trim(p_user_agent), ''), 300)),
    last_login_at = now(),
    last_login_ip = left(nullif(trim(p_ip), ''), 64)
  where id = v_uid;
end $$;

-- Kiểm tra quyền + ghi nhật ký trước khi server cấp mật khẩu tạm qua Supabase Admin API
create or replace function public.admin_authorize_password_reset(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  p profiles;
begin
  select * into p from profiles where id = p_user;
  if not found then perform app_raise('USER_NOT_FOUND'); end if;
  if p.role = 'super_admin' and not is_super_admin() then perform app_raise('FORBIDDEN'); end if;
  if p.role = 'admin' and not is_super_admin() and p.id <> v_admin then perform app_raise('FORBIDDEN'); end if;
  perform audit('account.password_reset', 'profile', p_user::text, null, jsonb_build_object('email', p.email));
  return p.email;
end $$;

-- Thu hồi tài khoản (vd. bị người khác dùng email để tạo trước).
-- Chỉ cho phép khi tài khoản chưa có đăng ký chờ duyệt/đã xác nhận và chưa có giao dịch tiền;
-- hủy giữ chỗ & hàng chờ, ghi nhật ký. Server xóa người dùng khỏi Supabase Auth sau đó.
create or replace function public.admin_prepare_revoke(p_user uuid, p_reason text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  p profiles;
  r registrations;
begin
  if nullif(trim(coalesce(p_reason, '')), '') is null then perform app_raise('REASON_REQUIRED'); end if;
  if p_user = v_admin then perform app_raise('INVALID_INPUT'); end if;
  select * into p from profiles where id = p_user for update;
  if not found then perform app_raise('USER_NOT_FOUND'); end if;
  if p.role <> 'candidate' then perform app_raise('FORBIDDEN'); end if;
  if exists (select 1 from registrations where user_id = p_user and status in ('pending_review', 'confirmed')) then
    perform app_raise('HAS_ACTIVE_REGISTRATIONS');
  end if;
  if exists (
    select 1 from payments pay join registrations x on x.id = pay.registration_id
    where x.user_id = p_user and pay.status in ('paid', 'refunded', 'unmatched')
  ) then
    perform app_raise('HAS_PAYMENTS');
  end if;

  for r in select * from registrations where user_id = p_user and status = 'held' for update loop
    update registrations set status = 'cancelled', hold_expires_at = null, cancel_reason = 'Tài khoản bị thu hồi'
    where id = r.id;
  end loop;
  update waitlist set status = 'cancelled' where user_id = p_user and status in ('waiting', 'invited');

  perform audit('account.revoke', 'profile', p_user::text, to_jsonb(p), jsonb_build_object('reason', trim(p_reason)));
  return p.email;
end $$;

revoke execute on function public.record_login(text, text), public.admin_authorize_password_reset(uuid),
  public.admin_prepare_revoke(uuid, text) from public, anon, authenticated;
grant execute on function public.record_login(text, text), public.admin_authorize_password_reset(uuid),
  public.admin_prepare_revoke(uuid, text) to authenticated, service_role;
