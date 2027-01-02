-- Phase 2/3/4 hardening: unread counts, archive restore, rate limiting, and role-safe renewal reminders.
-- Zero breaking schema changes; preserves existing tables and RLS.

create index if not exists messages_conv_sender_time_idx
  on public.messages (conversation_id, sender_id, created_at desc);

create index if not exists messages_sender_rate_idx
  on public.messages (sender_id, created_at desc);

-- Per-conversation unread message count for the authenticated caller.
-- Only returns counts for conversations where private.can_access_conversation() is true.
create or replace function public.comm_unread_counts(g uuid)
returns table (conversation_id uuid, unread_count bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    c.id as conversation_id,
    count(m.id)::bigint as unread_count
  from public.conversations c
  left join public.conversation_participants p
    on p.conversation_id = c.id and p.user_id = auth.uid()
  left join public.messages m
    on m.conversation_id = c.id
    and m.sender_id <> auth.uid()
    and m.created_at > coalesce(p.last_read_at, '1970-01-01'::timestamptz)
  where c.gym_id = g
    and private.can_access_conversation(c.id)
  group by c.id;
$$;

revoke all on function public.comm_unread_counts(uuid) from public, anon;
grant execute on function public.comm_unread_counts(uuid) to authenticated;

-- Enhanced comm_command with rate limiting, archive restore, renewal reminder, and renewal request notifications.
create or replace function public.comm_command(g uuid, action text, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  r text := private.gym_role(g);
  conv_id uuid := nullif(p->>'conversation_id', '')::uuid;
  mem_id uuid := nullif(p->>'member_id', '')::uuid;
  plan_id uuid := nullif(p->>'plan_id', '')::uuid;
  req_id uuid := nullif(p->>'request_id', '')::uuid;
  ckey uuid := coalesce(nullif(p->>'client_key', '')::uuid, gen_random_uuid());
  cat text := coalesce(nullif(p->>'category', ''), 'general');
  subj text := left(btrim(coalesce(p->>'subject', '')), 160);
  txt text := left(btrim(coalesce(p->>'body', '')), 2000);
  gym_row public.gyms;
  m_row public.members;
  c_row public.conversations;
  r_row public.member_renewal_requests;
  today_local date;
  recent_msgs int;
  new_id uuid;
begin
  if actor is null or r is null or r = 'admin' then
    raise exception 'Unauthorized operation';
  end if;
  select * into gym_row from public.gyms where id = g and active;
  if not found then
    raise exception 'Gym is inactive';
  end if;

  if action in ('create_conversation', 'send_message') then
    select count(*) into recent_msgs
    from public.messages
    where sender_id = actor and created_at > now() - interval '1 minute';
    if recent_msgs >= 60 then
      raise exception 'Please wait a minute';
    end if;
  end if;

  if action = 'create_conversation' then
    if subj = '' or txt = '' then raise exception 'Subject and message are required'; end if;
    if cat not in ('general', 'support', 'training', 'renewal', 'payment') then
      raise exception 'Invalid conversation category';
    end if;

    if r = 'member' then
      select * into m_row from public.members where gym_id = g and user_id = actor and active limit 1;
      if not found then raise exception 'Member record not found'; end if;
      mem_id := m_row.id;
    elsif mem_id is not null then
      select * into m_row from public.members where gym_id = g and id = mem_id and active;
      if not found then raise exception 'Member not found'; end if;
      if r = 'trainer' and m_row.trainer_id is distinct from actor then
        raise exception 'Trainer can only message assigned members';
      end if;
    elsif r not in ('owner', 'staff', 'trainer') then
      raise exception 'Member is required';
    end if;

    insert into public.conversations (gym_id, member_id, category, subject, created_by)
    values (g, mem_id, cat, subj, actor)
    returning id into new_id;

    insert into public.conversation_participants (conversation_id, gym_id, user_id, role, last_read_at)
    values (new_id, g, actor, r, now())
    on conflict do nothing;

    if m_row.user_id is not null then
      insert into public.conversation_participants (conversation_id, gym_id, user_id, role)
      values (new_id, g, m_row.user_id, 'member')
      on conflict do nothing;
    end if;

    insert into public.conversation_participants (conversation_id, gym_id, user_id, role)
    select new_id, g, gu.user_id, 'owner'
    from public.gym_users gu
    where gu.gym_id = g and gu.role = 'owner' and gu.active
    on conflict do nothing;

    if cat = 'training' and m_row.trainer_id is not null then
      insert into public.conversation_participants (conversation_id, gym_id, user_id, role)
      values (new_id, g, m_row.trainer_id, 'trainer')
      on conflict do nothing;
    end if;

    insert into public.messages (gym_id, conversation_id, sender_id, sender_role, body, client_key)
    values (g, new_id, actor, r, txt, ckey)
    on conflict (conversation_id, client_key) do nothing;

    if m_row.id is not null and m_row.user_id is distinct from actor then
      insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
      values (g, m_row.id, 'message', 'msg/' || ckey::text, left('New message: ' || subj, 140))
      on conflict do nothing;
    end if;

    insert into public.audit_logs (gym_id, actor, action, subject) values (g, actor, 'comm_create', new_id);
    return new_id;

  elsif action = 'send_message' then
    if conv_id is null or txt = '' then raise exception 'Conversation and message required'; end if;
    if not private.can_access_conversation(conv_id) then raise exception 'Unauthorized conversation'; end if;
    select * into c_row from public.conversations where id = conv_id and gym_id = g;
    if not found then raise exception 'Conversation not found'; end if;

    insert into public.messages (gym_id, conversation_id, sender_id, sender_role, body, client_key)
    values (g, conv_id, actor, r, txt, ckey)
    on conflict (conversation_id, client_key) do nothing
    returning id into new_id;

    update public.conversations set last_message_at = now(), updated_at = now(), archived_at = null where id = conv_id;
    insert into public.conversation_participants (conversation_id, gym_id, user_id, role, last_read_at)
    values (conv_id, g, actor, r, now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();

    if c_row.member_id is not null and r <> 'member' then
      insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
      values (g, c_row.member_id, 'message', 'msg/' || ckey::text, left('New reply: ' || c_row.subject, 140))
      on conflict do nothing;
    end if;

    return coalesce(new_id, conv_id);

  elsif action = 'mark_read' then
    if conv_id is null then raise exception 'Conversation required'; end if;
    if not private.can_access_conversation(conv_id) then raise exception 'Unauthorized conversation'; end if;
    insert into public.conversation_participants (conversation_id, gym_id, user_id, role, last_read_at)
    values (conv_id, g, actor, r, now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();
    return conv_id;

  elsif action = 'archive' then
    if conv_id is null then raise exception 'Conversation required'; end if;
    if not private.can_access_conversation(conv_id) then raise exception 'Unauthorized conversation'; end if;
    if r not in ('owner', 'staff') then raise exception 'Only owner or staff can archive conversations'; end if;
    update public.conversations set archived_at = now(), updated_at = now() where id = conv_id and gym_id = g;
    return conv_id;

  elsif action = 'restore' then
    if conv_id is null then raise exception 'Conversation required'; end if;
    if not private.can_access_conversation(conv_id) then raise exception 'Unauthorized conversation'; end if;
    if r not in ('owner', 'staff') then raise exception 'Only owner or staff can restore conversations'; end if;
    update public.conversations set archived_at = null, updated_at = now() where id = conv_id and gym_id = g;
    return conv_id;

  elsif action = 'send_renewal_reminder' then
    if r not in ('owner', 'staff', 'trainer') then raise exception 'Unauthorized operation'; end if;
    if mem_id is null then raise exception 'Member ID required'; end if;
    select * into m_row from public.members where gym_id = g and id = mem_id and active;
    if not found then raise exception 'Member not found'; end if;
    if r = 'trainer' and m_row.trainer_id is distinct from actor then
      raise exception 'Trainer can only remind assigned members';
    end if;
    today_local := (now() at time zone coalesce(nullif(gym_row.timezone, ''), 'Asia/Kolkata'))::date;
    insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
    values (
      g,
      m_row.id,
      'renewal',
      'manual_renewal/' || today_local::text || '/' || m_row.id::text,
      'Membership renewal reminder from ' || left(gym_row.name, 80) || '. Open GymOrbit to check your status.'
    )
    on conflict do nothing
    returning id into new_id;
    insert into public.audit_logs (gym_id, actor, action, subject) values (g, actor, 'renewal_remind', m_row.id);
    return coalesce(new_id, m_row.id);

  elsif action = 'request_renewal' then
    if r <> 'member' then raise exception 'Only members can submit renewal requests'; end if;
    select * into m_row from public.members where gym_id = g and user_id = actor and active limit 1;
    if not found then raise exception 'Member record not found'; end if;
    if plan_id is not null and not exists (select 1 from public.plans where gym_id = g and id = plan_id and active) then
      raise exception 'Selected plan is unavailable';
    end if;
    insert into public.member_renewal_requests (gym_id, member_id, requested_plan_id, note, created_by)
    values (g, m_row.id, plan_id, left(coalesce(p->>'note', ''), 500), actor)
    returning id into new_id;
    insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
    values (g, m_row.id, 'renewal_request', 'rreq/' || new_id::text, 'Your membership renewal request has been received.')
    on conflict do nothing;
    insert into public.audit_logs (gym_id, actor, action, subject) values (g, actor, 'renewal_request', new_id);
    return new_id;

  elsif action = 'resolve_renewal_request' then
    if r not in ('owner', 'staff') then raise exception 'Unauthorized operation'; end if;
    if req_id is null then raise exception 'Request ID required'; end if;
    if coalesce(p->>'status', '') not in ('acknowledged', 'completed', 'cancelled') then
      raise exception 'Invalid status';
    end if;
    update public.member_renewal_requests
    set status = p->>'status', resolved_by = actor, updated_at = now()
    where id = req_id and gym_id = g
    returning * into r_row;
    if r_row.id is null then raise exception 'Renewal request not found'; end if;
    insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
    values (g, r_row.member_id, 'renewal_request', 'rreq_upd/' || r_row.id::text || '/' || (p->>'status'), 'Renewal request updated: ' || (p->>'status'))
    on conflict do nothing;
    return r_row.id;

  else
    raise exception 'Unknown communication action';
  end if;
end $$;

revoke all on function public.comm_command(uuid, text, jsonb) from public, anon;
grant execute on function public.comm_command(uuid, text, jsonb) to authenticated;
