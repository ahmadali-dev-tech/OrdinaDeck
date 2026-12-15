-- Shareable quote portal link + client one-click accept & auto-order conversion

alter table public.quotes
  add column if not exists share_token text,
  add column if not exists accepted_at timestamptz;

update public.quotes
   set share_token = encode(gen_random_bytes(16), 'hex')
 where share_token is null;

alter table public.quotes
  alter column share_token set default encode(gen_random_bytes(16), 'hex');

create unique index if not exists quotes_share_token_uidx
  on public.quotes (share_token)
  where share_token is not null;

-- Public read-only fetch of a single quote by its unguessable share_token
create or replace function public.get_shared_quote(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q public.quotes%rowtype;
  v_ws text;
  v_fee numeric(14,2);
begin
  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('found', false);
  end if;

  select * into v_q
    from public.quotes
   where share_token = btrim(p_token)
   limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(nullif(display_name, ''), 'OrdinaDeck Workspace')
    into v_ws
    from public.profiles
   where id = v_q.user_id;

  v_fee := round((v_q.gross_amount * v_q.fee_pct / 100.0)::numeric, 2);

  return jsonb_build_object(
    'found', true,
    'id', v_q.id,
    'number', 'QT-' || replace(to_char(v_q.created_at, 'YYYY-MM'), '-', '') || '-' || upper(left(v_q.id::text, 4)),
    'title', v_q.title,
    'client', v_q.client_name,
    'workspaceName', coalesce(v_ws, 'OrdinaDeck Workspace'),
    'marketplace', v_q.marketplace,
    'scope', v_q.scope,
    'amount', v_q.gross_amount,
    'fee', v_fee,
    'net', v_q.gross_amount - v_fee,
    'currency', v_q.currency,
    'date', to_char(v_q.created_at, 'YYYY-MM-DD'),
    'dueDate', case when v_q.valid_until is not null then to_char(v_q.valid_until, 'YYYY-MM-DD') else null end,
    'status', v_q.status,
    'notes', v_q.notes,
    'orderId', v_q.order_id,
    'acceptedAt', v_q.accepted_at,
    'shareToken', v_q.share_token
  );
end;
$$;

-- Client clicks "Accept & Start Order" on the shared quote portal
create or replace function public.accept_shared_quote(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q public.quotes%rowtype;
  v_fee numeric(14,2);
  v_net numeric(14,2);
  v_order_id uuid;
  v_now timestamptz := now();
begin
  if p_token is null or char_length(btrim(p_token)) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Invalid quote link.');
  end if;

  select * into v_q
    from public.quotes
   where share_token = btrim(p_token)
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Quote not found or expired.');
  end if;

  if v_q.status = 'declined' then
    return jsonb_build_object('ok', false, 'error', 'This quote was declined.');
  end if;

  if v_q.status = 'converted' and v_q.order_id is not null then
    return jsonb_build_object(
      'ok', true,
      'alreadyAccepted', true,
      'orderId', v_q.order_id,
      'acceptedAt', v_q.accepted_at
    );
  end if;

  v_fee := round((v_q.gross_amount * v_q.fee_pct / 100.0)::numeric, 2);
  v_net := v_q.gross_amount - v_fee;

  insert into public.orders (
    user_id,
    client_name,
    title,
    marketplace,
    description,
    gross_amount,
    currency,
    fee_pct,
    fee_amount,
    net_amount,
    order_date,
    due_date,
    delivery_status,
    payment_status,
    notes
  )
  values (
    v_q.user_id,
    v_q.client_name,
    v_q.title,
    coalesce(nullif(v_q.marketplace, ''), 'Direct'),
    left(coalesce(v_q.scope, ''), 2000),
    v_q.gross_amount,
    v_q.currency,
    v_q.fee_pct,
    v_fee,
    v_net,
    current_date,
    v_q.valid_until,
    'active',
    'unpaid',
    left(coalesce(nullif(v_q.notes, ''), 'Accepted by client via quote portal (' || v_q.title || ')'), 2000)
  )
  returning id into v_order_id;

  update public.quotes
     set status = 'converted',
         order_id = v_order_id::text,
         accepted_at = coalesce(accepted_at, v_now)
   where id = v_q.id;

  return jsonb_build_object(
    'ok', true,
    'alreadyAccepted', false,
    'orderId', v_order_id::text,
    'acceptedAt', v_now
  );
end;
$$;

revoke all on function public.get_shared_quote(text) from public;
revoke all on function public.accept_shared_quote(text) from public;
grant execute on function public.get_shared_quote(text) to anon, authenticated;
grant execute on function public.accept_shared_quote(text) to anon, authenticated;
