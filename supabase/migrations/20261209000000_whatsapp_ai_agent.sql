-- Personal WhatsApp AI Agent Integration (Meta /agent/v1)
-- Multi-user isolated tables with strict RLS and column-level protection for encrypted credentials.

-- 1. Agent Connections (one per user)
create table if not exists public.whatsapp_agent_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  encrypted_api_key text not null,
  key_last4 text not null default '' check (char_length(key_last4) <= 8),
  agent_identifier text not null default '' check (char_length(agent_identifier) <= 120),
  creator_user_id text not null default '' check (char_length(creator_user_id) <= 120),
  poll_cursor text not null default '' check (char_length(poll_cursor) <= 255),
  connection_status text not null default 'not_connected'
    check (connection_status in (
      'not_connected',
      'connecting',
      'connected',
      'connection_error',
      'reconnection_required',
      'unsupported'
    )),
  last_error text not null default '' check (char_length(last_error) <= 500),
  connected_at timestamptz,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_agent_connections enable row level security;

create policy "whatsapp_agent_connections_select_own"
  on public.whatsapp_agent_connections for select
  using (auth.uid() = user_id);

create policy "whatsapp_agent_connections_delete_own"
  on public.whatsapp_agent_connections for delete
  using (auth.uid() = user_id);

-- Never allow browser/client roles to read the encrypted_api_key column directly
revoke select (encrypted_api_key) on public.whatsapp_agent_connections from anon, authenticated;

-- 2. Notification & Scheduling Preferences
create table if not exists public.whatsapp_notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  daily_summary_enabled boolean not null default true,
  task_reminders_enabled boolean not null default true,
  pending_task_notifications_enabled boolean not null default true,
  order_updates_enabled boolean not null default true,
  payment_reminders_enabled boolean not null default true,
  subscription_reminders_enabled boolean not null default true,
  income_notifications_enabled boolean not null default false,
  expense_notifications_enabled boolean not null default false,
  custom_reminders_enabled boolean not null default true,
  daily_summary_time text not null default '09:00' check (daily_summary_time ~ '^\d{2}:\d{2}$'),
  reminder_delivery_time text not null default '09:00' check (reminder_delivery_time ~ '^\d{2}:\d{2}$'),
  task_reminder_frequency text not null default 'daily'
    check (task_reminder_frequency in ('daily', 'twice_daily', 'weekdays', 'hourly')),
  payment_reminder_days_before integer not null default 2 check (payment_reminder_days_before between 0 and 30),
  subscription_warning_days_before integer not null default 3 check (subscription_warning_days_before between 0 and 30),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 80),
  quiet_hours_start text not null default '22:00' check (quiet_hours_start ~ '^\d{2}:\d{2}$'),
  quiet_hours_end text not null default '07:00' check (quiet_hours_end ~ '^\d{2}:\d{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_notification_preferences enable row level security;

create policy "whatsapp_notification_preferences_all_own"
  on public.whatsapp_notification_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Scheduled & Custom Reminders
create table if not exists public.whatsapp_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  reminder_type text not null
    check (reminder_type in ('daily_summary', 'task_deadline', 'payment_due', 'subscription_renewal', 'custom')),
  scheduled_at timestamptz not null,
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 80),
  recurrence_rule text not null default '' check (recurrence_rule in ('', 'daily', 'weekly', 'monthly')),
  delivery_channel text not null default 'whatsapp_agent' check (delivery_channel in ('whatsapp_agent', 'telegram')),
  delivery_status text not null default 'scheduled'
    check (delivery_status in ('scheduled', 'processing', 'sent', 'failed', 'cancelled')),
  last_attempt_at timestamptz,
  retry_count integer not null default 0 check (retry_count between 0 and 10),
  error_message text not null default '' check (char_length(error_message) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_reminders_due_idx
  on public.whatsapp_reminders (delivery_status, scheduled_at)
  where delivery_status in ('scheduled', 'failed');

create index if not exists whatsapp_reminders_user_idx
  on public.whatsapp_reminders (user_id, scheduled_at desc);

alter table public.whatsapp_reminders enable row level security;

create policy "whatsapp_reminders_all_own"
  on public.whatsapp_reminders for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Delivery & Connection Logs
create table if not exists public.whatsapp_agent_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid references public.whatsapp_agent_connections(id) on delete set null,
  event_type text not null check (char_length(btrim(event_type)) between 1 and 80),
  action_name text not null default '' check (char_length(action_name) <= 100),
  execution_status text not null check (execution_status in ('success', 'error', 'pending', 'skipped')),
  error_message text not null default '' check (char_length(error_message) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_agent_logs_user_idx
  on public.whatsapp_agent_logs (user_id, created_at desc);

alter table public.whatsapp_agent_logs enable row level security;

create policy "whatsapp_agent_logs_select_own"
  on public.whatsapp_agent_logs for select
  using (auth.uid() = user_id);

-- 5. AI Action Audit Trail
create table if not exists public.whatsapp_agent_action_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action_type text not null check (char_length(btrim(action_type)) between 1 and 80),
  entity_type text not null check (char_length(btrim(entity_type)) between 1 and 60),
  entity_id text not null default '' check (char_length(entity_id) <= 120),
  summary text not null default '' check (char_length(summary) <= 300),
  confirmation_status text not null default 'confirmed'
    check (confirmation_status in ('pending', 'confirmed', 'cancelled', 'not_required')),
  execution_status text not null check (execution_status in ('success', 'failed', 'pending')),
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_agent_action_audit_user_idx
  on public.whatsapp_agent_action_audit (user_id, created_at desc);

alter table public.whatsapp_agent_action_audit enable row level security;

create policy "whatsapp_agent_action_audit_select_own"
  on public.whatsapp_agent_action_audit for select
  using (auth.uid() = user_id);

-- 6. Pending Two-Step Confirmations (for create/delete actions over WhatsApp)
create table if not exists public.whatsapp_agent_pending_confirmations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action_name text not null,
  payload jsonb not null default '{}'::jsonb,
  prompt_summary text not null default '',
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_agent_pending_user_idx
  on public.whatsapp_agent_pending_confirmations (user_id, expires_at desc);

alter table public.whatsapp_agent_pending_confirmations enable row level security;

create policy "whatsapp_agent_pending_select_own"
  on public.whatsapp_agent_pending_confirmations for select
  using (auth.uid() = user_id);

-- Updated_at triggers (reusing moddatetime or inline trigger if absent)
create or replace function public.set_whatsapp_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_whatsapp_agent_connections_updated on public.whatsapp_agent_connections;
create trigger trg_whatsapp_agent_connections_updated
  before update on public.whatsapp_agent_connections
  for each row execute function public.set_whatsapp_updated_at();

drop trigger if exists trg_whatsapp_notification_preferences_updated on public.whatsapp_notification_preferences;
create trigger trg_whatsapp_notification_preferences_updated
  before update on public.whatsapp_notification_preferences
  for each row execute function public.set_whatsapp_updated_at();

drop trigger if exists trg_whatsapp_reminders_updated on public.whatsapp_reminders;
create trigger trg_whatsapp_reminders_updated
  before update on public.whatsapp_reminders
  for each row execute function public.set_whatsapp_updated_at();
