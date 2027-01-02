begin;
select plan(12);

-- 1. RLS enabled on all new communication tables
select is((select relrowsecurity from pg_class where oid = 'public.conversations'::regclass), true, 'conversations RLS enabled');
select is((select relrowsecurity from pg_class where oid = 'public.conversation_participants'::regclass), true, 'conversation_participants RLS enabled');
select is((select relrowsecurity from pg_class where oid = 'public.messages'::regclass), true, 'messages RLS enabled');
select is((select relrowsecurity from pg_class where oid = 'public.member_renewal_requests'::regclass), true, 'member_renewal_requests RLS enabled');

-- 2. Direct write privileges revoked from authenticated role (mutations go strictly through comm_command RPC)
select is(has_table_privilege('authenticated', 'public.conversations', 'INSERT'), false, 'authenticated cannot direct INSERT conversations');
select is(has_table_privilege('authenticated', 'public.messages', 'INSERT'), false, 'authenticated cannot direct INSERT messages');
select is(has_table_privilege('authenticated', 'public.messages', 'UPDATE'), false, 'authenticated cannot direct UPDATE messages');
select is(has_table_privilege('authenticated', 'public.messages', 'DELETE'), false, 'authenticated cannot direct DELETE messages');
select is(has_table_privilege('authenticated', 'public.member_renewal_requests', 'INSERT'), false, 'authenticated cannot direct INSERT member_renewal_requests');

-- 3. Anonymous role cannot execute comm_command or comm_unread_counts
select is(has_function_privilege('anon', 'public.comm_command(uuid, text, jsonb)', 'EXECUTE'), false, 'anon cannot execute comm_command');
select is(has_function_privilege('anon', 'public.comm_unread_counts(uuid)', 'EXECUTE'), false, 'anon cannot execute comm_unread_counts');

-- 4. Security definer functions lock search_path
select ok(
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'comm_command'
      and p.prosecdef = true
      and array_to_string(p.proconfig, ',') like '%search_path=public, pg_temp%'
  ),
  'comm_command uses security definer with locked search_path'
);

select * from finish();
rollback;
