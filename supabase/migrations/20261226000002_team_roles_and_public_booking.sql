-- OrdinaDeck: Multi-user Team Roles & Slotly-style Public Booking Page

-- ───────── 1. Team Members (Multi-User Roles) ─────────
create table if not exists public.team_members (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_user_id uuid references auth.users(id) on delete set null,
  email text not null check (char_length(btrim(email)) between 3 and 200),
  name text not null default '' check (char_length(name) <= 120),
  role text not null default 'assistant' check (role in ('owner', 'partner', 'assistant', 'viewer')),
  status text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  invite_token text not null default replace(gen_random_uuid()::text, '-', ''),
  invited_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists team_members_owner_email_uidx
  on public.team_members (user_id, lower(email));
create unique index if not exists team_members_token_uidx
  on public.team_members (invite_token);

alter table public.team_members enable row level security;
drop policy if exists "team_members_owner" on public.team_members;
create policy "team_members_owner" on public.team_members
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "team_members_self_read" on public.team_members;
create policy "team_members_self_read" on public.team_members
  for select
  using (auth.uid() = member_user_id);

-- ───────── 2. Booking Settings (Public Slotly-style Booking Page) ─────────
create table if not exists public.booking_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  headline text not null default 'Book a Discovery Call' check (char_length(headline) <= 160),
  bio text not null default 'Pick a time slot that works for you to discuss your project scope and timeline.' check (char_length(bio) <= 600),
  duration_min integer not null default 30 check (duration_min in (15, 30, 45, 60)),
  start_hour integer not null default 10 check (start_hour between 0 and 22),
  end_hour integer not null default 18 check (end_hour between 1 and 23),
  working_days integer[] not null default array[1,2,3,4,5],
  timezone text not null default 'UTC' check (char_length(timezone) <= 80),
  meeting_location text not null default 'Google Meet / Zoom link will be sent after confirmation' check (char_length(meeting_location) <= 240),
  updated_at timestamptz not null default now()
);

alter table public.booking_settings enable row level security;
drop policy if exists "booking_settings_owner" on public.booking_settings;
create policy "booking_settings_owner" on public.booking_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ───────── 3. Bookings Table ─────────
create table if not exists public.bookings (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  booking_type text not null default 'Discovery Call' check (char_length(btrim(booking_type)) between 1 and 80),
  client_name text not null check (char_length(btrim(client_name)) between 1 and 120),
  client_email text not null check (char_length(btrim(client_email)) between 3 and 200),
  company text check (company is null or char_length(company) <= 120),
  notes text not null default '' check (char_length(notes) <= 2000),
  slot_date date not null,
  slot_time text not null check (slot_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  duration_min integer not null default 30 check (duration_min in (15, 30, 45, 60)),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent double-booking the same date+time for active bookings
create unique index if not exists bookings_user_slot_uidx
  on public.bookings (user_id, slot_date, slot_time)
  where status in ('pending', 'confirmed');

create index if not exists bookings_user_date_idx
  on public.bookings (user_id, slot_date asc, slot_time asc);

alter table public.bookings enable row level security;
drop policy if exists "bookings_owner" on public.bookings;
create policy "bookings_owner" on public.bookings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ───────── 4. Public RPC: Get Booking Config & Booked Slots ─────────
create or replace function public.get_public_booking_config(p_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := p_user_id;
  v_ws text := 'OrdinaDeck Studio';
  v_enabled boolean := true;
  v_headline text := 'Book a Discovery Call';
  v_bio text := 'Pick a time slot that works for you to discuss your project scope and timeline.';
  v_duration integer := 30;
  v_start integer := 10;
  v_end integer := 18;
  v_days integer[] := array[1,2,3,4,5];
  v_tz text := 'UTC';
  v_loc text := 'Google Meet / Zoom link will be sent after confirmation';
  v_booked jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    select user_id into v_uid
      from public.booking_settings
     where enabled = true
     order by updated_at desc
     limit 1;
  end if;

  if v_uid is null then
    select id into v_uid
      from public.profiles
     order by created_at asc
     limit 1;
  end if;

  if v_uid is null then
    return jsonb_build_object(
      'found', false,
      'workspaceName', v_ws,
      'enabled', false,
      'headline', v_headline,
      'bio', v_bio,
      'durationMin', v_duration,
      'startHour', v_start,
      'endHour', v_end,
      'workingDays', to_jsonb(v_days),
      'timezone', v_tz,
      'meetingLocation', v_loc,
      'bookedSlots', '[]'::jsonb
    );
  end if;

  select coalesce(nullif(display_name, ''), v_ws)
    into v_ws
    from public.profiles
   where id = v_uid;

  select
    coalesce(enabled, v_enabled),
    coalesce(nullif(headline, ''), v_headline),
    coalesce(nullif(bio, ''), v_bio),
    coalesce(duration_min, v_duration),
    coalesce(start_hour, v_start),
    coalesce(end_hour, v_end),
    coalesce(working_days, v_days),
    coalesce(nullif(timezone, ''), v_tz),
    coalesce(nullif(meeting_location, ''), v_loc)
    into v_enabled, v_headline, v_bio, v_duration, v_start, v_end, v_days, v_tz, v_loc
    from public.booking_settings
   where user_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'date', to_char(b.slot_date, 'YYYY-MM-DD'),
    'time', b.slot_time
  )), '[]'::jsonb)
    into v_booked
    from public.bookings b
   where b.user_id = v_uid
     and b.status in ('pending', 'confirmed')
     and b.slot_date >= current_date;

  return jsonb_build_object(
    'found', true,
    'userId', v_uid,
    'workspaceName', coalesce(v_ws, 'OrdinaDeck Studio'),
    'enabled', v_enabled,
    'headline', v_headline,
    'bio', v_bio,
    'durationMin', v_duration,
    'startHour', v_start,
    'endHour', v_end,
    'workingDays', to_jsonb(v_days),
    'timezone', v_tz,
    'meetingLocation', v_loc,
    'bookedSlots', v_booked
  );
