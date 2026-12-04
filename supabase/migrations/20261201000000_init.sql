-- OrdinaDeck schema. Every table is owned by a user and protected by Row Level Security.
-- Apply with: supabase db push   (or paste into the Supabase SQL editor)

create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ───────── Profile, preferences, marketplace presets ─────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  base_currency text not null default 'USD' check (base_currency ~ '^[A-Z]{3}$'),
  dark_mode boolean not null default false,
  voice_lang text not null default 'en-US' check (voice_lang ~ '^[a-z]{2,3}-[A-Z]{2}$'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table public.marketplace_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  fee_pct numeric(5,2) not null check (fee_pct between 0 and 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index marketplace_settings_name_uq on public.marketplace_settings (user_id, lower(name));

-- ───────── Reference data ─────────
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id));
create unique index clients_name_uq on public.clients (user_id, lower(name));

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('income','expense','subscription','task','note')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index categories_uq on public.categories (user_id, kind, lower(name));

-- ───────── Money ─────────
create table public.income_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  source text not null default '' check (char_length(source) <= 200),
  category text not null default 'Other' check (char_length(btrim(category)) between 1 and 60),
  marketplace text not null default '' check (char_length(marketplace) <= 60),
  payment_date date not null default current_date,
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id));
create index income_user_date_idx on public.income_transactions (user_id, payment_date desc);

create table public.expense_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  category text not null default 'Other' check (char_length(btrim(category)) between 1 and 60),
  payment_method text not null default 'Card' check (char_length(payment_method) <= 40),
  expense_date date not null default current_date,
  notes text not null default '' check (char_length(notes) <= 2000),
  recurring boolean not null default false,
  recurrence_cycle text check (recurrence_cycle in ('weekly','monthly','quarterly','yearly')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (recurrence_cycle is null or recurring));
create index expense_user_date_idx on public.expense_transactions (user_id, expense_date desc);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid,
  client_name text not null default '' check (char_length(client_name) <= 200),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  marketplace text not null default 'Direct' check (char_length(marketplace) between 1 and 60),
  description text not null default '' check (char_length(description) <= 2000),
  gross_amount numeric(14,2) not null check (gross_amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  fee_pct numeric(5,2) not null default 0 check (fee_pct between 0 and 100),
  fee_amount numeric(14,2) not null default 0 check (fee_amount >= 0),
  net_amount numeric(14,2) not null,
  order_date date not null default current_date,
  due_date date,
  delivery_status text not null default 'active' check (delivery_status in ('pending','active','completed','cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  notes text not null default '' check (char_length(notes) <= 2000),
  income_id uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint orders_net_ck check (abs(net_amount - (gross_amount - fee_amount)) <= 0.01),
  -- Composite keys guarantee a row can only reference records owned by the same user.
  constraint orders_client_fk foreign key (client_id, user_id) references public.clients (id, user_id) on delete set null (client_id),
  constraint orders_income_fk foreign key (income_id, user_id) references public.income_transactions (id, user_id) on delete set null (income_id));
create index orders_user_date_idx on public.orders (user_id, order_date desc);
create index orders_user_delivery_idx on public.orders (user_id, delivery_status);
create index orders_user_due_idx on public.orders (user_id, due_date) where due_date is not null;
create index orders_client_idx on public.orders (client_id) where client_id is not null;
create index orders_income_idx on public.orders (income_id) where income_id is not null;

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  provider text not null default '' check (char_length(provider) <= 80),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('weekly','monthly','quarterly','yearly')),
  next_billing_date date not null,
  status text not null default 'active' check (status in ('active','cancelled')),
  category text not null default 'Software' check (char_length(btrim(category)) between 1 and 60),
  reminder_days integer not null default 3 check (reminder_days between 0 and 60),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index subscriptions_user_next_idx on public.subscriptions (user_id, next_billing_date) where status = 'active';

-- ───────── Productivity ─────────
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  kind text not null default 'work' check (kind in ('personal','work')),
  due_date date,
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  category text not null default 'General' check (char_length(btrim(category)) between 1 and 60),
  is_done boolean not null default false,
  is_doing boolean not null default false,
  reminder_at timestamptz,
  reminded boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not (is_done and is_doing)));
