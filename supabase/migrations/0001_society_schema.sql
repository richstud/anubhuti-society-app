-- Anubhuti Society app – full database schema (tables, row-level security, realtime).
-- Run on a fresh Supabase project to recreate the backend.

create or replace function public.now_ms() returns bigint language sql stable set search_path = '' as $$ select (extract(epoch from now())*1000)::bigint $$;

create table public.society_config (
  id int primary key default 1 check (id = 1),
  name text not null default 'Anubhuti Apartment',
  wings text[] not null default array['A1','A2','A3','A4','A5','A6','A7','A8'],
  floors int not null default 3,
  ground boolean not null default true,
  flats_per_floor int not null default 4,
  required_signatures int not null default 1,
  sla_days int not null default 3
);
insert into public.society_config (id) values (1);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  role text not null check (role in ('admin','security','member')),
  name text not null default '', phone text default '', email text default '',
  wing text, flat text,
  active boolean not null default true, must_change boolean not null default true,
  created_at bigint default public.now_ms(), created_by uuid,
  removed_at bigint, removed_reason text, removed_by uuid, pw_changed_at bigint
);
create unique index profiles_active_flat on public.profiles(flat) where role='member' and active;

create or replace function public.me_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;
create or replace function public.me_flat() returns text language sql stable security definer set search_path = public as
$$ select flat from profiles where id = auth.uid() and active $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select role in ('admin','security') from profiles where id = auth.uid() and active), false) $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'admin' from profiles where id = auth.uid() and active), false) $$;
revoke execute on function public.is_admin(), public.is_staff(), public.me_flat(), public.me_role() from public, anon;
grant execute on function public.is_admin(), public.is_staff(), public.me_flat(), public.me_role() to authenticated;

create table public.visitors (
  id uuid primary key default gen_random_uuid(),
  flat text not null, wing text, name text not null, phone text default '', purpose text, people int default 1, vehicle text default '',
  status text not null default 'pending' check (status in ('pending','allowed','denied','entered','exited','cancelled')),
  created_at bigint default public.now_ms(), responded_at bigint, responded_by uuid, entered_at bigint, exited_at bigint,
  guard uuid, closed boolean default false, pre_approved boolean default false, pass_id uuid
);
create index on public.visitors(flat); create index on public.visitors(created_at desc);

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  flat text not null, by uuid not null, category text, title text not null, description text,
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  created_at bigint default public.now_ms(), due_at bigint, first_reply_at bigint, resolved_at bigint,
  thread jsonb not null default '[]'::jsonb
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  title text not null, category text, amount numeric default 0, vendor text default '', description text,
  raised_by uuid, created_at bigint default public.now_ms(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  signatures jsonb not null default '[]'::jsonb,
  doc_name text default '', doc_data text default '', doc_size int default 0,
  reject_reason text, rejected_by uuid, rejected_at bigint, approved_at bigint
);
create table public.approval_otps (
  approval_id uuid not null references public.approvals(id) on delete cascade,
  user_id uuid not null, otp_hash text not null, email text not null, expires_at bigint not null, attempts int default 0,
  primary key (approval_id, user_id)
);
create table public.notices (
  id uuid primary key default gen_random_uuid(), title text not null, body text, pinned boolean default false,
  removed boolean default false, by uuid, created_at bigint default public.now_ms()
);
create table public.passes (
  id uuid primary key default gen_random_uuid(), flat text not null, created_by uuid, guest_name text not null, phone text default '',
  people int default 1, date text not null, code text not null, used boolean default false, used_at bigint, used_by uuid,
  created_at bigint default public.now_ms()
);
create table public.alerts (
  id uuid primary key default gen_random_uuid(), flat text, by uuid, type text, note text default '',
  status text default 'open', ack_by uuid, ack_at bigint, created_at bigint default public.now_ms()
);
create table public.removals (
  id uuid primary key default gen_random_uuid(), user_id uuid, username text, name text, flat text, role text,
  reason text not null, action text not null, by uuid, created_at bigint default public.now_ms()
);

alter table public.society_config enable row level security;
alter table public.profiles enable row level security;
alter table public.visitors enable row level security;
alter table public.complaints enable row level security;
alter table public.approvals enable row level security;
alter table public.approval_otps enable row level security;
alter table public.notices enable row level security;
alter table public.passes enable row level security;
alter table public.alerts enable row level security;
alter table public.removals enable row level security;

create policy cfg_read on public.society_config for select to anon, authenticated using (true);
create policy cfg_admin on public.society_config for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy prof_read on public.profiles for select to authenticated using (public.me_role() is not null or id = auth.uid());
create policy prof_self_update on public.profiles for update to authenticated using (id = auth.uid() and active) with check (id = auth.uid() and active);
revoke update on public.profiles from authenticated, anon;
grant update (phone, email, must_change, pw_changed_at) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated, anon;

create policy vis_read on public.visitors for select to authenticated using (public.is_staff() or flat = public.me_flat());
create policy vis_insert on public.visitors for insert to authenticated with check (public.is_staff());
create policy vis_update_staff on public.visitors for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy vis_update_member on public.visitors for update to authenticated using (flat = public.me_flat()) with check (flat = public.me_flat() and status in ('allowed','denied'));

create policy cmp_read on public.complaints for select to authenticated using (public.is_admin() or flat = public.me_flat());
create policy cmp_insert on public.complaints for insert to authenticated with check (flat = public.me_flat() and by = auth.uid());
create policy cmp_update on public.complaints for update to authenticated using (public.is_admin() or flat = public.me_flat()) with check (public.is_admin() or flat = public.me_flat());

create policy apr_read on public.approvals for select to authenticated using (public.me_role() is not null);
create policy apr_insert on public.approvals for insert to authenticated with check (public.me_role() is not null and raised_by = auth.uid() and status = 'pending' and signatures = '[]'::jsonb);
create policy apr_reject on public.approvals for update to authenticated using (public.is_admin() and status = 'pending') with check (public.is_admin() and status = 'rejected');
revoke update on public.approvals from authenticated, anon;
grant update (status, reject_reason, rejected_by, rejected_at) on public.approvals to authenticated;

create policy ntc_read on public.notices for select to authenticated using (public.me_role() is not null);
create policy ntc_write on public.notices for insert to authenticated with check (public.is_admin());
create policy ntc_update on public.notices for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy pas_read on public.passes for select to authenticated using (public.is_staff() or flat = public.me_flat());
create policy pas_insert on public.passes for insert to authenticated with check (flat = public.me_flat() and created_by = auth.uid());
create policy pas_update on public.passes for update to authenticated using (public.is_staff() or flat = public.me_flat()) with check (public.is_staff() or flat = public.me_flat());

create policy alr_read on public.alerts for select to authenticated using (public.is_staff() or flat = public.me_flat());
create policy alr_insert on public.alerts for insert to authenticated with check (flat = public.me_flat() and by = auth.uid());
create policy alr_update on public.alerts for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy rem_read on public.removals for select to authenticated using (public.is_admin());

alter publication supabase_realtime add table public.society_config, public.profiles, public.visitors, public.complaints, public.approvals, public.notices, public.passes, public.alerts, public.removals;
