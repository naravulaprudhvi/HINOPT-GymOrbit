-- GYM-NOTIF-001: Explicit notification job lifecycle states, provider diagnostics,
-- Android channel support, and announcement read/pin/priority metadata.
-- Fully backward-compatible: preserves every existing row and column.

alter table public.notification_jobs
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'processing', 'provider_accepted', 'delivered', 'failed', 'cancelled', 'undeliverable')),
  add column if not exists last_error text,
  add column if not exists provider_message_id text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text,
  add column if not exists title text,
  add column if not exists priority text not null default 'normal'
    check (priority in ('normal', 'important', 'urgent')),
  add column if not exists pinned boolean not null default false;

-- Backfill existing rows honestly (never mark cancelled/unverified jobs as delivered).
update public.notification_jobs
set status = 'provider_accepted'
where completed_at is not null and status = 'pending';

update public.notification_jobs
set
  status = 'cancelled',
  cancelled_at = coalesce(cancelled_at, updated_at, now()),
  cancel_reason = coalesce(cancel_reason, 'no_login_no_push_subscription')
where completed_at is null and attempts >= 99 and status = 'pending';

update public.notification_jobs
set status = 'failed'
where completed_at is null and attempts >= 6 and attempts < 99 and status = 'pending';

create index if not exists notification_jobs_status_due_idx
  on public.notification_jobs (status, due_at)
  where completed_at is null;

-- Update claim_push_jobs() to respect explicit lifecycle states and exclude cancelled/undeliverable jobs.
create or replace function public.claim_push_jobs()
returns setof public.notification_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Recover stale processing leases older than 10 minutes.
  update public.notification_jobs
  set status = 'failed', last_error = coalesce(last_error, 'Processing lease expired')
  where status = 'processing' and completed_at is null and updated_at < now() - interval '10 minutes';

  return query
  with picked as (
    select id
    from public.notification_jobs
    where completed_at is null
      and status in ('pending', 'failed')
      and attempts < 6
      and due_at <= now()
    order by due_at asc, created_at asc
    limit 12
    for update skip locked
  )
  update public.notification_jobs j
  set
    status = 'processing',
    attempts = j.attempts + 1,
    due_at = now() + (interval '5 minutes' * least(12, j.attempts + 1)),
    updated_at = now()
  from picked
  where j.id = picked.id
  returning j.*;
end $$;

revoke all on function public.claim_push_jobs() from public, anon, authenticated;
grant execute on function public.claim_push_jobs() to service_role;

-- Per-user announcement read state for the Home Dashboard & Messages -> Announcements.
create table if not exists public.announcement_reads (
  gym_id uuid not null references public.gyms(id),
  broadcast_key text not null check (length(btrim(broadcast_key)) between 1 and 200),
  user_id uuid not null references auth.users(id),
  read_at timestamptz not null default now(),
  primary key (gym_id, broadcast_key, user_id)
);

alter table public.announcement_reads enable row level security;
revoke all on table public.announcement_reads from public, anon, authenticated;
grant select, insert on table public.announcement_reads to authenticated;

drop policy if exists announcement_reads_own on public.announcement_reads;
create policy announcement_reads_own
  on public.announcement_reads for select to authenticated
  using (user_id = auth.uid() and private.gym_role(gym_id) is not null);

drop policy if exists announcement_reads_insert_own on public.announcement_reads;
create policy announcement_reads_insert_own
  on public.announcement_reads for insert to authenticated
  with check (user_id = auth.uid() and private.gym_role(gym_id) is not null);
