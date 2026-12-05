-- Track logged-in devices, location, login timestamps, and per-device remote logout

create table if not exists public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  device_id text not null check (char_length(btrim(device_id)) between 1 and 120),
  device_name text not null default 'Unknown device' check (char_length(device_name) <= 120),
  browser text not null default '' check (char_length(browser) <= 60),
  os text not null default '' check (char_length(os) <= 60),
  location text not null default 'Unknown' check (char_length(location) <= 120),
  ip_address text not null default '' check (char_length(ip_address) <= 64),
  logged_in_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  revoked_at timestamptz null,
  unique (user_id, device_id)
);

create index if not exists user_sessions_user_active_idx
  on public.user_sessions (user_id, last_active_at desc)
  where revoked_at is null;

alter table public.user_sessions enable row level security;

create policy "Users manage own sessions"
  on public.user_sessions
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.user_sessions to authenticated;
