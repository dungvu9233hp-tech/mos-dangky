-- =====================================================================
-- MOS registration – schema
-- Chạy trên Supabase (Postgres 15+). Mọi thời gian lưu timestamptz (UTC).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Cấu hình hệ thống (admin sửa trên giao diện)
-- ---------------------------------------------------------------------
create table public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- ---------------------------------------------------------------------
-- Hồ sơ người dùng (1-1 với auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text not null unique,
  full_name        text,
  dob              date,
  gender           text check (gender in ('male', 'female')),
  id_type          text not null default 'cccd' check (id_type in ('cccd', 'passport')),
  id_number        text,
  id_issued_date   date,
  id_issued_place  text,
  phone            text,
  student_code     text,
  school           text,
  class_name       text,
  role             text not null default 'candidate'
                   check (role in ('candidate', 'staff', 'admin', 'super_admin')),
  consent_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint profiles_cccd_format check (
    id_number is null or id_type <> 'cccd' or id_number ~ '^[0-9]{12}$'
  ),
  constraint profiles_phone_format check (phone is null or phone ~ '^0[0-9]{9}$')
);
create unique index profiles_id_number_key on public.profiles (id_type, id_number)
  where id_number is not null;

-- ---------------------------------------------------------------------
-- Danh mục môn thi, phòng thi
-- ---------------------------------------------------------------------
create table public.subjects (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  name                text not null,
  app                 text not null check (app in ('word', 'excel', 'powerpoint', 'outlook', 'access')),
  version             text not null check (version in ('2016', '2019', '365')),
  level               text not null check (level in ('specialist', 'expert')),
  default_fee         integer not null check (default_fee >= 0),
  requires_subject_id uuid references public.subjects (id),
  active              boolean not null default true,
  sort_order          integer not null default 0,
  created_at          timestamptz not null default now()
);

create table public.venues (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  building     text,
  max_capacity integer not null check (max_capacity > 0),
  note         text,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Ca thi
-- seats_taken do trigger duy trì; CHECK seats_taken <= capacity là chốt
-- chặn cuối cùng chống vượt slot.
-- ---------------------------------------------------------------------
create table public.sessions (
  id               uuid primary key default gen_random_uuid(),
  venue_id         uuid not null references public.venues (id),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  capacity         integer not null check (capacity >= 0),
  seats_taken      integer not null default 0 check (seats_taken >= 0),
  fee              integer check (fee >= 0),
  reg_opens_at     timestamptz not null,
  reg_closes_at    timestamptz not null,
  status           text not null default 'draft'
                   check (status in ('draft', 'open', 'paused', 'closed', 'finalized', 'cancelled')),
  waitlist_enabled boolean not null default true,
  note             text,
  version          integer not null default 1,
  finalized_at     timestamptz,
  finalized_by     uuid references public.profiles (id),
  created_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint sessions_time_order check (ends_at > starts_at),
  constraint sessions_reg_window check (reg_closes_at > reg_opens_at and reg_closes_at <= starts_at),
  constraint sessions_not_overbooked check (seats_taken <= capacity)
);
create index sessions_starts_at_idx on public.sessions (starts_at);

create table public.session_subjects (
  session_id uuid not null references public.sessions (id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  primary key (session_id, subject_id)
);

-- ---------------------------------------------------------------------
-- Đăng ký
-- ---------------------------------------------------------------------
create table public.registrations (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  session_id      uuid not null references public.sessions (id),
  subject_id      uuid not null references public.subjects (id),
  status          text not null
                  check (status in ('held', 'pending_review', 'confirmed', 'expired', 'cancelled', 'rejected')),
  hold_expires_at timestamptz,
  fee             integer not null check (fee >= 0),
  source          text not null default 'self' check (source in ('self', 'waitlist', 'admin')),
  attendance      text check (attendance in ('present', 'absent')),
  checked_in_at   timestamptz,
  checked_in_by   uuid references public.profiles (id),
  confirmed_at    timestamptz,
  admin_note      text,
  cancel_reason   text,
  snapshot        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- BR-04: một đăng ký hiệu lực / thí sinh / môn
create unique index registrations_one_active_per_subject
  on public.registrations (user_id, subject_id)
  where status in ('held', 'pending_review', 'confirmed');
create index registrations_session_idx on public.registrations (session_id, status);
create index registrations_user_idx on public.registrations (user_id);
create index registrations_hold_idx on public.registrations (hold_expires_at) where status = 'held';

create table public.payments (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid references public.registrations (id) on delete cascade,
  amount          integer not null check (amount >= 0),
  method          text not null check (method in ('receipt', 'bank_webhook', 'manual')),
  receipt_path    text,
  provider_tx_id  text unique,
  transfer_content text,
  status          text not null check (status in ('review', 'paid', 'rejected', 'refunded', 'unmatched')),
  reviewed_by     uuid references public.profiles (id),
  reviewed_at     timestamptz,
  reject_reason   text,
  refunded_amount integer,
  raw             jsonb,
  created_at      timestamptz not null default now()
);
create index payments_registration_idx on public.payments (registration_id);

-- ---------------------------------------------------------------------
-- Danh sách chờ
-- ---------------------------------------------------------------------
create table public.waitlist (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.sessions (id) on delete cascade,
  subject_id      uuid not null references public.subjects (id),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  status          text not null default 'waiting'
                  check (status in ('waiting', 'invited', 'expired', 'cancelled', 'skipped')),
  registration_id uuid references public.registrations (id),
  invited_at      timestamptz,
  created_at      timestamptz not null default now()
);
create unique index waitlist_one_open_per_session
  on public.waitlist (session_id, user_id) where status = 'waiting';
create index waitlist_queue_idx on public.waitlist (session_id, created_at) where status = 'waiting';

-- ---------------------------------------------------------------------
-- Nhật ký & hàng đợi email (transactional outbox)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  before     jsonb,
  after      jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);

create table public.email_outbox (
  id         bigint generated always as identity primary key,
  to_email   text not null,
  template   text not null,
  payload    jsonb not null default '{}'::jsonb,
  status     text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts   integer not null default 0,
  last_error text,
  send_after timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index email_outbox_pending_idx on public.email_outbox (send_after) where status = 'pending';

-- ---------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------
create or replace function public.tg_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.tg_touch_updated_at();
create trigger sessions_touch before update on public.sessions
  for each row execute function public.tg_touch_updated_at();
create trigger registrations_touch before update on public.registrations
  for each row execute function public.tg_touch_updated_at();

-- ---------------------------------------------------------------------
-- Bộ đếm slot: chạy trong cùng giao dịch với thay đổi đăng ký
-- ---------------------------------------------------------------------
create or replace function public.is_active_status(s text) returns boolean
language sql immutable as $$ select s in ('held', 'pending_review', 'confirmed') $$;

create or replace function public.tg_registrations_seats() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if is_active_status(new.status) then
      update sessions set seats_taken = seats_taken + 1 where id = new.session_id;
    end if;
  elsif tg_op = 'DELETE' then
    if is_active_status(old.status) then
      update sessions set seats_taken = seats_taken - 1 where id = old.session_id;
    end if;
  else
    if is_active_status(old.status) then
      update sessions set seats_taken = seats_taken - 1 where id = old.session_id;
    end if;
    if is_active_status(new.status) then
      update sessions set seats_taken = seats_taken + 1 where id = new.session_id;
    end if;
  end if;
  return null;
end $$;

create trigger registrations_seats
  after insert or update of status, session_id or delete on public.registrations
  for each row execute function public.tg_registrations_seats();