create index tasks_user_open_due_idx on public.tasks (user_id, due_date) where not is_done;
create index tasks_user_reminder_idx on public.tasks (user_id, reminder_at) where reminder_at is not null and not reminded and not is_done;

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 100000),
  pinned boolean not null default false,
  category text not null default 'General' check (char_length(btrim(category)) between 1 and 60),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index notes_user_updated_idx on public.notes (user_id, updated_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 40),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 1000),
  link text check (char_length(link) <= 200),
  read_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index notifications_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;

-- ───────── AI conversations ─────────
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id));
create index ai_conversations_user_idx on public.ai_conversations (user_id, created_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversation_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null default '' check (char_length(content) <= 8000),
  payload jsonb not null default '{}'::jsonb check (pg_column_size(payload) <= 200000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint ai_messages_conv_fk foreign key (conversation_id, user_id) references public.ai_conversations (id, user_id) on delete cascade);
create index ai_messages_conv_idx on public.ai_messages (conversation_id, created_at);

-- ───────── Triggers ─────────
do $$ declare t text; begin
  foreach t in array array['profiles','user_preferences','marketplace_settings','clients','categories','income_transactions','expense_transactions','orders','subscriptions','tasks','notes','notifications','ai_conversations','ai_messages'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop; end $$;

-- Keeps the clients table in step with the free-text client name on orders.
create function public.link_order_client() returns trigger language plpgsql as $$
begin
  if btrim(new.client_name) = '' then new.client_id := null; return new; end if;
  insert into public.clients (user_id, name) values (new.user_id, btrim(new.client_name)) on conflict (user_id, lower(name)) do nothing;
  select id into new.client_id from public.clients where user_id = new.user_id and lower(name) = lower(btrim(new.client_name));
  return new;
end $$;
create trigger orders_link_client before insert or update of client_name on public.orders for each row execute function public.link_order_client();

-- Remembers every category the user has used (tg_argv[0] = kind).
create function public.touch_category() returns trigger language plpgsql as $$
begin
  if btrim(new.category) <> '' then
    insert into public.categories (user_id, kind, name) values (new.user_id, tg_argv[0], btrim(new.category)) on conflict (user_id, kind, lower(name)) do nothing;
  end if; return new;
end $$;
create trigger income_category after insert or update of category on public.income_transactions for each row execute function public.touch_category('income');
create trigger expense_category after insert or update of category on public.expense_transactions for each row execute function public.touch_category('expense');
create trigger subscription_category after insert or update of category on public.subscriptions for each row execute function public.touch_category('subscription');
create trigger task_category after insert or update of category on public.tasks for each row execute function public.touch_category('task');
create trigger note_category after insert or update of category on public.notes for each row execute function public.touch_category('note');

-- New signups get a profile, preferences and the default marketplace fees.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name) values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80));
  insert into public.user_preferences (user_id) values (new.id);
  insert into public.marketplace_settings (user_id, name, fee_pct, sort_order) values
    (new.id, 'Fiverr', 20, 0), (new.id, 'Upwork', 10, 1), (new.id, 'Freelancer.com', 10, 2),
    (new.id, 'PeoplePerHour', 15, 3), (new.id, 'Direct', 0, 4), (new.id, 'Other', 0, 5);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Atomically replaces the signed-in user's marketplace presets.
create function public.replace_marketplaces(items jsonb) returns void language plpgsql as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 50 then raise exception 'items must be an array of 1-50 marketplaces'; end if;
  delete from public.marketplace_settings where user_id = auth.uid();
  insert into public.marketplace_settings (user_id, name, fee_pct, sort_order)
  select auth.uid(), btrim(e ->> 'name'), (e ->> 'fee_pct')::numeric, (ord - 1)::integer from jsonb_array_elements(items) with ordinality as t (e, ord);
end $$;
revoke execute on function public.replace_marketplaces(jsonb) from public, anon;
grant execute on function public.replace_marketplaces(jsonb) to authenticated;

-- ───────── Row Level Security: users only ever touch their own rows ─────────
do $$ declare t text; begin
  foreach t in array array['marketplace_settings','clients','categories','income_transactions','expense_transactions','orders','subscriptions','tasks','notes','notifications','ai_conversations','ai_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop; end $$;
alter table public.profiles enable row level security;
create policy "own profile" on public.profiles for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter table public.user_preferences enable row level security;
create policy "own preferences" on public.user_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
