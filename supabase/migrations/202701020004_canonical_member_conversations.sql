-- GYM-MSG-001: One canonical direct conversation per (gym_id, member_id).
-- Safely merges any existing duplicate member conversations without losing a single message,
-- then enforces uniqueness at the database level and makes comm_command('create_conversation')
-- reuse the canonical conversation safely under concurrency.

-- 1. Transactional deduplication of existing duplicate member conversations.
do $$
declare
  grp record;
  canon_id uuid;
  dup record;
  moved_msgs int;
  before_total bigint;
  after_total bigint;
begin
  select count(*) into before_total from public.messages;

  for grp in
    select gym_id, member_id
    from public.conversations
    where member_id is not null
    group by gym_id, member_id
    having count(*) > 1
  loop
    -- Pick canonical conversation: prefer unarchived, then earliest created_at, then smallest id.
    select id into canon_id
    from public.conversations
    where gym_id = grp.gym_id and member_id = grp.member_id
    order by (archived_at is null) desc, created_at asc, id asc
    limit 1;

    for dup in
      select id, archived_at
      from public.conversations
      where gym_id = grp.gym_id and member_id = grp.member_id and id <> canon_id
      order by created_at asc, id asc
    loop
      -- Merge participants preserving latest read state.
      insert into public.conversation_participants (conversation_id, gym_id, user_id, role, last_read_at, joined_at)
      select canon_id, p.gym_id, p.user_id, p.role, p.last_read_at, p.joined_at
      from public.conversation_participants p
      where p.conversation_id = dup.id
      on conflict (conversation_id, user_id) do update
        set last_read_at = case
          when public.conversation_participants.last_read_at is null then excluded.last_read_at
          when excluded.last_read_at is null then public.conversation_participants.last_read_at
          else greatest(public.conversation_participants.last_read_at, excluded.last_read_at)
        end;

      -- Guard against any accidental client_key collision across merged threads without deleting messages.
      update public.messages m
      set client_key = gen_random_uuid()
      where m.conversation_id = dup.id
        and exists (
          select 1 from public.messages existing
          where existing.conversation_id = canon_id
            and existing.client_key = m.client_key
        );

      -- Move every message into the canonical conversation.
      update public.messages
      set conversation_id = canon_id
      where conversation_id = dup.id;
      get diagnostics moved_msgs = row_count;

      -- Reopen canonical conversation if any merged duplicate was unarchived.
      if dup.archived_at is null then
        update public.conversations set archived_at = null where id = canon_id;
      end if;

      -- Remove the now-empty duplicate conversation shell only.
      delete from public.conversations c
      where c.id = dup.id
        and not exists (select 1 from public.messages m where m.conversation_id = c.id);

      insert into public.audit_logs (gym_id, action, subject, detail)
      values (
        grp.gym_id,
        'comm_dedupe_merge',
        canon_id,
        jsonb_build_object('merged_conversation_id', dup.id, 'moved_messages', moved_msgs)::text
      );
    end loop;

    -- Recalculate canonical metadata from preserved messages.
    update public.conversations c
    set
      last_message_at = coalesce(
        (select max(m.created_at) from public.messages m where m.conversation_id = canon_id),
        c.last_message_at
      ),
      updated_at = now()
    where c.id = canon_id;
  end loop;

  select count(*) into after_total from public.messages;
  if after_total <> before_total then
    raise exception 'Message count mismatch during conversation dedupe: before=%, after=%', before_total, after_total;
  end if;
end $$;

-- 2. Database-level uniqueness: exactly ONE direct conversation per (gym_id, member_id).
create unique index if not exists conversations_one_per_member_idx
  on public.conversations (gym_id, member_id)
  where member_id is not null;

