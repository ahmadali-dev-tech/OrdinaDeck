-- OrdinaDeck: Public Team Invite lookup & accept RPCs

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

  select id, user_id, email, name, role, status, invited_at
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
    'invitedAt', v_row.invited_at
  );
end;
$$;

create or replace function public.accept_team_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'requiresAuth', true, 'error', 'Please sign in first to accept this invitation.');
  end if;

  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Invalid invite link.');
  end if;

  select id, status, role, email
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

  if v_row.status = 'active' then
    return jsonb_build_object('ok', true, 'alreadyActive', true, 'role', v_row.role);
  end if;

  update public.team_members
     set status = 'active',
         member_user_id = v_uid,
         updated_at = now()
   where id = v_row.id;

  return jsonb_build_object('ok', true, 'role', v_row.role);
end;
$$;

revoke all on function public.get_team_invite(text) from public;
revoke all on function public.accept_team_invite(text) from public;
grant execute on function public.get_team_invite(text) to anon, authenticated;
grant execute on function public.accept_team_invite(text) to anon, authenticated;