end;
$$;

-- ───────── 5. Public RPC: Submit Public Booking ─────────
create or replace function public.submit_public_booking(
  p_user_id uuid,
  p_booking_type text,
  p_client_name text,
  p_client_email text,
  p_company text default null,
  p_notes text default '',
  p_slot_date text default '',
  p_slot_time text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled boolean := true;
  v_duration integer := 30;
  v_date date;
  v_id text;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Invalid booking link.');
  end if;
  if p_client_name is null or char_length(btrim(p_client_name)) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Please enter your name.');
  end if;
  if p_client_email is null or position('@' in btrim(p_client_email)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Please enter a valid email address.');
  end if;
  if p_slot_time is null or p_slot_time !~ '^[0-2][0-9]:[0-5][0-9]$' then
    return jsonb_build_object('ok', false, 'error', 'Please select a valid time slot.');
  end if;

  begin
    v_date := p_slot_date::date;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'Please select a valid date.');
  end;

  if v_date < current_date then
    return jsonb_build_object('ok', false, 'error', 'Cannot book a past date.');
  end if;

  select coalesce(enabled, true), coalesce(duration_min, 30)
    into v_enabled, v_duration
    from public.booking_settings
   where user_id = p_user_id;

  if not coalesce(v_enabled, true) then
    return jsonb_build_object('ok', false, 'error', 'Booking page is currently paused.');
  end if;

  if exists (
    select 1 from public.bookings
     where user_id = p_user_id
       and slot_date = v_date
       and slot_time = btrim(p_slot_time)
       and status in ('pending', 'confirmed')
  ) then
    return jsonb_build_object('ok', false, 'slotTaken', true, 'error', 'This time slot was just booked. Please pick another slot.');
  end if;

  v_id := replace(gen_random_uuid()::text, '-', '');

  insert into public.bookings (
    id, user_id, booking_type, client_name, client_email, company, notes,
    slot_date, slot_time, duration_min, status
  ) values (
    v_id,
    p_user_id,
    left(coalesce(nullif(btrim(p_booking_type), ''), 'Discovery Call'), 80),
    left(btrim(p_client_name), 120),
    left(lower(btrim(p_client_email)), 200),
    nullif(left(btrim(coalesce(p_company, '')), 120), ''),
    left(btrim(coalesce(p_notes, '')), 2000),
    v_date,
    btrim(p_slot_time),
    coalesce(v_duration, 30),
    'pending'
  );

  return jsonb_build_object('ok', true, 'id', v_id, 'durationMin', coalesce(v_duration, 30));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'slotTaken', true, 'error', 'This time slot was just booked. Please pick another slot.');
end;
$$;

revoke all on function public.get_public_booking_config(uuid) from public;
revoke all on function public.submit_public_booking(uuid, text, text, text, text, text, text, text) from public;
grant execute on function public.get_public_booking_config(uuid) to anon, authenticated;
grant execute on function public.submit_public_booking(uuid, text, text, text, text, text, text, text) to anon, authenticated;
