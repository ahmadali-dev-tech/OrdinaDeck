\set ON_ERROR_STOP on
create schema t; grant usage on schema t to authenticated, anon;
create function t.expect_err(q text, pat text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm ~* pat then return; end if; raise exception 'wrong error for [%]: %', q, sqlerrm;
  end;
  raise exception 'expected error /%/ but statement succeeded: %', pat, q;
end $$;
create function t.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL %: got %, want %', msg, a, b; end if; end $$;
grant execute on all functions in schema t to authenticated, anon;

insert into auth.users (id, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '{"display_name":"Alice"}'), ('bbbbbbbb-0000-0000-0000-000000000002', '{}');

-- ── Alice ──
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false); set role authenticated;
select t.eq((select count(*) from public.marketplace_settings)::int, 6, 'signup seeds 6 marketplaces');
select t.eq((select display_name from public.profiles), 'Alice', 'profile created from signup metadata');
select t.eq((select base_currency from public.user_preferences), 'USD', 'preferences created');
insert into public.income_transactions (id, amount, currency, category) values ('11111111-0000-0000-0000-000000000001', 200, 'USD', 'Orders');
insert into public.orders (id, title, client_name, marketplace, gross_amount, currency, fee_pct, fee_amount, net_amount, income_id, payment_status)
  values ('22222222-0000-0000-0000-000000000001', 'Logo', 'Acme', 'Fiverr', 250, 'USD', 20, 50, 200, '11111111-0000-0000-0000-000000000001', 'paid');
select t.eq((select count(*) from public.clients)::int, 1, 'client auto-created');
select t.eq((select client_id is not null from public.orders), true, 'order linked to client');
update public.orders set client_name = 'ACME' where id = '22222222-0000-0000-0000-000000000001';
select t.eq((select count(*) from public.clients)::int, 1, 'client name match is case-insensitive');
select t.eq((select count(*) from public.categories where kind = 'income')::int, 1, 'category remembered');
insert into public.notes (id, title) values ('33333333-0000-0000-0000-000000000001', 'n'); select pg_sleep(0.05);
update public.notes set title = 'n2' where id = '33333333-0000-0000-0000-000000000001';
select t.eq((select updated_at > created_at from public.notes), true, 'updated_at trigger');
insert into public.ai_conversations (id) values ('44444444-0000-0000-0000-000000000001');
insert into public.ai_messages (conversation_id, role, content, payload) values ('44444444-0000-0000-0000-000000000001', 'user', 'hi', '{"voice":true}');
select t.expect_err($$update public.orders set user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'row-level security');

-- ── Bob cannot see or touch Alice's data ──
reset role; select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false); set role authenticated;
select t.eq((select count(*) from public.orders)::int, 0, 'bob sees no orders');
select t.eq((select count(*) from public.income_transactions)::int, 0, 'bob sees no income');
select t.eq((select count(*) from public.clients)::int, 0, 'bob sees no clients');
select t.eq((select count(*) from public.ai_messages)::int, 0, 'bob sees no ai messages');
select t.eq((select count(*) from public.profiles)::int, 1, 'bob sees only his own profile');
with u as (update public.orders set title = 'hacked' returning 1) select t.eq((select count(*) from u)::int, 0, 'bob cannot update alice order');
with d as (delete from public.income_transactions returning 1) select t.eq((select count(*) from d)::int, 0, 'bob cannot delete alice income');
select t.expect_err($$insert into public.income_transactions (user_id, amount, currency) values ('aaaaaaaa-0000-0000-0000-000000000001', 5, 'USD')$$, 'row-level security');
select t.expect_err($$insert into public.orders (title, gross_amount, currency, net_amount, income_id) values ('x', 10, 'USD', 10, '11111111-0000-0000-0000-000000000001')$$, 'foreign key');
select t.expect_err($$insert into public.ai_messages (conversation_id, role) values ('44444444-0000-0000-0000-000000000001', 'user')$$, 'foreign key');

-- ── Constraints ──
select t.expect_err($$insert into public.income_transactions (amount, currency) values (-5, 'USD')$$, 'check');
select t.expect_err($$insert into public.income_transactions (amount, currency) values (5, 'usd')$$, 'check');
select t.expect_err($$insert into public.orders (title, gross_amount, currency, fee_pct, net_amount) values ('x', 100, 'USD', 101, 100)$$, 'check');
select t.expect_err($$insert into public.orders (title, gross_amount, currency, fee_pct, fee_amount, net_amount) values ('x', 100, 'USD', 10, 10, 50)$$, 'orders_net_ck');
select t.expect_err($$insert into public.orders (title, gross_amount, currency, net_amount, delivery_status) values ('x', 100, 'USD', 100, 'bogus')$$, 'check');
select t.expect_err($$insert into public.tasks (title, is_done, is_doing) values ('x', true, true)$$, 'check');
select t.expect_err($$insert into public.expense_transactions (amount, currency, recurring, recurrence_cycle) values (5, 'USD', false, 'monthly')$$, 'check');
select t.expect_err($$insert into public.notes (title, body) values (repeat('x', 201), '')$$, 'check');

-- ── Marketplace presets: atomic, per-user ──
select public.replace_marketplaces('[{"name":"Toptal","fee_pct":5},{"name":"Direct","fee_pct":0}]');
select t.eq((select count(*) from public.marketplace_settings)::int, 2, 'bob replaced presets');
select t.expect_err($$select public.replace_marketplaces('[{"name":"X","fee_pct":1},{"name":"x","fee_pct":2}]')$$, 'unique');
select t.eq((select count(*) from public.marketplace_settings)::int, 2, 'failed replace rolled back');

-- ── Alice again: FK set-null, cascade, untouched presets ──
reset role; select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false); set role authenticated;
select t.eq((select count(*) from public.marketplace_settings)::int, 6, 'alice presets untouched by bob');
delete from public.income_transactions;
select t.eq((select income_id is null from public.orders), true, 'deleting income clears order link');
delete from public.ai_conversations;
select t.eq((select count(*) from public.ai_messages)::int, 0, 'messages cascade with conversation');

-- ── Anonymous role has no access ──
reset role; set role anon;
select t.expect_err($$select * from public.orders$$, 'permission denied');
select t.expect_err($$select * from public.profiles$$, 'permission denied');
select t.expect_err($$select public.replace_marketplaces('[{"name":"a","fee_pct":1}]')$$, 'permission denied');
reset role;
select 'ALL DB TESTS PASSED' as result;
