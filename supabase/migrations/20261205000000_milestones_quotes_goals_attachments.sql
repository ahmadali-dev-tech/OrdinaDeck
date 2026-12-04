-- Cloud sync & storage support for:
-- 1. Monthly revenue & hours goals on user_preferences
-- 2. Partial payments & milestones on orders (order_payments)
-- 3. Client quotes & proposals (quotes)
-- 4. Receipt & file attachments (attachments + storage bucket)

alter table public.user_preferences
  add column if not exists monthly_revenue_goal numeric(14,2) not null default 0 check (monthly_revenue_goal >= 0),
  add column if not exists monthly_hours_goal numeric(8,2) not null default 0 check (monthly_hours_goal >= 0);

create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  order_id text not null check (char_length(btrim(order_id)) between 1 and 100),
  label text not null default 'Payment' check (char_length(btrim(label)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  paid_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists order_payments_user_order_idx on public.order_payments (user_id, order_id);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  client_name text not null default '' check (char_length(client_name) <= 200),
  marketplace text not null default 'Direct' check (char_length(marketplace) <= 60),
  scope text not null default '' check (char_length(scope) <= 4000),
  gross_amount numeric(14,2) not null check (gross_amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  fee_pct numeric(5,2) not null default 0 check (fee_pct between 0 and 100),
  valid_until date,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined','converted')),
  notes text not null default '' check (char_length(notes) <= 2000),
  order_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quotes_user_created_idx on public.quotes (user_id, created_at desc);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('order','expense','note')),
  entity_id text not null check (char_length(btrim(entity_id)) between 1 and 100),
  file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
  file_size integer not null default 0 check (file_size >= 0),
  mime_type text not null default 'application/octet-stream' check (char_length(mime_type) <= 120),
  storage_path text not null check (char_length(btrim(storage_path)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists attachments_user_entity_idx on public.attachments (user_id, entity_type, entity_id);

do $$ declare t text; begin
  foreach t in array array['order_payments','quotes','attachments'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

revoke all on public.order_payments, public.quotes, public.attachments from anon;
grant select, insert, update, delete on public.order_payments, public.quotes, public.attachments to authenticated;

-- Private storage bucket for expense receipts, project briefs, and note attachments
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;

drop policy if exists "own attachment objects select" on storage.objects;
create policy "own attachment objects select" on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own attachment objects insert" on storage.objects;
create policy "own attachment objects insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own attachment objects delete" on storage.objects;
create policy "own attachment objects delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
