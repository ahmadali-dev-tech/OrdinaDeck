-- OrdinaDeck: Explicit GRANT privileges for authenticated role on team_members, booking_settings, and bookings

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table public.team_members to authenticated;
grant select, insert, update, delete on table public.booking_settings to authenticated;
grant select, insert, update, delete on table public.bookings to authenticated;

-- Re-ensure RLS policies are present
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

alter table public.booking_settings enable row level security;
drop policy if exists "booking_settings_owner" on public.booking_settings;
create policy "booking_settings_owner" on public.booking_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.bookings enable row level security;
drop policy if exists "bookings_owner" on public.bookings;
create policy "bookings_owner" on public.bookings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
