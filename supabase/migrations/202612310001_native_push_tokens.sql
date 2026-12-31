-- Native mobile push token storage for future FCM (Android) and APNs (iOS) delivery.
create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id),
  user_id uuid not null references auth.users(id),
  member_id uuid,
  platform text not null check (platform in ('android', 'ios')),
  token text not null check (length(btrim(token)) between 16 and 4096),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, token),
  foreign key (gym_id, member_id) references public.members(gym_id, id)
);

create index if not exists native_push_tokens_gym_member_idx
  on public.native_push_tokens (gym_id, member_id)
  where active = true;

alter table public.native_push_tokens enable row level security;

revoke all on public.native_push_tokens from public, anon;
grant select, insert, update, delete on public.native_push_tokens to authenticated;

drop policy if exists native_push_tokens_own on public.native_push_tokens;
create policy native_push_tokens_own
  on public.native_push_tokens
  for all
  to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.gym_users gu
    where gu.gym_id = native_push_tokens.gym_id
      and gu.user_id = auth.uid()
      and gu.active = true
  ))
  with check (user_id = auth.uid() and exists (
    select 1 from public.gym_users gu
    where gu.gym_id = native_push_tokens.gym_id
      and gu.user_id = auth.uid()
      and gu.active = true
  ));
