-- OrdinaDeck: Five Feature Updates
-- 1. Leads / Pipeline
-- 2. Contracts & E-Sign
-- 3. Revision & Scope Tracker
-- 4. Testimonials & Public Portfolio
-- 5. Subcontractor Payouts

create table if not exists public.leads (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  client_name text not null default '',
  email text,
  phone text,
  source text not null default 'Direct',
  estimated_value numeric(14,2) not null default 0,
  currency text not null default 'USD',
  stage text not null default 'inquiry' check (stage in ('inquiry', 'quote_sent', 'won', 'lost')),
  notes text not null default '',
  quote_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.leads enable row level security;
drop policy if exists "leads_owner" on public.leads;
create policy "leads_owner" on public.leads for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.contracts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  client_name text not null default '',
  template_name text not null default 'Freelance Service Agreement',
  order_id text,
  quote_id text,
  scope text not null default '',
  payment_terms text not null default '',
  included_revisions integer not null default 2,
  total_amount numeric(14,2) not null default 0,
  currency text not null default 'USD',
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'sent', 'signed')),
  share_token text unique,
  signed_by_name text,
  signed_by_email text,
  signed_signature_data text,
  signed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.contracts enable row level security;
drop policy if exists "contracts_owner" on public.contracts;
create policy "contracts_owner" on public.contracts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.order_scopes (
  order_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  included_revisions integer not null default 2,
  extra_revision_fee numeric(14,2) not null default 25,
  primary key (user_id, order_id)
);

alter table public.order_scopes enable row level security;
drop policy if exists "order_scopes_owner" on public.order_scopes;
create policy "order_scopes_owner" on public.order_scopes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.order_revisions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text not null,
  summary text not null,
  requested_by text not null default 'Client',
  status text not null default 'open' check (status in ('open', 'done')),
  is_extra boolean not null default false,
  quote_id text,
  created_at timestamptz not null default now()
);

alter table public.order_revisions enable row level security;
drop policy if exists "order_revisions_owner" on public.order_revisions;
create policy "order_revisions_owner" on public.order_revisions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.testimonials (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text,
  client_name text not null,
  company text,
  project_title text not null default 'Client Project',
  rating integer not null default 5 check (rating between 1 and 5),
  quote text not null,
  approved boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.testimonials enable row level security;
drop policy if exists "testimonials_owner" on public.testimonials;
create policy "testimonials_owner" on public.testimonials for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.subcontractor_payouts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text not null,
  subcontractor_name text not null,
  role text,
  amount numeric(14,2) not null default 0,
  currency text not null default 'USD',
  status text not null default 'pending' check (status in ('pending', 'paid')),
  paid_date date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

alter table public.subcontractor_payouts enable row level security;
drop policy if exists "subcontractor_payouts_owner" on public.subcontractor_payouts;
create policy "subcontractor_payouts_owner" on public.subcontractor_payouts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
