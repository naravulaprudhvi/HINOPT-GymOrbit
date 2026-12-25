-- Attendance Management (Members, Staff, Trainers + Corrections)
-- and Structured Workout Scheduling (Templates, Plans, Member Logs, Progress)

-- 1. Extend attendance table for Members, Staff, and Trainers
alter table public.attendance alter column member_id drop not null;
alter table public.attendance
  add column if not exists user_id uuid references auth.users,
  add column if not exists category text not null default 'member' check(category in ('member','staff','trainer')),
  add column if not exists check_out_at timestamptz,
  add column if not exists status text not null default 'checked_in' check(status in ('present','absent','checked_in','checked_out','leave','corrected')),
  add column if not exists recorded_by uuid references auth.users,
  add column if not exists correction_reason text;

alter table public.attendance drop constraint if exists attendance_category_subject;
alter table public.attendance add constraint attendance_category_subject check(
  (category = 'member' and member_id is not null) or
  (category in ('staff','trainer') and user_id is not null and member_id is null)
);

alter table public.attendance drop constraint if exists attendance_gym_user_fk;
alter table public.attendance add constraint attendance_gym_user_fk
  foreign key(gym_id, user_id) references public.gym_users(gym_id, user_id);

create unique index if not exists attendance_personnel_day
  on public.attendance(gym_id, user_id, attendance_date)
  where category in ('staff','trainer');

create index if not exists attendance_gym_date_cat
  on public.attendance(gym_id, attendance_date desc, category);

create table if not exists public.attendance_corrections(
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms,
  attendance_id uuid not null,
  actor uuid not null references auth.users,
  reason text not null check(length(trim(reason)) between 5 and 500),
  original jsonb not null,
  revised jsonb not null,
  created_at timestamptz not null default now(),
  unique(gym_id, id),
  foreign key(gym_id, attendance_id) references public.attendance(gym_id, id)
);
alter table public.attendance_corrections enable row level security;
revoke all on public.attendance_corrections from public, anon, authenticated;
grant select on public.attendance_corrections to authenticated;
grant all on public.attendance_corrections to service_role;
drop policy if exists read_attendance_corrections on public.attendance_corrections;
create policy read_attendance_corrections on public.attendance_corrections
  for select to authenticated using (private.gym_role(gym_id) = 'owner');

-- Update attendance RLS for strict category separation
drop policy if exists read_attendance on public.attendance;
create policy read_attendance on public.attendance
  for select to authenticated using (
    case private.gym_role(gym_id)
      when 'owner' then true
      when 'staff' then category = 'member' or (category = 'staff' and user_id = auth.uid())
      when 'trainer' then category = 'member' or (category = 'trainer' and user_id = auth.uid())
      when 'member' then category = 'member' and private.sees_member(gym_id, member_id, false)
      else false
    end
  );

