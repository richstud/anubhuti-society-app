-- Keep-alive ping for the free tier: the GitHub workflow calls keep_alive_ping() twice a day.
create table if not exists public.keep_alive (id int primary key default 1 check (id = 1), pinged_at timestamptz not null default now(), pings bigint not null default 0);
alter table public.keep_alive enable row level security;
insert into public.keep_alive (id) values (1) on conflict do nothing;
create or replace function public.keep_alive_ping() returns timestamptz language sql volatile security definer set search_path = public as
$$ update keep_alive set pinged_at = now(), pings = pings + 1 where id = 1 returning pinged_at $$;
revoke execute on function public.keep_alive_ping() from public;
grant execute on function public.keep_alive_ping() to anon, authenticated;
