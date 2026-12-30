-- Efficient, tenant-safe server-side payment search without client-side member ID caps.
create or replace function public.search_payments(
  p_gym uuid,
  p_query text default '',
  p_status text default 'all',
  p_limit int default 25,
  p_offset int default 0
)
returns table (
  id uuid,
  gym_id uuid,
  member_id uuid,
  plan_id uuid,
  membership_id uuid,
  amount numeric(12,2),
  duration_days int,
  plan_name text,
  payment_mode text,
  transaction_reference text,
  status text,
  request_key uuid,
  approved_start date,
  verified_by uuid,
  paid_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  member_name text,
  member_code text,
  total_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with params as (
    select
      nullif(btrim(coalesce(p_query, '')), '') as q,
      case when p_status in ('pending', 'confirmed', 'rejected') then p_status else null end as st,
      least(greatest(coalesce(p_limit, 25), 1), 100) as lim,
      greatest(coalesce(p_offset, 0), 0) as off
  ),
  escaped as (
    select
      case
        when params.q is null then null
        else '%' || replace(replace(replace(params.q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      end as pattern,
      params.st,
      params.lim,
      params.off
    from params
  )
  select
    p.id,
    p.gym_id,
    p.member_id,
    p.plan_id,
    p.membership_id,
    p.amount,
    p.duration_days,
    p.plan_name,
    p.payment_mode,
    p.transaction_reference,
    p.status,
    p.request_key,
    p.approved_start,
    p.verified_by,
    p.paid_at,
    p.created_at,
    p.updated_at,
    m.full_name as member_name,
    m.member_code as member_code,
    count(*) over() as total_count
  from public.payments p
  inner join public.members m
    on m.gym_id = p.gym_id
   and m.id = p.member_id
  cross join escaped e
  where p.gym_id = p_gym
    and (e.st is null or p.status = e.st)
    and (
      e.pattern is null
      or p.plan_name ilike e.pattern escape '\'
      or coalesce(p.transaction_reference, '') ilike e.pattern escape '\'
      or p.payment_mode ilike e.pattern escape '\'
      or m.full_name ilike e.pattern escape '\'
      or m.member_code ilike e.pattern escape '\'
    )
  order by p.created_at desc, p.id desc
  limit (select lim from escaped)
  offset (select off from escaped);
$$;

revoke all on function public.search_payments(uuid, text, text, int, int) from public;
grant execute on function public.search_payments(uuid, text, text, int, int) to authenticated;