-- Keep gym_summary member-focused for dashboard counts
create or replace function public.gym_summary(g uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with local_day as(select (now() at time zone coalesce(nullif(timezone,''),'Asia/Kolkata'))::date d, coalesce(nullif(timezone,''),'Asia/Kolkata') tz from gyms where id=g),
directory as(select * from member_directory where gym_id=g),
metrics as(select count(*) total,count(*) filter(where membership_status in ('active','expiring')) active,count(*) filter(where membership_status='expiring') expiring,count(*) filter(where membership_status='expired') expired,count(*) filter(where membership_status='frozen') frozen from directory)
select to_jsonb(metrics)||jsonb_build_object(
  'pending',(select count(*) from payments where gym_id=g and status='pending'),
  'today',(select count(*) from attendance,local_day where gym_id=g and category='member' and attendance_date=d and status in ('present','checked_in','checked_out','corrected')),
  'revenue',(select coalesce(sum(amount),0) from payments,local_day where gym_id=g and status='confirmed' and date_trunc('month',paid_at at time zone tz)=date_trunc('month',d::timestamp)),
  'forecast',(select coalesce(sum(p.price),0) from directory m join plans p on p.id=m.plan_id where m.membership_status='expiring'),
  'week',(select jsonb_agg(jsonb_build_object('day',d-i,'count',(select count(*) from attendance where gym_id=g and category='member' and attendance_date=d-i and status in ('present','checked_in','checked_out','corrected'))) order by i desc) from local_day,generate_series(0,6)i)
) from metrics where private.gym_role(g) in ('owner','staff') $$;

-- Authorized attendance command RPC
create or replace function public.attendance_action(g uuid, action text, p jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
#variable_conflict use_variable
declare
  actor uuid := auth.uid();
  r text := private.gym_role(g);
  gym_row public.gyms;
  tz text;
  today date;
  cat text := coalesce(nullif(p->>'category',''), 'member');
  target_member uuid := nullif(p->>'member','')::uuid;
  target_user uuid := nullif(p->>'user','')::uuid;
  item uuid := nullif(p->>'id','')::uuid;
  rec public.attendance;
  person public.members;
  new_status text;
  reason_txt text := trim(coalesce(p->>'reason',''));
  result uuid;
begin
  if actor is null or r is null then raise exception 'Unauthorized'; end if;
  if (select count(*) from public.audit_logs al where al.actor=actor and al.created_at>now()-interval '1 minute')>=120 then
    raise exception 'Please wait a minute';
  end if;
  select * into strict gym_row from public.gyms where id=g;
  tz := coalesce(nullif(gym_row.timezone,''), 'Asia/Kolkata');
  today := (now() at time zone tz)::date;

  if action = 'checkin' then
    if cat = 'member' then
      if r = 'member' then
        if gym_row.staff_checkin_only or p->>'entrance' is distinct from g::text then raise exception 'Unauthorized'; end if;
        select * into strict person from public.members where gym_id=g and id=target_member and user_id=actor for update;
      elsif r in ('owner','staff') then
        select * into strict person from public.members where gym_id=g and id=target_member for update;
      else
        raise exception 'Unauthorized';
      end if;
      if not person.active or person.frozen_at is not null or not exists(select from memberships where gym_id=g and member_id=person.id and today between start_date and end_date) then
        raise exception 'Active membership required';
      end if;
      insert into public.attendance(gym_id,member_id,user_id,category,attendance_date,check_in_method,status,recorded_by)
      values(g,person.id,person.user_id,'member',today,case when r='member' then 'entrance' else 'staff' end,'checked_in',actor)
      on conflict(gym_id,member_id,attendance_date) do nothing
      returning id into result;
      if result is null then
        select id into result from public.attendance where gym_id=g and member_id=person.id and attendance_date=today;
      end if;
    elsif cat in ('staff','trainer') then
      if not (r = cat or r = 'owner') then raise exception 'Unauthorized'; end if;
      target_user := case when r = 'owner' and target_user is not null then target_user else actor end;
      if not exists(select from public.gym_users where gym_id=g and user_id=target_user and role=cat and active) then
        raise exception 'Invalid personnel account';
      end if;
      insert into public.attendance(gym_id,member_id,user_id,category,attendance_date,check_in_method,status,recorded_by)
      values(g,null,target_user,cat,today,case when r='owner' and target_user<>actor then 'owner' else 'self' end,'checked_in',actor)
      on conflict(gym_id,user_id,attendance_date) where category in ('staff','trainer') do nothing
      returning id into result;
      if result is null then
        select id into result from public.attendance where gym_id=g and user_id=target_user and attendance_date=today and category=cat;
      end if;
    else
      raise exception 'Invalid category';
    end if;

  elsif action = 'checkout' then
    if item is not null then
      select * into strict rec from public.attendance where gym_id=g and id=item for update;
    elsif cat = 'member' and target_member is not null then
      select * into strict rec from public.attendance where gym_id=g and member_id=target_member and attendance_date=today and category='member' for update;
    else
      select * into strict rec from public.attendance where gym_id=g and user_id=actor and attendance_date=today and category in ('staff','trainer') for update;
    end if;
    if not (
      r = 'owner'
      or (r = 'staff' and (rec.category = 'member' or rec.user_id is not distinct from actor))
      or (r = 'trainer' and rec.category = 'trainer' and rec.user_id is not distinct from actor)
      or (r = 'member' and rec.category = 'member' and exists(select from public.members m where m.gym_id=g and m.id=rec.member_id and m.user_id is not distinct from actor))
    ) then raise exception 'Unauthorized'; end if;
    if rec.check_out_at is not null then return rec.id; end if;
    update public.attendance set check_out_at=now(), status='checked_out' where id=rec.id;
    result := rec.id;

  elsif action = 'record' then
    if r <> 'owner' then raise exception 'Owner required'; end if;
    new_status := p->>'status';
    if new_status not in ('present','absent','leave','checked_in','checked_out') then raise exception 'Invalid status'; end if;
    if length(reason_txt) not between 5 and 500 then raise exception 'Reason required (5-500 chars)'; end if;
    if cat = 'member' then
      select * into strict person from public.members where gym_id=g and id=target_member;
      insert into public.attendance(gym_id,member_id,user_id,category,attendance_date,check_in_method,status,recorded_by,correction_reason,check_out_at)
      values(g,person.id,person.user_id,'member',coalesce(nullif(p->>'date','')::date,today),'owner',new_status,actor,reason_txt,case when new_status='checked_out' then now() end)
      on conflict(gym_id,member_id,attendance_date) do update set status=excluded.status,correction_reason=excluded.correction_reason,recorded_by=actor,check_out_at=coalesce(excluded.check_out_at,attendance.check_out_at)
      returning id into result;
    elsif cat in ('staff','trainer') then
      if not exists(select from public.gym_users where gym_id=g and user_id=target_user and role=cat and active) then
        raise exception 'Invalid personnel account';
      end if;
      insert into public.attendance(gym_id,member_id,user_id,category,attendance_date,check_in_method,status,recorded_by,correction_reason,check_out_at)
      values(g,null,target_user,cat,coalesce(nullif(p->>'date','')::date,today),'owner',new_status,actor,reason_txt,case when new_status='checked_out' then now() end)
      on conflict(gym_id,user_id,attendance_date) where category in ('staff','trainer') do update set status=excluded.status,correction_reason=excluded.correction_reason,recorded_by=actor,check_out_at=coalesce(excluded.check_out_at,attendance.check_out_at)
      returning id into result;
    else
      raise exception 'Invalid category';
    end if;

  elsif action = 'correct' then
    if r <> 'owner' then raise exception 'Owner required'; end if;
    if length(reason_txt) not between 5 and 500 then raise exception 'Correction reason required (5-500 chars)'; end if;
    select * into strict rec from public.attendance where gym_id=g and id=item for update;
    new_status := coalesce(nullif(p->>'status',''), 'corrected');
    if new_status not in ('present','absent','checked_in','checked_out','leave','corrected') then raise exception 'Invalid status'; end if;
    insert into public.attendance_corrections(gym_id,attendance_id,actor,reason,original,revised)
    values(
      g, rec.id, actor, reason_txt,
      jsonb_build_object('status',rec.status,'check_in_at',rec.check_in_at,'check_out_at',rec.check_out_at),
      jsonb_build_object('status',new_status,'check_in_at',coalesce(nullif(p->>'check_in_at','')::timestamptz,rec.check_in_at),'check_out_at',coalesce(nullif(p->>'check_out_at','')::timestamptz,rec.check_out_at))
    );
    update public.attendance set
      status = new_status,
      check_in_at = coalesce(nullif(p->>'check_in_at','')::timestamptz, check_in_at),
      check_out_at = coalesce(nullif(p->>'check_out_at','')::timestamptz, check_out_at),
      correction_reason = reason_txt,
      recorded_by = actor
    where id = rec.id;
    result := rec.id;
  else
    raise exception 'Unsupported attendance action';
  end if;

  insert into public.audit_logs(gym_id,actor,action,subject,detail) values(g,actor,'attendance:'||action,result,nullif(reason_txt,''));
  return result;
end $$;
revoke all on function public.attendance_action(uuid,text,jsonb) from public, anon;
grant execute on function public.attendance_action(uuid,text,jsonb) to authenticated;

-- 2. Structured Workout Scheduling System
alter table public.workout_plans
  add column if not exists goal text not null default 'general_fitness',
  add column if not exists experience_level text not null default 'beginner' check(experience_level in ('beginner','intermediate','advanced')),
  add column if not exists start_date date not null default current_date,
  add column if not exists end_date date,
  add column if not exists weekly_days int not null default 3 check(weekly_days between 1 and 7),
  add column if not exists status text not null default 'active' check(status in ('draft','active','completed','archived')),
  add column if not exists feedback text not null default '';

alter table public.workout_plans drop constraint if exists workout_plans_gym_id_member_id_key;
create unique index if not exists workout_plans_one_active
  on public.workout_plans(gym_id, member_id) where status = 'active';

create table if not exists public.workout_templates(
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms,
  created_by uuid not null,
  name text not null check(length(trim(name)) between 1 and 120),
  goal text not null default 'general_fitness',
  experience_level text not null default 'beginner' check(experience_level in ('beginner','intermediate','advanced')),
  weekly_days int not null default 3 check(weekly_days between 1 and 7),
  schedule jsonb not null default '[]'::jsonb,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(gym_id, id),
  foreign key(gym_id, created_by) references public.gym_users(gym_id, user_id)
);
alter table public.workout_templates enable row level security;
revoke all on public.workout_templates from public, anon, authenticated;
grant select on public.workout_templates to authenticated;
grant all on public.workout_templates to service_role;
drop policy if exists read_workout_templates on public.workout_templates;
create policy read_workout_templates on public.workout_templates
  for select to authenticated using (private.gym_role(gym_id) in ('owner','trainer'));
drop trigger if exists touch on public.workout_templates;
create trigger touch before update on public.workout_templates for each row execute function private.touch();

create table if not exists public.workout_logs(
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms,
  plan_id uuid not null,
  member_id uuid not null,
  session_date date not null default current_date,
  day_of_week text not null,
  status text not null default 'in_progress' check(status in ('in_progress','completed')),
  completed_exercises jsonb not null default '[]'::jsonb,
  notes text not null default '',
  trainer_feedback text not null default '',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(gym_id, plan_id, member_id, session_date),
  foreign key(gym_id, plan_id) references public.workout_plans(gym_id, id),
  foreign key(gym_id, member_id) references public.members(gym_id, id)
);
create index if not exists workout_logs_member_date on public.workout_logs(gym_id, member_id, session_date desc);
alter table public.workout_logs enable row level security;
revoke all on public.workout_logs from public, anon, authenticated;
grant select on public.workout_logs to authenticated;
grant all on public.workout_logs to service_role;
drop policy if exists read_workout_logs on public.workout_logs;
create policy read_workout_logs on public.workout_logs
  for select to authenticated using (private.sees_member(gym_id, member_id, true));
drop trigger if exists touch on public.workout_logs;
create trigger touch before update on public.workout_logs for each row execute function private.touch();

-- Keep legacy gym_command('workout', ...) compatible with partial active index
create or replace function private.gym_command(g uuid, action text, p jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 actor uuid:=auth.uid(); r text:=private.gym_role(g); target uuid:=nullif(p->>'member','')::uuid;
 item uuid:=nullif(p->>'id','')::uuid; result uuid; today date; start_on date; ends date; old_end date;
 person members; product plans; pay payments; gym gyms; ledger uuid; num text;
begin
 if actor is null or length(p::text)>40000 then raise exception 'Unauthorized'; end if;
 if action='onboard' and private.is_admin() then
   insert into gyms(name) values(p->>'name') returning id into g;
   insert into gym_users(gym_id,user_id,role) values(g,(p->>'owner')::uuid,'owner');
 elsif action='tenant' and private.is_admin() then
   update gyms set active=(p->>'active')::boolean where id=g;
 elsif action='subscription' and private.is_admin() then
   insert into gym_subscriptions(gym_id,valid_until,note) values(g,(p->>'until')::date,coalesce(p->>'note',''));
 else
 if r is null then raise exception 'Unauthorized'; end if;
 select * into strict gym from gyms where id=g;
 today:=(now() at time zone coalesce(nullif(gym.timezone,''),'Asia/Kolkata'))::date;
 if target is not null then select * into strict person from members where gym_id=g and id=target for update; end if;
 case
 when action='settings' and r='owner' then
   if not exists(select from pg_timezone_names where name=p->>'timezone') then raise exception 'Unknown timezone'; end if;
   update gyms set name=p->>'name', phone=coalesce(p->>'phone',''),address=coalesce(p->>'address',''),upi_id=p->>'upi',timezone=p->>'timezone',brand_color=coalesce(p->>'color',brand_color),staff_checkin_only=coalesce((p->>'staff_only')::boolean,false) where id=g;
 when action='role' and r='owner' then
   if p->>'role' not in ('trainer','staff','member') then raise exception 'Invalid role'; end if;
   insert into gym_users(gym_id,user_id,role,active) values(g,(p->>'user')::uuid,p->>'role',coalesce((p->>'active')::boolean,true))
   on conflict(gym_id,user_id) do update set active=excluded.active where gym_users.role=excluded.role and gym_users.role<>'owner';
   if not found then raise exception 'Role conflict'; end if;
   if p->>'role'='member' then
     if person.id is null or (person.user_id is not null and person.user_id<>(p->>'user')::uuid) then raise exception 'Member link required'; end if;
     update members set user_id=(p->>'user')::uuid where gym_id=g and id=target;
   end if;
 when action='plan' and r='owner' then
   if item is null then
    insert into plans(gym_id,name,duration_days,price,description) values(g,p->>'name',(p->>'days')::int,(p->>'price')::numeric,coalesce(p->>'description','')) returning id into result;
   else
    update plans set name=p->>'name',duration_days=(p->>'days')::int,price=(p->>'price')::numeric,description=coalesce(p->>'description',''),active=coalesce((p->>'active')::boolean,true) where gym_id=g and id=item;
   end if;
 when action='member' and r in ('owner','staff') then
   if nullif(p->>'trainer','') is not null and not exists(select from gym_users where gym_id=g and user_id=(p->>'trainer')::uuid and active and role='trainer') then raise exception 'Invalid trainer'; end if;
   if target is null then
    insert into members(gym_id,full_name,phone,emergency_contact,join_date,trainer_id) values(g,p->>'name',p->>'phone',p->>'emergency',coalesce(nullif(p->>'joined','')::date,today),nullif(p->>'trainer','')::uuid) returning id into result;
   else
    update members set full_name=p->>'name',phone=p->>'phone',emergency_contact=p->>'emergency',trainer_id=nullif(p->>'trainer','')::uuid,join_date=coalesce(nullif(p->>'joined','')::date,join_date) where id=target and gym_id=g;
   end if;
 when action='active' and r in ('owner','staff') then
   update members set active=(p->>'active')::boolean where gym_id=g and id=target;
 when action in ('freeze','resume') and r in ('owner','staff') then
   if action='freeze' and person.frozen_at is null and exists(select from memberships where gym_id=g and member_id=target and today between start_date and end_date) then
    update members set frozen_at=today where gym_id=g and id=target;
    insert into membership_freezes(gym_id,member_id,start_date) values(g,target,today);
   elsif action='resume' and person.frozen_at is not null then
    update memberships set end_date=end_date+(today-person.frozen_at),start_date=case when start_date>person.frozen_at then start_date+(today-person.frozen_at) else start_date end where gym_id=g and member_id=target and end_date>=person.frozen_at;
    update members set frozen_at=null where gym_id=g and id=target;
    update membership_freezes set resumed_on=today where gym_id=g and member_id=target and resumed_on is null;
   else raise exception 'Invalid membership state'; end if;
 when action='request' and (r in ('owner','staff') or (r='member' and person.user_id=actor)) then
   if not person.active or person.frozen_at is not null then raise exception 'Member unavailable'; end if;
   select * into strict product from plans where gym_id=g and id=(p->>'plan')::uuid and active for share;
   if p->>'mode'='upi' and nullif(trim(p->>'reference'),'') is null then raise exception 'UPI reference required'; end if;
   insert into payments(gym_id,member_id,plan_id,amount,duration_days,plan_name,payment_mode,transaction_reference,request_key,approved_start)
   values(g,target,product.id,product.price,product.duration_days,product.name,p->>'mode',case when p->>'mode'='upi' then upper(trim(p->>'reference')) end,(p->>'key')::uuid,today)
   on conflict(gym_id,request_key) do nothing returning id into result;
   if result is null then select id into strict result from payments where gym_id=g and member_id=target and request_key=(p->>'key')::uuid and plan_id=product.id and payment_mode=p->>'mode'; end if;
 when action in ('confirm','reject') and r in ('owner','staff') then
   select * into strict pay from payments where gym_id=g and id=item for update;
   if pay.status='confirmed' and action='confirm' then return item; end if;
   if pay.status<>'pending' then raise exception 'Already processed'; end if;
   if action='reject' then update payments set status='rejected',verified_by=actor where id=item;
   else
    if p->>'verified' is distinct from 'true' then raise exception 'Independent verification required'; end if;
    select * into strict person from members where gym_id=g and id=pay.member_id and active and frozen_at is null for update;
    select max(end_date) into old_end from memberships where gym_id=g and member_id=person.id;
    start_on:=coalesce(nullif(p->>'start','')::date,today);
    if start_on<today then raise exception 'Invalid start'; end if;
    start_on:=greatest(start_on,old_end+1);
    ends:=start_on+pay.duration_days-1;
    insert into memberships(gym_id,member_id,plan_id,start_date,end_date,plan_price_snapshot,plan_name) values(g,person.id,pay.plan_id,start_on,ends,pay.amount,pay.plan_name) returning id into ledger;
    update payments set status='confirmed',verified_by=actor,paid_at=now(),membership_id=ledger,approved_start=start_on where id=item;
    num:='GO-'||upper(replace(item::text,'-',''));
    insert into receipts(gym_id,member_id,payment_id,receipt_no,snapshot) values(g,person.id,item,num,jsonb_build_object('gym',gym.name,'contact',gym.phone,'address',gym.address,'name',person.full_name,'code',person.member_code,'plan',pay.plan_name,'amount',pay.amount,'mode',pay.payment_mode,'date',today,'start',start_on,'end',ends,'issuer',actor,'logo',gym.logo_url));
    insert into notification_jobs(gym_id,member_id,kind,dedupe) values(g,person.id,'payment','payment/'||item);
   end if;
 when action='checkin' and (r in ('owner','staff') or (r='member' and person.user_id=actor and not gym.staff_checkin_only and p->>'entrance'=g::text)) then
   if not person.active or person.frozen_at is not null or not exists(select from memberships where gym_id=g and member_id=target and today between start_date and end_date) then raise exception 'Active membership required'; end if;
   insert into attendance(gym_id,member_id,user_id,category,attendance_date,check_in_method,status,recorded_by)
   values(g,target,person.user_id,'member',today,case when r='member' then 'entrance' else 'staff' end,'checked_in',actor)
   on conflict(gym_id,member_id,attendance_date) do nothing;
 when action='reminder' and r in ('owner','staff') then
   insert into whatsapp_reminder_logs(gym_id,member_id,action,actor) values(g,target,p->>'event',actor);
 when action='workout' and (r='owner' or (r='trainer' and person.trainer_id is not distinct from actor)) then
   if jsonb_typeof(p->'content') is distinct from 'array' then raise exception 'Weekly schedule required'; end if;
   insert into workout_plans(gym_id,member_id,trainer_id,title,content,status)
   values(g,target,actor,p->>'title',p->'content','active')
   on conflict(gym_id,member_id) where status='active'
   do update set title=excluded.title,content=excluded.content,trainer_id=excluded.trainer_id,updated_at=now();
   insert into notification_jobs(gym_id,member_id,kind,dedupe) values(g,target,'workout',gen_random_uuid()::text);
 when action='diet' and (r='owner' or (r='trainer' and person.trainer_id is not distinct from actor)) then
   if jsonb_typeof(p->'content') is distinct from 'array' then raise exception 'Weekly schedule required'; end if;
   insert into diet_plans(gym_id,member_id,trainer_id,title,content) values(g,target,actor,p->>'title',p->'content')
   on conflict(gym_id,member_id) do update set title=excluded.title,content=excluded.content,trainer_id=excluded.trainer_id,updated_at=now();
   insert into notification_jobs(gym_id,member_id,kind,dedupe) values(g,target,'diet',gen_random_uuid()::text);
 when action='preferences' and r='member' and person.user_id=actor then
   insert into notification_preferences(gym_id,member_id,enabled,reminder_time) values(g,target,(p->>'enabled')::boolean,nullif(p->>'time','')::time) on conflict(gym_id,member_id) do update set enabled=excluded.enabled,reminder_time=excluded.reminder_time;
 when action='push' and r='member' and person.user_id=actor then
   if p->'subscription'->>'endpoint' !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then raise exception 'Unsupported push service'; end if;
   insert into push_subscriptions(gym_id,member_id,endpoint,subscription) values(g,target,p->'subscription'->>'endpoint',p->'subscription') on conflict(endpoint) do update set subscription=excluded.subscription where push_subscriptions.gym_id=g and push_subscriptions.member_id=target;
 when action='wa_link' and r='member' and person.user_id=actor then
   result:=gen_random_uuid();
   insert into whatsapp_account_links(gym_id,member_id,code,expires_at) values(g,target,result,now()+interval '5 minutes') on conflict(gym_id,member_id) do update set code=excluded.code,phone=null,expires_at=excluded.expires_at;
 when action in ('announcement','closure') and r='owner' then
   insert into notification_jobs(gym_id,member_id,kind,dedupe) select g,id,action,(p->>'key')::uuid::text from members where gym_id=g and active on conflict do nothing;
 else raise exception 'Unauthorized operation'; end case;
 end if;
 insert into audit_logs(gym_id,actor,action,subject) values(g,actor,action,coalesce(result,item,target));
 return coalesce(result,item,target,g);
end $$;
revoke all on function private.gym_command(uuid,text,jsonb) from public, anon, authenticated;

-- Authorized structured workout RPC
create or replace function public.workout_command(g uuid, action text, p jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
#variable_conflict use_variable
declare
  actor uuid := auth.uid();
  r text := private.gym_role(g);
  target uuid := nullif(p->>'member','')::uuid;
  item uuid := nullif(p->>'id','')::uuid;
  person public.members;
  plan_row public.workout_plans;
  gym_row public.gyms;
  today date;
  status_val text := coalesce(nullif(p->>'status',''), 'active');
  new_trainer uuid := nullif(p->>'trainer','')::uuid;
  result uuid;
begin
  if actor is null or r is null or length(p::text) > 40000 then raise exception 'Unauthorized'; end if;
  if (select count(*) from public.audit_logs al where al.actor=actor and al.created_at>now()-interval '1 minute')>=120 then
    raise exception 'Please wait a minute';
  end if;
  select * into strict gym_row from public.gyms where id=g;
  today := (now() at time zone coalesce(nullif(gym_row.timezone,''),'Asia/Kolkata'))::date;

  if action = 'template_save' then
    if r not in ('owner','trainer') then raise exception 'Unauthorized'; end if;
    if jsonb_typeof(p->'schedule') is distinct from 'array' then raise exception 'Schedule array required'; end if;
    if item is null then
      insert into public.workout_templates(gym_id,created_by,name,goal,experience_level,weekly_days,schedule,is_sample)
      values(g,actor,trim(p->>'name'),coalesce(nullif(p->>'goal',''),'general_fitness'),coalesce(nullif(p->>'experience_level',''),'beginner'),coalesce((p->>'weekly_days')::int,3),p->'schedule',coalesce((p->>'is_sample')::boolean,false))
      returning id into result;
    else
      update public.workout_templates set
        name = trim(p->>'name'),
        goal = coalesce(nullif(p->>'goal',''), goal),
        experience_level = coalesce(nullif(p->>'experience_level',''), experience_level),
        weekly_days = coalesce((p->>'weekly_days')::int, weekly_days),
        schedule = p->'schedule'
      where gym_id=g and id=item and (r='owner' or created_by=actor)
      returning id into result;
      if result is null then raise exception 'Template unavailable'; end if;
    end if;

  elsif action = 'template_delete' then
    if r not in ('owner','trainer') then raise exception 'Unauthorized'; end if;
    delete from public.workout_templates where gym_id=g and id=item and (r='owner' or created_by=actor);
    if not found then raise exception 'Template unavailable'; end if;
    result := item;

  elsif action = 'plan_save' then
    select * into strict person from public.members where gym_id=g and id=target for update;
    if not (r = 'owner' or (r = 'trainer' and person.trainer_id is not distinct from actor)) then raise exception 'Unauthorized'; end if;
    if jsonb_typeof(p->'content') is distinct from 'array' then raise exception 'Weekly schedule required'; end if;
    if status_val not in ('draft','active','completed','archived') then raise exception 'Invalid plan status'; end if;
    if item is null then
      if status_val = 'active' then
        update public.workout_plans set status='archived' where gym_id=g and member_id=target and status='active';
      end if;
      insert into public.workout_plans(gym_id,member_id,trainer_id,title,goal,experience_level,start_date,end_date,weekly_days,status,content,feedback)
      values(
        g,target,coalesce(case when r='owner' then new_trainer end, person.trainer_id, actor),
        trim(p->>'title'),coalesce(nullif(p->>'goal',''),'general_fitness'),
        coalesce(nullif(p->>'experience_level',''),'beginner'),
        coalesce(nullif(p->>'start_date','')::date, today),
        nullif(p->>'end_date','')::date,
        coalesce((p->>'weekly_days')::int, 3),
        status_val, p->'content', coalesce(p->>'feedback','')
      ) returning id into result;
    else
      if status_val = 'active' then
        update public.workout_plans set status='archived' where gym_id=g and member_id=target and status='active' and id<>item;
      end if;
      update public.workout_plans set
        title = trim(p->>'title'),
        goal = coalesce(nullif(p->>'goal',''), goal),
        experience_level = coalesce(nullif(p->>'experience_level',''), experience_level),
        start_date = coalesce(nullif(p->>'start_date','')::date, start_date),
        end_date = nullif(p->>'end_date','')::date,
        weekly_days = coalesce((p->>'weekly_days')::int, weekly_days),
        status = status_val,
        content = p->'content',
        feedback = coalesce(p->>'feedback', feedback),
        trainer_id = case when r='owner' and new_trainer is not null then new_trainer else trainer_id end
      where gym_id=g and id=item and member_id=target
      returning id into result;
      if result is null then raise exception 'Workout plan unavailable'; end if;
    end if;
    insert into public.notification_jobs(gym_id,member_id,kind,dedupe,message)
    values(g,target,'workout',gen_random_uuid()::text,'Your trainer updated your workout plan: '||left(trim(p->>'title'),120));

  elsif action = 'plan_archive' then
    select * into strict plan_row from public.workout_plans where gym_id=g and id=item for update;
    select * into strict person from public.members where gym_id=g and id=plan_row.member_id;
    if not (r = 'owner' or (r = 'trainer' and person.trainer_id is not distinct from actor)) then raise exception 'Unauthorized'; end if;
    update public.workout_plans set status='archived' where id=plan_row.id;
    result := plan_row.id;

  elsif action = 'plan_reassign' then
    if r <> 'owner' then raise exception 'Owner required'; end if;
    if new_trainer is not null and not exists(select from public.gym_users where gym_id=g and user_id=new_trainer and role='trainer' and active) then
      raise exception 'Invalid trainer';
    end if;
    select * into strict person from public.members where gym_id=g and id=target for update;
    update public.members set trainer_id=new_trainer where id=person.id;
    if new_trainer is not null then
      update public.workout_plans set trainer_id=new_trainer where gym_id=g and member_id=person.id and status='active';
    end if;
    result := person.id;

  elsif action = 'log_save' then
    if r <> 'member' then raise exception 'Member required'; end if;
    select * into strict plan_row from public.workout_plans where gym_id=g and id=item and status='active';
    select * into strict person from public.members where gym_id=g and id=plan_row.member_id and user_id=actor and active;
    if jsonb_typeof(p->'completed_exercises') is distinct from 'array' then raise exception 'Exercises required'; end if;
    status_val := coalesce(nullif(p->>'status',''), 'in_progress');
    if status_val not in ('in_progress','completed') then raise exception 'Invalid log status'; end if;
    insert into public.workout_logs(gym_id,plan_id,member_id,session_date,day_of_week,status,completed_exercises,notes,completed_at)
    values(
      g, plan_row.id, person.id,
      coalesce(nullif(p->>'session_date','')::date, today),
      coalesce(nullif(p->>'day_of_week',''), to_char(today,'FMDay')),
      status_val, p->'completed_exercises', coalesce(p->>'notes',''),
      case when status_val='completed' then now() end
    )
    on conflict(gym_id,plan_id,member_id,session_date) do update set
      day_of_week = excluded.day_of_week,
      status = excluded.status,
      completed_exercises = excluded.completed_exercises,
      notes = excluded.notes,
      completed_at = case when excluded.status='completed' then coalesce(workout_logs.completed_at, now()) else null end
    returning id into result;

  elsif action = 'log_feedback' then
    select * into strict person from public.members where gym_id=g and id=target;
    if not (r = 'owner' or (r = 'trainer' and person.trainer_id is not distinct from actor)) then raise exception 'Unauthorized'; end if;
    if item is not null then
      update public.workout_logs set trainer_feedback = trim(coalesce(p->>'feedback','')) where gym_id=g and id=item and member_id=target returning id into result;
    else
      update public.workout_plans set feedback = trim(coalesce(p->>'feedback','')) where gym_id=g and member_id=target and status='active' returning id into result;
    end if;
    if result is null then raise exception 'Record unavailable'; end if;
    insert into public.notification_jobs(gym_id,member_id,kind,dedupe,message)
    values(g,target,'workout',gen_random_uuid()::text,'New trainer feedback on your workout progress.');
  else
    raise exception 'Unsupported workout action';
  end if;

  insert into public.audit_logs(gym_id,actor,action,subject) values(g,actor,'workout:'||action,result);
  return result;
end $$;
revoke all on function public.workout_command(uuid,text,jsonb) from public, anon;
grant execute on function public.workout_command(uuid,text,jsonb) to authenticated;
