-- Server-side, restart-proof rate limiting & attempt lockout for 6-digit password recovery OTPs.
-- Stores only SHA-256 hash of normalized email; never stores plaintext emails or OTP tokens.
create table if not exists public.recovery_attempts (
  email_hash text primary key,
  failed_count int not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.recovery_attempts enable row level security;
revoke all on public.recovery_attempts from public, anon, authenticated;

create or replace function public.check_recovery_attempt(p_email_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rec public.recovery_attempts%rowtype;
begin
  if p_email_hash is null or length(p_email_hash) < 32 then
    return false;
  end if;
  select * into rec from public.recovery_attempts where email_hash = p_email_hash;
  if not found then
    return true;
  end if;
  if rec.locked_until is not null and rec.locked_until > now() then
    return false;
  end if;
  if rec.window_start < now() - interval '15 minutes' then
    update public.recovery_attempts
       set failed_count = 0, window_start = now(), locked_until = null, updated_at = now()
     where email_hash = p_email_hash;
    return true;
  end if;
  return rec.failed_count < 5;
end;
$$;

create or replace function public.record_recovery_failure(p_email_hash text)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_count int;
begin
  insert into public.recovery_attempts (email_hash, failed_count, window_start, updated_at)
  values (p_email_hash, 1, now(), now())
  on conflict (email_hash) do update
    set failed_count = case
          when public.recovery_attempts.window_start < now() - interval '15 minutes' then 1
          else public.recovery_attempts.failed_count + 1
        end,
        window_start = case
          when public.recovery_attempts.window_start < now() - interval '15 minutes' then now()
          else public.recovery_attempts.window_start
        end,
        locked_until = case
          when (case when public.recovery_attempts.window_start < now() - interval '15 minutes' then 1 else public.recovery_attempts.failed_count + 1 end) >= 5
            then now() + interval '15 minutes'
          else null
        end,
        updated_at = now()
  returning failed_count into new_count;
  return new_count;
end;
$$;

create or replace function public.clear_recovery_attempts(p_email_hash text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.recovery_attempts where email_hash = p_email_hash;
$$;

revoke all on function public.check_recovery_attempt(text) from public, anon, authenticated;
revoke all on function public.record_recovery_failure(text) from public, anon, authenticated;
revoke all on function public.clear_recovery_attempts(text) from public, anon, authenticated;
grant execute on function public.check_recovery_attempt(text) to service_role;
grant execute on function public.record_recovery_failure(text) to service_role;
grant execute on function public.clear_recovery_attempts(text) to service_role;
