-- =====================================================================
-- MOS registration – business functions
-- Quy ước lỗi: raise exception '<MÃ_LỖI>' using errcode = 'P0001'.
-- Ứng dụng dịch mã lỗi sang tiếng Việt (src/lib/errors.ts).
-- Thứ tự khóa để tránh deadlock: profiles -> sessions -> registrations.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tiện ích chung
-- ---------------------------------------------------------------------
create or replace function public.app_raise(p_code text, p_detail text default null) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = coalesce(p_detail, '');
end $$;

create or replace function public.get_setting(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select value from settings where key = p_key
$$;

create or replace function public.setting_int(p_key text, p_default integer) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::integer from settings where key = p_key), p_default)
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from profiles where id = auth.uid()), 'anon')
$$;

create or replace function public.is_staff() returns boolean
language sql stable as $$ select public.my_role() in ('staff', 'admin', 'super_admin') $$;

create or replace function public.is_admin() returns boolean
language sql stable as $$ select public.my_role() in ('admin', 'super_admin') $$;

create or replace function public.is_super_admin() returns boolean
language sql stable as $$ select public.my_role() = 'super_admin' $$;

create or replace function public.email_domain_allowed(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_email is not null and exists (
    select 1
    from jsonb_array_elements_text(
      coalesce(get_setting('allowed_email_domains'), '["sis.hust.edu.vn", "hust.edu.vn"]'::jsonb)
    ) as d(domain)
    where lower(p_email) like '%@' || lower(d.domain)
  )
$$;

create or replace function public.audit(
  p_action text, p_entity text, p_entity_id text, p_before jsonb, p_after jsonb
) returns void
language sql security definer set search_path = public as $$
  insert into audit_logs (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), p_action, p_entity, p_entity_id, p_before, p_after)
$$;

create or replace function public.enqueue_email(p_to text, p_template text, p_payload jsonb) returns void
language sql security definer set search_path = public as $$
  insert into email_outbox (to_email, template, payload) values (p_to, p_template, p_payload)
$$;

create or replace function public.require_user() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then perform app_raise('AUTH_REQUIRED'); end if;
  select email into v_email from profiles where id = v_uid;
  if v_email is null then perform app_raise('PROFILE_MISSING'); end if;
  if not email_domain_allowed(v_email) then perform app_raise('NOT_HUST'); end if;
  return v_uid;
end $$;

create or replace function public.require_role(p_min text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  v_role text := my_role();
  v_rank int := case v_role when 'staff' then 1 when 'admin' then 2 when 'super_admin' then 3 else 0 end;
  v_need int := case p_min when 'staff' then 1 when 'admin' then 2 when 'super_admin' then 3 else 0 end;
begin
  if v_rank < v_need then perform app_raise('FORBIDDEN'); end if;
  return v_uid;
end $$;

create or replace function public.gen_reg_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  -- 32 ký tự, bỏ 0/O/1/I
  v_code text;
  v_bytes bytea;
  i int;
begin
  loop
    v_code := '';
    -- 6 byte đầu của UUID v4 là ngẫu nhiên; gen_random_uuid() có sẵn trong Postgres,
    -- không phụ thuộc pgcrypto (Supabase đặt pgcrypto ở schema extensions).
    v_bytes := substring(uuid_send(gen_random_uuid()) from 1 for 6);
    for i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from registrations where code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function public.transfer_content(p_code text) returns text
language sql immutable as $$ select 'MOS ' || p_code $$;

create or replace function public.profile_complete(p public.profiles) returns boolean
language sql immutable as $$
  select p.full_name is not null and p.dob is not null and p.gender is not null
     and p.id_number is not null and p.phone is not null and p.student_code is not null
     and p.consent_at is not null
$$;

create or replace function public.session_accepting(s public.sessions) returns boolean
language sql stable as $$
  select s.status = 'open' and now() >= s.reg_opens_at and now() < s.reg_closes_at
$$;

create or replace function public.session_email_payload(p_reg public.registrations) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', p_reg.code,
    'registration_id', p_reg.id,
    'full_name', p.full_name,
    'subject', sj.name,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'venue', v.name || coalesce(' – ' || v.building, ''),
    'fee', p_reg.fee,
    'hold_expires_at', p_reg.hold_expires_at,
    'transfer_content', transfer_content(p_reg.code),
    'reason', p_reg.cancel_reason
  )
  from profiles p, sessions s, subjects sj, venues v
  where p.id = p_reg.user_id and s.id = p_reg.session_id
    and sj.id = p_reg.subject_id and v.id = s.venue_id
$$;

create or replace function public.notify_registration(p_reg public.registrations, p_template text) returns void
language sql security definer set search_path = public as $$
  select enqueue_email(
    (select email from profiles where id = p_reg.user_id),
    p_template,
    session_email_payload(p_reg)
  )
$$;

