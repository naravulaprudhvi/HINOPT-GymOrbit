-- Phase 2 & 4: Unified Communication Center (conversations, private messages, renewal requests)
-- Backward-compatible, tenant-isolated, strict RLS + security definer RPC.

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id),
  member_id uuid,
  category text not null default 'general' check (category in ('general', 'support', 'training', 'renewal', 'payment')),
  subject text not null check (length(btrim(subject)) between 1 and 160),
  created_by uuid not null references auth.users(id),
  archived_at timestamptz,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gym_id, id),
  foreign key (gym_id, member_id) references public.members(gym_id, id)
);

create index if not exists conversations_gym_last_idx
  on public.conversations (gym_id, last_message_at desc)
  where archived_at is null;

create index if not exists conversations_gym_member_idx
  on public.conversations (gym_id, member_id)
  where member_id is not null;

create table if not exists public.conversation_participants (
  conversation_id uuid not null,
  gym_id uuid not null references public.gyms(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner', 'staff', 'trainer', 'member')),
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id),
  foreign key (gym_id, conversation_id) references public.conversations(gym_id, id) on delete cascade
);

create index if not exists conv_participants_user_idx
  on public.conversation_participants (user_id, gym_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id),
  conversation_id uuid not null,
  sender_id uuid not null references auth.users(id),
  sender_role text not null check (sender_role in ('owner', 'staff', 'trainer', 'member')),
  body text not null check (length(btrim(body)) between 1 and 2000),
  client_key uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (conversation_id, client_key),
  foreign key (gym_id, conversation_id) references public.conversations(gym_id, id) on delete cascade
);

create index if not exists messages_conv_created_idx
  on public.messages (conversation_id, created_at desc);

create table if not exists public.member_renewal_requests (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id),
  member_id uuid not null,
  requested_plan_id uuid,
  note text not null default '' check (length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'acknowledged', 'completed', 'cancelled')),
  created_by uuid not null references auth.users(id),
  resolved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gym_id, id),
  foreign key (gym_id, member_id) references public.members(gym_id, id),
  foreign key (gym_id, requested_plan_id) references public.plans(gym_id, id)
);

create index if not exists member_renewal_requests_gym_status_idx
  on public.member_renewal_requests (gym_id, status, created_at desc);

-- Helper: fail-closed access check for conversations & messages.
-- Trainers lose access automatically if a member is reassigned to another trainer.
create or replace function private.can_access_conversation(c_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  c public.conversations;
  r text;
begin
  if actor is null then return false; end if;
  select * into c from public.conversations where id = c_id;
  if not found then return false; end if;
  r := private.gym_role(c.gym_id);
  if r is null or r = 'admin' then return false; end if;
  if r = 'owner' then return true; end if;
  if not exists (
    select 1 from public.conversation_participants p
    where p.conversation_id = c_id and p.user_id = actor and p.gym_id = c.gym_id
  ) then
    return false;
  end if;
  if r = 'trainer' and c.member_id is not null then
    return exists (
      select 1 from public.members m
      where m.gym_id = c.gym_id and m.id = c.member_id and m.trainer_id = actor and m.active
    );
  end if;
  if r = 'member' and c.member_id is not null then
    return exists (
      select 1 from public.members m
      where m.gym_id = c.gym_id and m.id = c.member_id and m.user_id = actor and m.active
    );
  end if;
  return r = 'staff';
end $$;

revoke all on function private.can_access_conversation(uuid) from public, anon;
grant execute on function private.can_access_conversation(uuid) to authenticated;

-- RLS policies: read-only via RLS; ALL mutations go through validated security-definer comm_command RPC.
alter table public.conversations enable row level security;
revoke all on public.conversations from public, anon, authenticated;
grant select on public.conversations to authenticated;

drop policy if exists conversations_read on public.conversations;
create policy conversations_read
  on public.conversations for select to authenticated
  using (private.can_access_conversation(id));

alter table public.conversation_participants enable row level security;
revoke all on public.conversation_participants from public, anon, authenticated;
grant select on public.conversation_participants to authenticated;

drop policy if exists conv_participants_read on public.conversation_participants;
create policy conv_participants_read
  on public.conversation_participants for select to authenticated
  using (private.can_access_conversation(conversation_id));

alter table public.messages enable row level security;
revoke all on public.messages from public, anon, authenticated;
grant select on public.messages to authenticated;

drop policy if exists messages_read on public.messages;
create policy messages_read
  on public.messages for select to authenticated
  using (private.can_access_conversation(conversation_id));

alter table public.member_renewal_requests enable row level security;
revoke all on public.member_renewal_requests from public, anon, authenticated;
grant select on public.member_renewal_requests to authenticated;

drop policy if exists member_renewal_requests_read on public.member_renewal_requests;
create policy member_renewal_requests_read
  on public.member_renewal_requests for select to authenticated
  using (
    private.gym_role(gym_id) in ('owner', 'staff')
    or (private.gym_role(gym_id) = 'member' and exists (
      select 1 from public.members m
      where m.gym_id = member_renewal_requests.gym_id and m.id = member_renewal_requests.member_id and m.user_id = auth.uid()
    ))
  );

-- Authorized Communication & Smart Renewal RPC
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
  m_row public.members;
  c_row public.conversations;
  new_id uuid;
begin
  if actor is null or r is null or r = 'admin' then
    raise exception 'Unauthorized operation';
  end if;
  if not exists (select 1 from public.gyms where id = g and active) then
    raise exception 'Gym is inactive';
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

    -- Add member user if linked
    if m_row.user_id is not null then
      insert into public.conversation_participants (conversation_id, gym_id, user_id, role)
      values (new_id, g, m_row.user_id, 'member')
      on conflict do nothing;
    end if;

    -- Add gym owner(s) so management has authorized oversight
    insert into public.conversation_participants (conversation_id, gym_id, user_id, role)
    select new_id, g, gu.user_id, 'owner'
    from public.gym_users gu
    where gu.gym_id = g and gu.role = 'owner' and gu.active
    on conflict do nothing;

    -- Add assigned trainer for training conversations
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
    update public.conversation_participants set last_read_at = now()
    where conversation_id = conv_id and user_id = actor;
    return conv_id;

  elsif action = 'archive' then
    if conv_id is null then raise exception 'Conversation required'; end if;
    if not private.can_access_conversation(conv_id) then raise exception 'Unauthorized conversation'; end if;
    if r not in ('owner', 'staff') then raise exception 'Only owner or staff can archive conversations'; end if;
    update public.conversations set archived_at = now(), updated_at = now() where id = conv_id and gym_id = g;
    return conv_id;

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
    returning id into new_id;
    if new_id is null then raise exception 'Renewal request not found'; end if;
    return new_id;

  else
    raise exception 'Unknown communication action';
  end if;
end $$;

revoke all on function public.comm_command(uuid, text, jsonb) from public, anon;
grant execute on function public.comm_command(uuid, text, jsonb) to authenticated;

-- Extend /api/command action list compatibility note: comm_* routes through public.comm_command
