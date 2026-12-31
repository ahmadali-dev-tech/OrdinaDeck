-- OrdinaDeck: Secure Team Invites (email-locked acceptance, scope targeting, owner-only role management)

-- 1. Add invite scope columns (workspace | order | task)
alter table public.team_members
  add column if not exists scope_type text not null default 'workspace'
    check (scope_type in ('workspace', 'order', 'task')),
  add column if not exists scope_id text,
  add column if not exists scope_label text;

-- 2. Enforce strict RLS: only workspace owner can insert/update/delete team_members.
--    Invited members can only SELECT their own row (cannot modify role/status!).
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

grant select, insert, update, delete on table public.team_members to authenticated;

-- 3. Update get_team_invite to return scope info + masked/exact invited email
create or replace function public.get_team_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_ws text := 'OrdinaDeck Workspace';
begin
  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('found', false, 'error', 'Invalid invite link.');
  end if;

  select id, user_id, email, name, role, status, invited_at, scope_type, scope_id, scope_label
    into v_row
    from public.team_members
   where invite_token = btrim(p_token)
   limit 1;

  if v_row.id is null then
    return jsonb_build_object('found', false, 'error', 'Invite link not found or revoked.');
  end if;

  select coalesce(nullif(display_name, ''), v_ws)
    into v_ws
    from public.profiles
   where id = v_row.user_id;

  return jsonb_build_object(
    'found', true,
    'id', v_row.id,
    'workspaceName', coalesce(v_ws, 'OrdinaDeck Workspace'),
    'email', v_row.email,
    'name', v_row.name,
    'role', v_row.role,
    'status', v_row.status,
    'scopeType', coalesce(v_row.scope_type, 'workspace'),
    'scopeId', v_row.scope_id,
    'scopeLabel', coalesce(nullif(v_row.scope_label, ''), 'Full workspace'),
    'invitedAt', v_row.invited_at
  );
end;
$$;

-- 4. Harden accept_team_invite: require signed-in user AND exact invited email match
create or replace function public.accept_team_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_auth_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  v_row record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'requiresAuth', true, 'error', 'Please sign in first to accept this invitation.');
  end if;

  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Invalid invite link.');
  end if;

  select id, status, role, email, scope_type, scope_label
    into v_row
    from public.team_members
   where invite_token = btrim(p_token)
   limit 1;

  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'Invite link not found or revoked.');
  end if;

  if v_row.status = 'disabled' then
    return jsonb_build_object('ok', false, 'error', 'This invitation has been disabled by the workspace owner.');
  end if;

  -- Strictly lock acceptance to the invited email address
  if v_auth_email = '' or v_auth_email <> lower(btrim(v_row.email)) then
    return jsonb_build_object(
      'ok', false,
      'emailMismatch', true,
      'error', 'This invite is locked to ' || v_row.email || '. Please sign in with that exact email.'
    );
  end if;

  if v_row.status = 'active' then
    return jsonb_build_object('ok', true, 'alreadyActive', true, 'role', v_row.role);
  end if;

  update public.team_members
     set status = 'active',
         member_user_id = v_uid,
         updated_at = now()
   where id = v_row.id;

  return jsonb_build_object(
    'ok', true,
    'role', v_row.role,
    'scopeType', coalesce(v_row.scope_type, 'workspace'),
    'scopeLabel', coalesce(nullif(v_row.scope_label, ''), 'Full workspace')
  );
end;
$$;

revoke all on function public.get_team_invite(text) from public;
revoke all on function public.accept_team_invite(text) from public;
grant execute on function public.get_team_invite(text) to anon, authenticated;
grant execute on function public.accept_team_invite(text) to anon, authenticated;