-- ---------------------------------------------------------------------
-- Hồ sơ
-- ---------------------------------------------------------------------
create or replace function public.ensure_profile() returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(auth.jwt() ->> 'email');
  v_name text := nullif(trim(coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name', '')), '');
  v_p profiles;
begin
  if v_uid is null then perform app_raise('AUTH_REQUIRED'); end if;
  if not email_domain_allowed(v_email) then perform app_raise('NOT_HUST'); end if;

  insert into profiles (id, email, full_name)
  values (v_uid, v_email, v_name)
  on conflict (id) do update set email = excluded.email
  returning * into v_p;

  if v_p.role <> 'super_admin' and v_email in (
    select lower(e) from jsonb_array_elements_text(coalesce(get_setting('bootstrap_super_admins'), '[]')) e
  ) then
    update profiles set role = 'super_admin' where id = v_uid returning * into v_p;
    perform audit('role.bootstrap', 'profile', v_uid::text, null, jsonb_build_object('role', 'super_admin'));
  end if;
  return v_p;
end $$;

create or replace function public.apply_profile_patch(p_old public.profiles, p_data jsonb) returns public.profiles
language plpgsql stable as $$
declare
  v public.profiles := p_old;
begin
  if p_data ? 'full_name' then
    v.full_name := nullif(regexp_replace(trim(p_data ->> 'full_name'), '\s+', ' ', 'g'), '');
  end if;
  if p_data ? 'dob' then v.dob := nullif(p_data ->> 'dob', '')::date; end if;
  if p_data ? 'gender' then v.gender := nullif(p_data ->> 'gender', ''); end if;
  if p_data ? 'id_type' then v.id_type := coalesce(nullif(p_data ->> 'id_type', ''), 'cccd'); end if;
  if p_data ? 'id_number' then v.id_number := nullif(upper(regexp_replace(p_data ->> 'id_number', '\s', '', 'g')), ''); end if;
  if p_data ? 'id_issued_date' then v.id_issued_date := nullif(p_data ->> 'id_issued_date', '')::date; end if;
  if p_data ? 'id_issued_place' then v.id_issued_place := nullif(trim(p_data ->> 'id_issued_place'), ''); end if;
  if p_data ? 'phone' then v.phone := nullif(regexp_replace(p_data ->> 'phone', '[\s.-]', '', 'g'), ''); end if;
  if p_data ? 'student_code' then v.student_code := nullif(trim(p_data ->> 'student_code'), ''); end if;
  if p_data ? 'school' then v.school := nullif(trim(p_data ->> 'school'), ''); end if;
  if p_data ? 'class_name' then v.class_name := nullif(trim(p_data ->> 'class_name'), ''); end if;
  return v;
end $$;

create or replace function public.save_profile_row(v public.profiles) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  r profiles;
begin
  if v.dob is not null and (v.dob > current_date - interval '10 years' or v.dob < date '1930-01-01') then
    perform app_raise('INVALID_DOB');
  end if;
  update profiles set
    full_name = v.full_name, dob = v.dob, gender = v.gender, id_type = v.id_type,
    id_number = v.id_number, id_issued_date = v.id_issued_date, id_issued_place = v.id_issued_place,
    phone = v.phone, student_code = v.student_code, school = v.school, class_name = v.class_name,
    consent_at = v.consent_at
  where id = v.id
  returning * into r;
  return r;
exception
  when unique_violation then perform app_raise('ID_NUMBER_TAKEN'); return null;
  when check_violation then perform app_raise('INVALID_INPUT', sqlerrm); return null;
end $$;

-- Thí sinh tự cập nhật hồ sơ. Khi đã có đăng ký đang chờ duyệt/đã xác nhận
-- thì họ tên, ngày sinh, giấy tờ bị khóa (FR-C05).
create or replace function public.update_my_profile(p_data jsonb) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  v_old profiles;
  v_new profiles;
begin
  select * into v_old from profiles where id = v_uid for update;
  v_new := apply_profile_patch(v_old, p_data);

  if exists (select 1 from registrations where user_id = v_uid and status in ('pending_review', 'confirmed'))
     and (v_new.full_name is distinct from v_old.full_name
          or v_new.dob is distinct from v_old.dob
          or v_new.id_type is distinct from v_old.id_type
          or v_new.id_number is distinct from v_old.id_number) then
    perform app_raise('PROFILE_LOCKED');
  end if;

  if coalesce((p_data ->> 'consent')::boolean, false) and v_old.consent_at is null then
    v_new.consent_at := now();
  end if;
  return save_profile_row(v_new);
end $$;

create or replace function public.admin_update_profile(p_user uuid, p_data jsonb) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_old profiles;
  v_new profiles;
begin
  perform require_role('admin');
  select * into v_old from profiles where id = p_user for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  v_new := save_profile_row(apply_profile_patch(v_old, p_data));
  perform audit('profile.admin_update', 'profile', p_user::text, to_jsonb(v_old), to_jsonb(v_new));
  return v_new;
end $$;

-- ---------------------------------------------------------------------
-- Giữ chỗ hết hạn & danh sách chờ (gọi khi đã khóa dòng ca thi)
-- ---------------------------------------------------------------------
create or replace function public.expire_session_holds(p_session uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  r registrations;
  n int := 0;
begin
  for r in
    select * from registrations
    where session_id = p_session and status = 'held' and hold_expires_at <= now()
    for update skip locked
  loop
    update registrations set status = 'expired', hold_expires_at = null where id = r.id returning * into r;
    update waitlist set status = 'expired' where registration_id = r.id and status = 'invited';
    perform notify_registration(r, 'hold_expired');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.process_waitlist(p_session uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s sessions;
  w waitlist;
  r registrations;
  v_fee int;
  v_hours int := setting_int('waitlist_hold_hours', 12);
  n int := 0;
begin
  select * into s from sessions where id = p_session for update;
  if not found or not s.waitlist_enabled or not session_accepting(s) then return 0; end if;

  loop
    exit when s.seats_taken >= s.capacity;

    select * into w from waitlist
    where session_id = p_session and status = 'waiting'
    order by created_at
    for update skip locked
    limit 1;
    exit when not found;

    -- Người trong hàng chờ đã có đăng ký môn này hoặc trùng giờ: bỏ qua
    if exists (
      select 1 from registrations x join sessions xs on xs.id = x.session_id
      where x.user_id = w.user_id and is_active_status(x.status)
        and (x.subject_id = w.subject_id
             or tstzrange(xs.starts_at, xs.ends_at) && tstzrange(s.starts_at, s.ends_at))
    ) then
      update waitlist set status = 'skipped' where id = w.id;
      continue;
    end if;

    -- Không chờ khóa hồ sơ của người đang thao tác khác (tránh deadlock)
    perform 1 from profiles where id = w.user_id for update skip locked;
    if not found then exit; end if;

    select coalesce(s.fee, default_fee) into v_fee from subjects where id = w.subject_id;
    insert into registrations (code, user_id, session_id, subject_id, status, hold_expires_at, fee, source, snapshot)
    values (gen_reg_code(), w.user_id, p_session, w.subject_id, 'held',
            least(now() + make_interval(hours => v_hours), s.reg_closes_at),
            v_fee, 'waitlist', (select to_jsonb(p) from profiles p where p.id = w.user_id))
    returning * into r;

    update waitlist set status = 'invited', registration_id = r.id, invited_at = now() where id = w.id;
    perform notify_registration(r, 'waitlist_invited');
    n := n + 1;

    select * into s from sessions where id = p_session;
  end loop;
  return n;
end $$;

-- Chạy định kỳ (pg_cron mỗi phút): trả slot giữ chỗ quá hạn, mời danh sách chờ.
create or replace function public.expire_holds() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid;
  n int := 0;
begin
  for v_sid in
    select distinct session_id from registrations where status = 'held' and hold_expires_at <= now()
  loop
    perform 1 from sessions where id = v_sid for update;
    n := n + expire_session_holds(v_sid);
    perform process_waitlist(v_sid);
  end loop;
  -- Ca vừa có chỗ trống vì lý do khác (vd. tăng slot) mà còn người chờ
  for v_sid in
    select distinct w.session_id from waitlist w join sessions s on s.id = w.session_id
    where w.status = 'waiting' and s.seats_taken < s.capacity and session_accepting(s)
  loop
    perform process_waitlist(v_sid);
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Thí sinh: giữ chỗ, hủy, nộp biên lai, danh sách chờ
-- ---------------------------------------------------------------------
create or replace function public.reserve_slot(p_session uuid, p_subject uuid) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  p profiles;
  s sessions;
  sj subjects;
  r registrations;
begin
  -- Khóa hồ sơ trước: các yêu cầu của cùng một người chạy tuần tự
  select * into p from profiles where id = v_uid for update;
  if not profile_complete(p) then perform app_raise('PROFILE_INCOMPLETE'); end if;

  select * into s from sessions where id = p_session for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if not session_accepting(s) then perform app_raise('SESSION_NOT_OPEN'); end if;

  select * into sj from subjects where id = p_subject and active;
  if not found or not exists (
    select 1 from session_subjects where session_id = p_session and subject_id = p_subject
  ) then
    perform app_raise('SUBJECT_NOT_IN_SESSION');
  end if;

  if exists (
    select 1 from registrations where user_id = v_uid and subject_id = p_subject and is_active_status(status)
  ) then
    perform app_raise('DUPLICATE');
  end if;

  if exists (
    select 1 from registrations x join sessions xs on xs.id = x.session_id
    where x.user_id = v_uid and is_active_status(x.status)
      and tstzrange(xs.starts_at, xs.ends_at) && tstzrange(s.starts_at, s.ends_at)
  ) then
    perform app_raise('OVERLAP');
  end if;

  -- Trả các slot giữ chỗ đã quá hạn của ca này, ưu tiên người trong danh sách chờ
  perform expire_session_holds(p_session);
  perform process_waitlist(p_session);
  select * into s from sessions where id = p_session;
  if s.seats_taken >= s.capacity then perform app_raise('FULL'); end if;

  begin
    insert into registrations (code, user_id, session_id, subject_id, status, hold_expires_at, fee, snapshot)
    values (gen_reg_code(), v_uid, p_session, p_subject, 'held',
            now() + make_interval(mins => setting_int('hold_minutes', 15)),
            coalesce(s.fee, sj.default_fee), to_jsonb(p))
    returning * into r;
  exception when unique_violation then
    perform app_raise('DUPLICATE');
  end;

  perform notify_registration(r, 'hold_created');
  return r;
end $$;

create or replace function public.cancel_my_registration(p_id uuid) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  v_sid uuid;
  r registrations;
begin
  select session_id into v_sid from registrations where id = p_id and user_id = v_uid;
  if not found then perform app_raise('NOT_FOUND'); end if;
  perform 1 from sessions where id = v_sid for update;

  select * into r from registrations where id = p_id for update;
  if r.status <> 'held' then perform app_raise('CANNOT_CANCEL'); end if;

  update registrations set status = 'cancelled', hold_expires_at = null, cancel_reason = 'Thí sinh tự hủy'
  where id = p_id returning * into r;
  update waitlist set status = 'cancelled' where registration_id = p_id and status = 'invited';
  perform process_waitlist(v_sid);
  return r;
end $$;

create or replace function public.submit_receipt(p_id uuid, p_path text) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  v_sid uuid;
  r registrations;
begin
  if p_path is null or p_path not like v_uid::text || '/%' then perform app_raise('INVALID_INPUT'); end if;

  select session_id into v_sid from registrations where id = p_id and user_id = v_uid;
  if not found then perform app_raise('NOT_FOUND'); end if;
  perform 1 from sessions where id = v_sid for update;
  select * into r from registrations where id = p_id for update;

  if r.status = 'pending_review' then
    update payments set receipt_path = p_path, created_at = now()
    where registration_id = p_id and status = 'review';
    return r;
  end if;
  if r.status <> 'held' then perform app_raise('INVALID_STATE'); end if;
  if r.hold_expires_at <= now() then
    perform expire_session_holds(v_sid);
    perform app_raise('HOLD_EXPIRED');
  end if;

  update registrations set status = 'pending_review', hold_expires_at = null
  where id = p_id returning * into r;
  insert into payments (registration_id, amount, method, receipt_path, transfer_content, status)
  values (p_id, r.fee, 'receipt', p_path, transfer_content(r.code), 'review');
  update waitlist set status = 'cancelled' where registration_id = p_id and status = 'invited';
  return r;
end $$;

create or replace function public.join_waitlist(p_session uuid, p_subject uuid) returns public.waitlist
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  p profiles;
  s sessions;
  w waitlist;
begin
  select * into p from profiles where id = v_uid;
  if not profile_complete(p) then perform app_raise('PROFILE_INCOMPLETE'); end if;
  select * into s from sessions where id = p_session;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if not session_accepting(s) then perform app_raise('SESSION_NOT_OPEN'); end if;
  if not s.waitlist_enabled then perform app_raise('WAITLIST_DISABLED'); end if;
  if s.seats_taken < s.capacity then perform app_raise('SLOTS_AVAILABLE'); end if;
  if not exists (select 1 from session_subjects where session_id = p_session and subject_id = p_subject) then
    perform app_raise('SUBJECT_NOT_IN_SESSION');
  end if;
  if exists (
    select 1 from registrations where user_id = v_uid and subject_id = p_subject and is_active_status(status)
  ) then
    perform app_raise('DUPLICATE');
  end if;
  begin
    insert into waitlist (session_id, subject_id, user_id) values (p_session, p_subject, v_uid)
    returning * into w;
  exception when unique_violation then
    perform app_raise('ALREADY_WAITING');
  end;
  return w;
end $$;

create or replace function public.leave_waitlist(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
begin
  update waitlist set status = 'cancelled' where id = p_id and user_id = v_uid and status = 'waiting';
  if not found then perform app_raise('NOT_FOUND'); end if;
end $$;

-- ---------------------------------------------------------------------
-- Thanh toán
-- ---------------------------------------------------------------------
create or replace function public.admin_review_payment(p_id uuid, p_approve boolean, p_reason text default null)
returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  v_sid uuid;
  r registrations;
  v_before jsonb;
begin
  select session_id into v_sid from registrations where id = p_id;
  if not found then perform app_raise('NOT_FOUND'); end if;
  perform 1 from sessions where id = v_sid for update;
  select * into r from registrations where id = p_id for update;
  v_before := to_jsonb(r);
  if r.status not in ('held', 'pending_review') then perform app_raise('INVALID_STATE'); end if;

  if p_approve then
    update registrations set status = 'confirmed', confirmed_at = now(), hold_expires_at = null
    where id = p_id returning * into r;
    update payments set status = 'paid', reviewed_by = v_admin, reviewed_at = now()
    where registration_id = p_id and status = 'review';
    if not found then
      insert into payments (registration_id, amount, method, transfer_content, status, reviewed_by, reviewed_at)
      values (p_id, r.fee, 'manual', transfer_content(r.code), 'paid', v_admin, now());
    end if;
    perform notify_registration(r, 'confirmed');
  else
    if nullif(trim(coalesce(p_reason, '')), '') is null then perform app_raise('REASON_REQUIRED'); end if;
    update registrations set status = 'rejected', hold_expires_at = null, cancel_reason = trim(p_reason)
    where id = p_id returning * into r;
    update payments set status = 'rejected', reviewed_by = v_admin, reviewed_at = now(), reject_reason = trim(p_reason)
    where registration_id = p_id and status = 'review';
    perform notify_registration(r, 'rejected');
    perform process_waitlist(v_sid);
  end if;
  update waitlist set status = 'cancelled' where registration_id = p_id and status = 'invited';
  perform audit(case when p_approve then 'payment.approve' else 'payment.reject' end,
                'registration', p_id::text, v_before, to_jsonb(r));
  return r;
end $$;

-- Gọi từ webhook ngân hàng (chỉ server với quyền hệ thống). Idempotent theo provider_tx_id.
create or replace function public.confirm_bank_transfer(
  p_provider_tx_id text, p_amount integer, p_content text, p_raw jsonb
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_sid uuid;
  r registrations;
  s sessions;
begin
  if exists (select 1 from payments where provider_tx_id = p_provider_tx_id) then
    return 'duplicate';
  end if;

  v_code := (regexp_match(upper(coalesce(p_content, '')), 'MOS\s*([2-9A-HJ-NP-Z]{6})'))[1];
  if v_code is not null then
    select session_id into v_sid from registrations where code = v_code;
  end if;
  if v_sid is null then
    insert into payments (registration_id, amount, method, provider_tx_id, transfer_content, status, raw)
    values (null, p_amount, 'bank_webhook', p_provider_tx_id, p_content, 'unmatched', p_raw);
    return 'unmatched';
  end if;

  select * into s from sessions where id = v_sid for update;
  select * into r from registrations where code = v_code for update;

  if r.status in ('held', 'pending_review') and p_amount >= r.fee and s.status <> 'finalized' then
    update registrations set status = 'confirmed', confirmed_at = now(), hold_expires_at = null
    where id = r.id returning * into r;
    -- Nếu thí sinh đã tải biên lai thì gộp vào bản ghi đó, tránh tính tiền hai lần
    update payments set status = 'paid', amount = p_amount, provider_tx_id = p_provider_tx_id,
      reviewed_at = now(), raw = p_raw
    where registration_id = r.id and status = 'review';
    if not found then
      insert into payments (registration_id, amount, method, provider_tx_id, transfer_content, status, raw)
      values (r.id, p_amount, 'bank_webhook', p_provider_tx_id, p_content, 'paid', p_raw);
    end if;
    update waitlist set status = 'cancelled' where registration_id = r.id and status = 'invited';
    perform notify_registration(r, 'confirmed');
    perform audit('payment.webhook_confirm', 'registration', r.id::text, null, jsonb_build_object('amount', p_amount));
    return 'confirmed';
  end if;

  insert into payments (registration_id, amount, method, provider_tx_id, transfer_content, status, raw)
  values (r.id, p_amount, 'bank_webhook', p_provider_tx_id, p_content, 'unmatched', p_raw);
  return 'needs_review';
end $$;

create or replace function public.admin_record_refund(p_payment uuid, p_amount integer, p_note text)
returns public.payments
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  v payments;
begin
  select * into v from payments where id = p_payment for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if v.status not in ('paid', 'unmatched') or p_amount <= 0 or p_amount > v.amount then
    perform app_raise('INVALID_INPUT');
  end if;
  update payments set status = 'refunded', refunded_amount = p_amount,
    reject_reason = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = v_admin, reviewed_at = now()
  where id = p_payment returning * into v;
  perform audit('payment.refund', 'payment', p_payment::text, null, to_jsonb(v));
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Quản trị ca thi & slot
-- ---------------------------------------------------------------------
create or replace function public.admin_save_session(p_id uuid, p_data jsonb) returns public.sessions
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  s sessions;
  v_before jsonb;
  v_venue venues;
  v_subjects uuid[];
  v_cap int;
begin
  select array_agg(x::uuid) into v_subjects from jsonb_array_elements_text(p_data -> 'subject_ids') x;
  if v_subjects is null or array_length(v_subjects, 1) = 0 then perform app_raise('SUBJECT_REQUIRED'); end if;
  select * into v_venue from venues where id = (p_data ->> 'venue_id')::uuid;
  if not found then perform app_raise('NOT_FOUND', 'venue'); end if;

  if p_id is null then
    v_cap := (p_data ->> 'capacity')::int;
    if v_cap is null or v_cap < 0 then perform app_raise('INVALID_INPUT', 'capacity'); end if;
    if v_cap > v_venue.max_capacity and not is_super_admin() then perform app_raise('ABOVE_ROOM'); end if;
    insert into sessions (venue_id, starts_at, ends_at, capacity, fee, reg_opens_at, reg_closes_at,
                          waitlist_enabled, note, created_by, status)
    values (v_venue.id, (p_data ->> 'starts_at')::timestamptz, (p_data ->> 'ends_at')::timestamptz, v_cap,
            nullif(p_data ->> 'fee', '')::int, (p_data ->> 'reg_opens_at')::timestamptz,
            (p_data ->> 'reg_closes_at')::timestamptz, coalesce((p_data ->> 'waitlist_enabled')::boolean, true),
            nullif(trim(coalesce(p_data ->> 'note', '')), ''), v_admin, 'draft')
    returning * into s;
  else
    select * into s from sessions where id = p_id for update;
    if not found then perform app_raise('NOT_FOUND'); end if;
    if s.status in ('finalized', 'cancelled') then perform app_raise('LOCKED'); end if;
    v_before := to_jsonb(s);
    if exists (
      select 1 from registrations
      where session_id = p_id and is_active_status(status) and subject_id <> all (v_subjects)
    ) then
      perform app_raise('SUBJECT_IN_USE');
    end if;
    if v_venue.id <> s.venue_id and s.capacity > v_venue.max_capacity and not is_super_admin() then
      perform app_raise('ABOVE_ROOM');
    end if;
    update sessions set
      venue_id = v_venue.id,
      starts_at = (p_data ->> 'starts_at')::timestamptz,
      ends_at = (p_data ->> 'ends_at')::timestamptz,
      fee = nullif(p_data ->> 'fee', '')::int,
      reg_opens_at = (p_data ->> 'reg_opens_at')::timestamptz,
      reg_closes_at = (p_data ->> 'reg_closes_at')::timestamptz,
      waitlist_enabled = coalesce((p_data ->> 'waitlist_enabled')::boolean, waitlist_enabled),
      note = nullif(trim(coalesce(p_data ->> 'note', '')), ''),
      version = version + 1
    where id = p_id returning * into s;
    delete from session_subjects where session_id = p_id and subject_id <> all (v_subjects);
  end if;

  insert into session_subjects (session_id, subject_id)
  select s.id, x from unnest(v_subjects) x
  on conflict do nothing;

  perform audit(case when p_id is null then 'session.create' else 'session.update' end,
                'session', s.id::text, v_before, to_jsonb(s));
  return s;
exception
  when check_violation then perform app_raise('INVALID_INPUT', sqlerrm); return null;
  when foreign_key_violation then perform app_raise('NOT_FOUND', sqlerrm); return null;
end $$;

create or replace function public.capacity_problem(s public.sessions, p_new integer) returns text
language sql stable security definer set search_path = public as $$
  select case
    when s.status in ('finalized', 'cancelled') then 'LOCKED'
    when p_new < 0 then 'INVALID_INPUT'
    when p_new < s.seats_taken then 'BELOW_TAKEN'
    when p_new > (select max_capacity from venues where id = s.venue_id) and not is_super_admin() then 'ABOVE_ROOM'
    else null
  end
$$;

create or replace function public.admin_set_capacity(p_id uuid, p_capacity integer, p_expected_version integer)
returns public.sessions
language plpgsql security definer set search_path = public as $$
declare
  s sessions;
  v_old int;
  v_problem text;
begin
  perform require_role('admin');
  select * into s from sessions where id = p_id for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if p_expected_version is not null and s.version <> p_expected_version then
    perform app_raise('STALE', s.capacity::text);
  end if;
  v_problem := capacity_problem(s, p_capacity);
  if v_problem is not null then perform app_raise(v_problem, s.seats_taken::text); end if;
  v_old := s.capacity;
  update sessions set capacity = p_capacity, version = version + 1 where id = p_id returning * into s;
  perform audit('session.capacity', 'session', p_id::text,
                jsonb_build_object('capacity', v_old), jsonb_build_object('capacity', p_capacity));
  perform process_waitlist(p_id);
  select * into s from sessions where id = p_id;
  return s;
end $$;

-- Chỉnh slot nhiều ca: p_apply=false để xem trước; p_apply=true chỉ áp dụng khi mọi ca hợp lệ.
create or replace function public.admin_bulk_capacity(p_ids uuid[], p_mode text, p_value integer, p_apply boolean)
returns table (session_id uuid, old_capacity integer, new_capacity integer, seats_taken integer, problem text)
language plpgsql security definer set search_path = public as $$
declare
  s sessions;
  v_new int;
  v_rows jsonb := '[]'::jsonb;
  v_bad boolean := false;
  v_item jsonb;
begin
  perform require_role('admin');
  if p_mode not in ('set', 'delta') then perform app_raise('INVALID_INPUT'); end if;
  for s in select * from sessions where id = any (p_ids) order by id for update loop
    v_new := case when p_mode = 'set' then p_value else s.capacity + p_value end;
    v_item := jsonb_build_object('session_id', s.id, 'old_capacity', s.capacity, 'new_capacity', v_new,
                                 'seats_taken', s.seats_taken, 'problem', capacity_problem(s, v_new));
    if v_item ->> 'problem' is not null then v_bad := true; end if;
    v_rows := v_rows || v_item;
  end loop;

  if p_apply then
    if v_bad then perform app_raise('BULK_INVALID'); end if;
    for v_item in select * from jsonb_array_elements(v_rows) loop
      update sessions set capacity = (v_item ->> 'new_capacity')::int, version = version + 1
      where id = (v_item ->> 'session_id')::uuid;
      perform audit('session.capacity', 'session', v_item ->> 'session_id',
                    jsonb_build_object('capacity', (v_item ->> 'old_capacity')::int),
                    jsonb_build_object('capacity', (v_item ->> 'new_capacity')::int, 'bulk', true));
      perform process_waitlist((v_item ->> 'session_id')::uuid);
    end loop;
  end if;

  return query
    select (x ->> 'session_id')::uuid, (x ->> 'old_capacity')::int, (x ->> 'new_capacity')::int,
           (x ->> 'seats_taken')::int, x ->> 'problem'
    from jsonb_array_elements(v_rows) x;
end $$;

create or replace function public.admin_set_session_status(p_id uuid, p_status text, p_reason text default null)
returns public.sessions
language plpgsql security definer set search_path = public as $$
declare
  s sessions;
  v_old text;
  r registrations;
begin
  perform require_role('admin');
  select * into s from sessions where id = p_id for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  v_old := s.status;

  if not (
       (v_old = 'draft' and p_status in ('open', 'cancelled'))
    or (v_old = 'open' and p_status in ('paused', 'closed', 'cancelled'))
    or (v_old = 'paused' and p_status in ('open', 'closed', 'cancelled'))
    or (v_old = 'closed' and p_status in ('open', 'cancelled'))
  ) then
    perform app_raise('INVALID_TRANSITION', v_old || '->' || p_status);
  end if;

  if p_status = 'cancelled' then
    if nullif(trim(coalesce(p_reason, '')), '') is null then perform app_raise('REASON_REQUIRED'); end if;
    for r in select * from registrations where session_id = p_id and is_active_status(status) for update loop
      update registrations set status = 'cancelled', hold_expires_at = null,
        cancel_reason = 'CLB hủy ca thi: ' || trim(p_reason)
      where id = r.id returning * into r;
      perform notify_registration(r, 'session_cancelled');
    end loop;
    update waitlist set status = 'cancelled' where session_id = p_id and status in ('waiting', 'invited');
  end if;

  update sessions set status = p_status, version = version + 1 where id = p_id returning * into s;
  perform audit('session.status', 'session', p_id::text,
                jsonb_build_object('status', v_old), jsonb_build_object('status', p_status, 'reason', p_reason));
  if p_status = 'open' then perform process_waitlist(p_id); end if;
  return s;
end $$;

-- Chốt danh sách gửi IIG: khóa toàn bộ đăng ký của ca (BR-07)
create or replace function public.admin_finalize_session(p_id uuid) returns public.sessions
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  s sessions;
  v_pending int;
begin
  select * into s from sessions where id = p_id for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if s.status not in ('open', 'paused', 'closed') then perform app_raise('INVALID_TRANSITION'); end if;
  perform expire_session_holds(p_id);
  select count(*) into v_pending from registrations
  where session_id = p_id and status in ('held', 'pending_review');
  if v_pending > 0 then perform app_raise('HAS_PENDING', v_pending::text); end if;

  update sessions set status = 'finalized', finalized_at = now(), finalized_by = v_admin, version = version + 1
  where id = p_id returning * into s;
  update waitlist set status = 'cancelled' where session_id = p_id and status = 'waiting';
  perform audit('session.finalize', 'session', p_id::text, null,
                jsonb_build_object('confirmed', (select count(*) from registrations
                                                 where session_id = p_id and status = 'confirmed')));
  return s;
end $$;

create or replace function public.admin_unfinalize_session(p_id uuid, p_reason text) returns public.sessions
language plpgsql security definer set search_path = public as $$
declare
  s sessions;
begin
  perform require_role('super_admin');
  if nullif(trim(coalesce(p_reason, '')), '') is null then perform app_raise('REASON_REQUIRED'); end if;
  select * into s from sessions where id = p_id for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if s.status <> 'finalized' then perform app_raise('INVALID_TRANSITION'); end if;
  update sessions set status = 'closed', finalized_at = null, finalized_by = null, version = version + 1
  where id = p_id returning * into s;
  perform audit('session.unfinalize', 'session', p_id::text, null, jsonb_build_object('reason', p_reason));
  return s;
end $$;

-- ---------------------------------------------------------------------
-- Quản trị đăng ký
-- ---------------------------------------------------------------------
create or replace function public.admin_create_registration(
  p_email text, p_session uuid, p_subject uuid, p_note text default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := require_role('admin');
  p profiles;
  s sessions;
  sj subjects;
  r registrations;
begin
  select * into p from profiles where email = lower(trim(p_email)) for update;
  if not found then perform app_raise('USER_NOT_FOUND'); end if;
  if not profile_complete(p) then perform app_raise('PROFILE_INCOMPLETE'); end if;
  select * into s from sessions where id = p_session for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if s.status in ('finalized', 'cancelled', 'draft') then perform app_raise('LOCKED'); end if;
  select * into sj from subjects where id = p_subject;
  if not exists (select 1 from session_subjects where session_id = p_session and subject_id = p_subject) then
    perform app_raise('SUBJECT_NOT_IN_SESSION');
  end if;
  if exists (
    select 1 from registrations x join sessions xs on xs.id = x.session_id
    where x.user_id = p.id and is_active_status(x.status)
      and tstzrange(xs.starts_at, xs.ends_at) && tstzrange(s.starts_at, s.ends_at)
      and x.subject_id <> p_subject
  ) then
    perform app_raise('OVERLAP');
  end if;
  perform expire_session_holds(p_session);
  select * into s from sessions where id = p_session;
  if s.seats_taken >= s.capacity then perform app_raise('FULL'); end if;

  begin
    insert into registrations (code, user_id, session_id, subject_id, status, fee, source, confirmed_at,
                               admin_note, snapshot)
    values (gen_reg_code(), p.id, p_session, p_subject, 'confirmed', coalesce(s.fee, sj.default_fee), 'admin',
            now(), nullif(trim(coalesce(p_note, '')), ''), to_jsonb(p))
    returning * into r;
  exception when unique_violation then
    perform app_raise('DUPLICATE');
  end;
  insert into payments (registration_id, amount, method, transfer_content, status, reviewed_by, reviewed_at)
  values (r.id, r.fee, 'manual', transfer_content(r.code), 'paid', v_admin, now());
  perform notify_registration(r, 'confirmed');
  perform audit('registration.admin_create', 'registration', r.id::text, null, to_jsonb(r));
  return r;
end $$;

create or replace function public.admin_move_registration(p_id uuid, p_session uuid) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  r registrations;
  v_old_sid uuid;
  s_new sessions;
  s_old sessions;
  v_before jsonb;
begin
  perform require_role('admin');
  select session_id into v_old_sid from registrations where id = p_id;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if v_old_sid = p_session then perform app_raise('INVALID_INPUT'); end if;
  -- khóa hai ca theo thứ tự id
  perform 1 from sessions where id in (v_old_sid, p_session) order by id for update;
  select * into s_old from sessions where id = v_old_sid;
  select * into s_new from sessions where id = p_session;
  if s_new.id is null then perform app_raise('NOT_FOUND'); end if;
  if s_old.status = 'finalized' or s_new.status in ('finalized', 'cancelled', 'draft') then
    perform app_raise('LOCKED');
  end if;

  select * into r from registrations where id = p_id for update;
  v_before := to_jsonb(r);
  if not is_active_status(r.status) then perform app_raise('INVALID_STATE'); end if;
  if not exists (select 1 from session_subjects where session_id = p_session and subject_id = r.subject_id) then
    perform app_raise('SUBJECT_NOT_IN_SESSION');
  end if;
  if exists (
    select 1 from registrations x join sessions xs on xs.id = x.session_id
    where x.user_id = r.user_id and x.id <> r.id and is_active_status(x.status)
      and tstzrange(xs.starts_at, xs.ends_at) && tstzrange(s_new.starts_at, s_new.ends_at)
  ) then
    perform app_raise('OVERLAP');
  end if;
  perform expire_session_holds(p_session);
  select * into s_new from sessions where id = p_session;
  if s_new.seats_taken >= s_new.capacity then perform app_raise('FULL'); end if;

  update registrations set session_id = p_session where id = p_id returning * into r;
  perform notify_registration(r, 'moved');
  perform audit('registration.move', 'registration', p_id::text, v_before, to_jsonb(r));
  perform process_waitlist(v_old_sid);
  return r;
end $$;

create or replace function public.admin_cancel_registration(p_id uuid, p_reason text) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  r registrations;
  v_sid uuid;
  v_before jsonb;
begin
  perform require_role('admin');
  if nullif(trim(coalesce(p_reason, '')), '') is null then perform app_raise('REASON_REQUIRED'); end if;
  select session_id into v_sid from registrations where id = p_id;
  if not found then perform app_raise('NOT_FOUND'); end if;
  perform 1 from sessions where id = v_sid and status <> 'finalized' for update;
  if not found then perform app_raise('LOCKED'); end if;
  select * into r from registrations where id = p_id for update;
  v_before := to_jsonb(r);
  if not is_active_status(r.status) then perform app_raise('INVALID_STATE'); end if;
  update registrations set status = 'cancelled', hold_expires_at = null, cancel_reason = trim(p_reason)
  where id = p_id returning * into r;
  update payments set status = 'rejected', reject_reason = trim(p_reason) where registration_id = p_id and status = 'review';
  update waitlist set status = 'cancelled' where registration_id = p_id and status = 'invited';
  perform notify_registration(r, 'cancelled_by_admin');
  perform audit('registration.cancel', 'registration', p_id::text, v_before, to_jsonb(r));
  perform process_waitlist(v_sid);
  return r;
end $$;

create or replace function public.admin_set_note(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('admin');
  update registrations set admin_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
  if not found then perform app_raise('NOT_FOUND'); end if;
end $$;

create or replace function public.check_in(p_id uuid, p_attendance text) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_role('staff');
  r registrations;
begin
  if p_attendance not in ('present', 'absent') then perform app_raise('INVALID_INPUT'); end if;
  select * into r from registrations where id = p_id for update;
  if not found then perform app_raise('NOT_FOUND'); end if;
  if r.status <> 'confirmed' then perform app_raise('INVALID_STATE'); end if;
  update registrations set attendance = p_attendance, checked_in_at = now(), checked_in_by = v_uid
  where id = p_id returning * into r;
  perform audit('registration.check_in', 'registration', p_id::text, null,
                jsonb_build_object('attendance', p_attendance));
  return r;
end $$;

-- ---------------------------------------------------------------------
-- Danh mục, tài khoản, cấu hình
-- ---------------------------------------------------------------------
create or replace function public.admin_save_subject(p_id uuid, p_data jsonb) returns public.subjects
language plpgsql security definer set search_path = public as $$
declare
  v subjects;
  v_before jsonb;
begin
  perform require_role('admin');
  if p_id is null then
    insert into subjects (code, name, app, version, level, default_fee, requires_subject_id, active, sort_order)
    values (upper(trim(p_data ->> 'code')), trim(p_data ->> 'name'), p_data ->> 'app', p_data ->> 'version',
            p_data ->> 'level', (p_data ->> 'default_fee')::int, nullif(p_data ->> 'requires_subject_id', '')::uuid,
            coalesce((p_data ->> 'active')::boolean, true), coalesce((p_data ->> 'sort_order')::int, 0))
    returning * into v;
  else
    select to_jsonb(x) into v_before from subjects x where id = p_id;
    update subjects set code = upper(trim(p_data ->> 'code')), name = trim(p_data ->> 'name'),
      app = p_data ->> 'app', version = p_data ->> 'version', level = p_data ->> 'level',
      default_fee = (p_data ->> 'default_fee')::int,
      requires_subject_id = nullif(p_data ->> 'requires_subject_id', '')::uuid,
      active = coalesce((p_data ->> 'active')::boolean, true),
      sort_order = coalesce((p_data ->> 'sort_order')::int, 0)
    where id = p_id returning * into v;
    if not found then perform app_raise('NOT_FOUND'); end if;
  end if;
  perform audit(case when p_id is null then 'subject.create' else 'subject.update' end,
                'subject', v.id::text, v_before, to_jsonb(v));
  return v;
exception
  when unique_violation then perform app_raise('CODE_TAKEN'); return null;
  when check_violation or not_null_violation then perform app_raise('INVALID_INPUT', sqlerrm); return null;
end $$;

create or replace function public.admin_save_venue(p_id uuid, p_data jsonb) returns public.venues
language plpgsql security definer set search_path = public as $$
declare
  v venues;
  v_before jsonb;
begin
  perform require_role('admin');
  if p_id is null then
    insert into venues (name, building, max_capacity, note, active)
    values (trim(p_data ->> 'name'), nullif(trim(coalesce(p_data ->> 'building', '')), ''),
            (p_data ->> 'max_capacity')::int, nullif(trim(coalesce(p_data ->> 'note', '')), ''),
            coalesce((p_data ->> 'active')::boolean, true))
    returning * into v;
  else
    select to_jsonb(x) into v_before from venues x where id = p_id;
    update venues set name = trim(p_data ->> 'name'),
      building = nullif(trim(coalesce(p_data ->> 'building', '')), ''),
      max_capacity = (p_data ->> 'max_capacity')::int,
      note = nullif(trim(coalesce(p_data ->> 'note', '')), ''),
      active = coalesce((p_data ->> 'active')::boolean, true)
    where id = p_id returning * into v;
    if not found then perform app_raise('NOT_FOUND'); end if;
  end if;
  perform audit(case when p_id is null then 'venue.create' else 'venue.update' end,
                'venue', v.id::text, v_before, to_jsonb(v));
  return v;
exception
  when check_violation or not_null_violation then perform app_raise('INVALID_INPUT', sqlerrm); return null;
end $$;

create or replace function public.admin_set_role(p_email text, p_role text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  p profiles;
  v_old text;
begin
  perform require_role('super_admin');
  if p_role not in ('candidate', 'staff', 'admin', 'super_admin') then perform app_raise('INVALID_INPUT'); end if;
  select * into p from profiles where email = lower(trim(p_email)) for update;
  if not found then perform app_raise('USER_NOT_FOUND'); end if;
  v_old := p.role;
  if v_old = 'super_admin' and p_role <> 'super_admin'
     and (select count(*) from profiles where role = 'super_admin') <= 1 then
    perform app_raise('LAST_SUPER_ADMIN');
  end if;
  update profiles set role = p_role where id = p.id returning * into p;
  perform audit('role.set', 'profile', p.id::text, jsonb_build_object('role', v_old), jsonb_build_object('role', p_role));
  return p;
end $$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
begin
  if p_key in ('allowed_email_domains', 'bootstrap_super_admins', 'hold_minutes', 'waitlist_hold_hours') then
    perform require_role('super_admin');
  else
    perform require_role('admin');
  end if;
  if p_key = 'allowed_email_domains' and (jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) = 0) then
    perform app_raise('INVALID_INPUT');
  end if;
  if p_key in ('hold_minutes', 'waitlist_hold_hours') and
     (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::int < 1) then
    perform app_raise('INVALID_INPUT');
  end if;
  select value into v_before from settings where key = p_key;
  insert into settings (key, value, updated_at, updated_by) values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  perform audit('setting.update', 'setting', p_key, v_before, p_value);
end $$;

-- Hàng đợi email: lấy một lô để gửi (hệ thống)
create or replace function public.claim_emails(p_limit integer) returns setof public.email_outbox
language sql security definer set search_path = public as $$
  update email_outbox set status = 'sending', attempts = attempts + 1
  where id in (
    select id from email_outbox
    where (status = 'pending' and send_after <= now())
       or (status = 'sending' and send_after <= now() - interval '10 minutes')
    order by id
    for update skip locked
    limit p_limit
  )
  returning *
$$;

create or replace function public.finish_email(p_id bigint, p_ok boolean, p_error text) returns void
language sql security definer set search_path = public as $$
  update email_outbox set
    status = case when p_ok then 'sent' when attempts >= 5 then 'failed' else 'pending' end,
    sent_at = case when p_ok then now() end,
    last_error = p_error,
    send_after = case when p_ok then send_after else now() + make_interval(mins => attempts * 5) end
  where id = p_id
$$;

-- Nhắc lịch thi ngày mai (gọi bởi cron hằng ngày)
create or replace function public.enqueue_exam_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  r registrations;
  n int := 0;
begin
  for r in
    select x.* from registrations x join sessions s on s.id = x.session_id
    where x.status = 'confirmed'
      and (s.starts_at at time zone 'Asia/Ho_Chi_Minh')::date
          = ((now() at time zone 'Asia/Ho_Chi_Minh')::date + 1)
      and not exists (
        select 1 from email_outbox o
        where o.template = 'reminder' and o.payload ->> 'registration_id' = x.id::text
      )
  loop
    perform notify_registration(r, 'reminder');
    n := n + 1;
  end loop;
  return n;
end $$;