-- 3. Inbox counters RPC: cleanly distinguishes total conversations, unread conversations, and unread messages.
create or replace function public.comm_inbox_summary(g uuid)
returns table (
  total_conversations bigint,
  unread_conversations bigint,
  total_unread_messages bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with per_conv as (
    select
      c.id,
      count(m.id)::bigint as unread_count
    from public.conversations c
    left join public.conversation_participants p
      on p.conversation_id = c.id and p.user_id = auth.uid()
    left join public.messages m
      on m.conversation_id = c.id
      and m.sender_id <> auth.uid()
      and m.created_at > coalesce(p.last_read_at, '1970-01-01'::timestamptz)
    where c.gym_id = g
      and c.archived_at is null
      and private.can_access_conversation(c.id)
    group by c.id
  )
  select
    count(*)::bigint as total_conversations,
    count(*) filter (where unread_count > 0)::bigint as unread_conversations,
    coalesce(sum(unread_count), 0)::bigint as total_unread_messages
  from per_conv;
$$;

revoke all on function public.comm_inbox_summary(uuid) from public, anon;
grant execute on function public.comm_inbox_summary(uuid) to authenticated;

-- 4. Update comm_command('create_conversation') to reuse canonical member conversation safely under concurrency.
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
  inserted_msg_id uuid;
  reused boolean := false;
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

    if mem_id is not null then
      -- Concurrency-safe canonical conversation lookup / creation (one per gym + member).
      select id into new_id
      from public.conversations
      where gym_id = g and member_id = mem_id
      for update;

      if new_id is null then
        insert into public.conversations (gym_id, member_id, category, subject, created_by)
        values (g, mem_id, cat, subj, actor)
        on conflict (gym_id, member_id) where member_id is not null do nothing
        returning id into new_id;
      else
        reused := true;
      end if;

      if new_id is null then
        select id into new_id
        from public.conversations
        where gym_id = g and member_id = mem_id;
        reused := true;
      end if;
    else
      insert into public.conversations (gym_id, member_id, category, subject, created_by)
      values (g, null, cat, subj, actor)
      returning id into new_id;
    end if;

    if reused then
      update public.conversations
      set last_message_at = now(), updated_at = now(), archived_at = null
      where id = new_id;
    end if;

    insert into public.conversation_participants (conversation_id, gym_id, user_id, role, last_read_at)
    values (new_id, g, actor, r, now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();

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
    on conflict (conversation_id, client_key) do nothing
    returning id into inserted_msg_id;

    if inserted_msg_id is not null and m_row.id is not null and m_row.user_id is distinct from actor then
      insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
      values (g, m_row.id, 'message', 'msg/' || ckey::text, left('New message: ' || subj, 140))
      on conflict do nothing;
    end if;

    if not reused then
      insert into public.audit_logs (gym_id, actor, action, subject) values (g, actor, 'comm_create', new_id);
    end if;
    return new_id;

  elsif action = 'send_message' then
    if conv_id is null or txt = '' then raise exception 'Conversation and message required'; end if;
    if not private.can_access_conversation(conv_id) then raise exception 'Unauthorized conversation'; end if;
    select * into c_row from public.conversations where id = conv_id and gym_id = g;
    if not found then raise exception 'Conversation not found'; end if;

    insert into public.messages (gym_id, conversation_id, sender_id, sender_role, body, client_key)
    values (g, conv_id, actor, r, txt, ckey)
    on conflict (conversation_id, client_key) do nothing
    returning id into inserted_msg_id;

    if inserted_msg_id is not null then
      update public.conversations set last_message_at = now(), updated_at = now(), archived_at = null where id = conv_id;
    end if;

    insert into public.conversation_participants (conversation_id, gym_id, user_id, role, last_read_at)
    values (conv_id, g, actor, r, now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();

    if inserted_msg_id is not null and c_row.member_id is not null and r <> 'member' then
      insert into public.notification_jobs (gym_id, member_id, kind, dedupe, message)
      values (g, c_row.member_id, 'message', 'msg/' || ckey::text, left('New reply: ' || c_row.subject, 140))
      on conflict do nothing;
    end if;

    return coalesce(inserted_msg_id, conv_id);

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
