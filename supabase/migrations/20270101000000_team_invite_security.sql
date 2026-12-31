-- Email-locked invites, per-item access, member-safe reads and writes
alter table public.team_members
  add column if not exists all_orders boolean not null default false,
  add column if not exists all_tasks boolean not null default false,
  add column if not exists order_ids text[] not null default '{}',
  add column if not exists task_ids text[] not null default '{}';

-- Members must never read the raw row (it holds the token); they use the RPCs below.
drop policy if exists "team_members_self_read" on public.team_members;

update public.team_members set role = 'partner' where role = 'owner';

-- Undo invites that were accepted by a different email
update public.team_members t
   set status = 'invited', member_user_id = null,
       invite_token = replace(gen_random_uuid()::text, '-', '')
  from auth.users u
 where u.id = t.member_user_id and lower(u.email) <> lower(t.email);

create or replace function public.get_team_invite(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.team_members; v_ws text;
begin
  select * into r from public.team_members where invite_token = btrim(coalesce(p_token, ''));
  if r.id is null then
    return jsonb_build_object('found', false, 'error', 'Invite link not found or revoked.');
  end if;
  select nullif(display_name, '') into v_ws from public.profiles where id = r.user_id;
  return jsonb_build_object(
    'found', true,
    'workspaceName', coalesce(v_ws, 'OrdinaDeck Workspace'),
    'emailHint', left(r.email, 2) || '***@' || split_part(r.email, '@', 2),
    'name', r.name, 'role', r.role, 'status', r.status,
    'isMine', coalesce(r.member_user_id = auth.uid(), false),
    'allOrders', r.all_orders, 'allTasks', r.all_tasks,
    'orderCount', cardinality(r.order_ids), 'taskCount', cardinality(r.task_ids));
end; $$;

create or replace function public.accept_team_invite(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.team_members; v_email text;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'requiresAuth', true);
  end if;
  select * into r from public.team_members
   where invite_token = btrim(coalesce(p_token, '')) for update;
  if r.id is null then
    return jsonb_build_object('ok', false, 'error', 'Invite link not found or revoked.');
  end if;
  if r.status = 'disabled' then
    return jsonb_build_object('ok', false, 'error', 'This invitation was disabled by the owner.');
  end if;
  select lower(email) into v_email from auth.users
   where id = auth.uid() and email_confirmed_at is not null;
  if v_email is distinct from lower(r.email) then
    return jsonb_build_object('ok', false, 'error', 'This invite belongs to another email. Sign in with the invited email address.');
  end if;
  if r.member_user_id is not null and r.member_user_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'This invite has already been used.');
  end if;
  update public.team_members
     set status = 'active', member_user_id = auth.uid(), updated_at = now()
   where id = r.id;
  return jsonb_build_object('ok', true, 'role', r.role, 'alreadyActive', r.status = 'active');
end; $$;

-- Everything shared with the signed-in member. Amounts are sent to partners only.
create or replace function public.get_shared_with_me()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'membershipId', m.id, 'role', m.role,
    'workspaceName', coalesce((select nullif(p.display_name, '') from public.profiles p where p.id = m.user_id), 'OrdinaDeck Workspace'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'title', o.title, 'client', o.client_name, 'due', o.due_date,
        'done', o.delivery_status = 'completed',
        'amount', case when m.role = 'partner' then o.gross_amount end,
        'currency', o.currency) order by o.due_date nulls last)
      from public.orders o
      where o.user_id = m.user_id and (m.all_orders or o.id::text = any(m.order_ids))), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'due', t.due_date, 'done', t.is_done) order by t.due_date nulls last)
      from public.tasks t
      where t.user_id = m.user_id and (t.id::text = any(m.task_ids) or (m.all_tasks and t.kind = 'work'))), '[]'::jsonb)
  )), '[]'::jsonb)
  from public.team_members m
  where m.member_user_id = auth.uid() and m.status = 'active';
$$;

create or replace function public.set_shared_item_done(p_membership text, p_kind text, p_id text, p_done boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare m public.team_members;
begin
  select * into m from public.team_members
   where id = p_membership and member_user_id = auth.uid() and status = 'active'
     and role in ('partner', 'assistant');
  if m.id is null then return false; end if;
  if p_kind = 'order' then
    update public.orders set delivery_status = case when p_done then 'completed' else 'active' end, updated_at = now()
     where id::text = p_id and user_id = m.user_id and (m.all_orders or id::text = any(m.order_ids));
  elsif p_kind = 'task' then
    update public.tasks set is_done = p_done, is_doing = false, updated_at = now()
     where id::text = p_id and user_id = m.user_id and (id::text = any(m.task_ids) or (m.all_tasks and kind = 'work'));
  else
    return false;
  end if;
  return found;
end; $$;

revoke all on function public.get_shared_with_me() from public, anon;
revoke all on function public.set_shared_item_done(text, text, text, boolean) from public, anon;
grant execute on function public.get_shared_with_me() to authenticated;
grant execute on function public.set_shared_item_done(text, text, text, boolean) to authenticated;
