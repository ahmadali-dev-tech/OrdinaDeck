-- OrdinaDeck: Ensure replace_marketplaces RPC exists for fresh Supabase deployments

create or replace function public.replace_marketplaces(items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if items is null or jsonb_typeof(items) <> 'array' then
    raise exception 'items must be a JSON array';
  end if;

  delete from public.marketplace_settings where user_id = v_uid;

  insert into public.marketplace_settings (user_id, name, fee_pct, sort_order)
  select
    v_uid,
    left(btrim(elem->>'name'), 60),
    greatest(0, least(100, coalesce((elem->>'fee_pct')::numeric, 0))),
    (ord - 1)::integer
  from jsonb_array_elements(items) with ordinality as t(elem, ord)
  where nullif(btrim(coalesce(elem->>'name', '')), '') is not null;
end;
$$;

revoke all on function public.replace_marketplaces(jsonb) from public;
grant execute on function public.replace_marketplaces(jsonb) to authenticated;
