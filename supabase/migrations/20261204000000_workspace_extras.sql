-- Cloud sync support for workspace extras:
-- tax estimator, multi-currency conversion & exchange rates, client profiles, time logs, and recurring retainers.

alter table public.user_preferences
  add column if not exists tax_rate_pct numeric(5,2) not null default 0 check (tax_rate_pct between 0 and 80),
  add column if not exists use_conversion boolean not null default true,
  add column if not exists exchange_rates jsonb not null default '{}'::jsonb;

create table if not exists public.client_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_key text not null check (char_length(btrim(client_key)) between 1 and 200),
  email text not null default '' check (char_length(email) <= 200),
  company text not null default '' check (char_length(company) <= 200),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_key)
);
create index if not exists client_profiles_user_idx on public.client_profiles (user_id);

create table if not exists public.time_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('order','task')),
  entity_id text not null check (char_length(btrim(entity_id)) between 1 and 100),
  label text not null default '' check (char_length(label) <= 200),
  seconds integer not null check (seconds > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists time_logs_user_created_idx on public.time_logs (user_id, created_at desc);

create table if not exists public.retainers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source text not null check (char_length(btrim(source)) between 1 and 200),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('weekly','monthly','quarterly','yearly')),
  next_date date not null,
  category text not null default 'Retainer' check (char_length(btrim(category)) between 1 and 60),
  marketplace text not null default 'Direct' check (char_length(marketplace) <= 60),
  status text not null default 'active' check (status in ('active','paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists retainers_user_next_idx on public.retainers (user_id, next_date);

do $$ declare t text; begin
  foreach t in array array['client_profiles','time_logs','retainers'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

revoke all on public.client_profiles, public.time_logs, public.retainers from anon;
grant select, insert, update, delete on public.client_profiles, public.time_logs, public.retainers to authenticated;
