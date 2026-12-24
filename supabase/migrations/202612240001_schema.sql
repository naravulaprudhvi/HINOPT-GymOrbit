create table gyms(id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 100), phone text not null default '', address text not null default '', logo_url text, upi_id text, brand_color text not null default '#225e4d', timezone text not null default 'Asia/Kolkata', active boolean not null default true, staff_checkin_only boolean not null default false);
create table profiles(id uuid primary key references auth.users, full_name text, email text, phone text);
create table platform_admins(user_id uuid primary key references auth.users);
create table webhook_events(id text primary key, created_at timestamptz default now(), completed boolean not null default false);
create table gym_users(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 user_id uuid not null references auth.users, role text not null check(role in ('owner','staff','trainer','member')), active boolean not null default true, unique(gym_id,user_id)
);
create table plans(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 name text not null check(length(trim(name)) between 1 and 100), duration_days int not null check(duration_days between 1 and 3650), price numeric(12,2) not null check(price>=0), description text not null default '', active boolean not null default true, unique(gym_id,name)
);
create table members(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 user_id uuid, member_code text not null default ('GO-'||upper(substr(gen_random_uuid()::text,1,8))), full_name text not null check(length(trim(full_name)) between 1 and 120), phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'), photo_url text, emergency_contact text, join_date date not null default current_date, trainer_id uuid, active boolean not null default true, frozen_at date, unique(gym_id,user_id), unique(gym_id,phone), unique(gym_id,member_code), foreign key(gym_id,user_id) references gym_users(gym_id,user_id), foreign key(gym_id,trainer_id) references gym_users(gym_id,user_id)
);
create table memberships(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, plan_id uuid not null, start_date date not null, end_date date not null check(end_date>=start_date), plan_price_snapshot numeric(12,2) not null, plan_name text not null, foreign key(gym_id,member_id) references members(gym_id,id), foreign key(gym_id,plan_id) references plans(gym_id,id)
);
create table payments(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, plan_id uuid not null, membership_id uuid, amount numeric(12,2) not null check(amount>=0), duration_days int not null, plan_name text not null, payment_mode text not null check(payment_mode in ('cash','upi')), transaction_reference text, status text not null default 'pending' check(status in ('pending','confirmed','rejected')), request_key uuid not null, approved_start date not null, verified_by uuid references auth.users, paid_at timestamptz, unique(gym_id,request_key), unique(gym_id,transaction_reference), foreign key(gym_id,member_id) references members(gym_id,id), foreign key(gym_id,plan_id) references plans(gym_id,id), foreign key(gym_id,membership_id) references memberships(gym_id,id)
);
create table receipts(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, payment_id uuid not null, receipt_no text not null, snapshot jsonb not null, unique(gym_id,payment_id), unique(gym_id,receipt_no), foreign key(gym_id,payment_id) references payments(gym_id,id), foreign key(gym_id,member_id) references members(gym_id,id)
);
create table attendance(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, check_in_at timestamptz not null default now(), attendance_date date not null, check_in_method text not null, unique(gym_id,member_id,attendance_date), foreign key(gym_id,member_id) references members(gym_id,id)
);
create table membership_freezes(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, start_date date not null, resumed_on date, foreign key(gym_id,member_id) references members(gym_id,id)
);
create table whatsapp_reminder_logs(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, action text not null check(action in ('opened','manually_sent')), actor uuid not null references auth.users, foreign key(gym_id,member_id) references members(gym_id,id)
);
create table notification_jobs(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, kind text not null, dedupe text not null, unique(gym_id,member_id,dedupe), attempts int not null default 0, due_at timestamptz not null default now(), completed_at timestamptz, foreign key(gym_id,member_id) references members(gym_id,id)
);
create table notification_preferences(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, enabled boolean not null default false, reminder_time time, unique(gym_id,member_id), foreign key(gym_id,member_id) references members(gym_id,id)
);
create table push_subscriptions(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, endpoint text not null unique, subscription jsonb not null, foreign key(gym_id,member_id) references members(gym_id,id)
);
create table notification_logs(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 job_id uuid not null, subscription_id uuid not null, outcome text not null, unique(gym_id,job_id,subscription_id), foreign key(gym_id,job_id) references notification_jobs(gym_id,id)
);
create table whatsapp_account_links(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, phone text, code uuid unique, expires_at timestamptz not null, unique(gym_id,member_id), unique(gym_id,phone), foreign key(gym_id,member_id) references members(gym_id,id)
);
create table whatsapp_sessions(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 phone text not null unique, member_id uuid not null, foreign key(gym_id,member_id) references members(gym_id,id)
);
create table audit_logs(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 actor uuid references auth.users, action text not null, subject uuid, detail text
);
create table gym_subscriptions(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 valid_until date not null, note text not null default ''
);
create table workout_plans(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, trainer_id uuid not null, title text not null, content jsonb not null, unique(gym_id,member_id), foreign key(gym_id,member_id) references members(gym_id,id), foreign key(gym_id,trainer_id) references gym_users(gym_id,user_id)
);
create table diet_plans(
 id uuid primary key default gen_random_uuid(), gym_id uuid not null references gyms, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(gym_id,id),
 member_id uuid not null, trainer_id uuid not null, title text not null, content jsonb not null, unique(gym_id,member_id), foreign key(gym_id,member_id) references members(gym_id,id), foreign key(gym_id,trainer_id) references gym_users(gym_id,user_id)
);
create index membership_dates on memberships(gym_id,member_id,end_date desc);
create index tenant_user on gym_users(user_id,gym_id);
create index trainer_members on members(gym_id,trainer_id);
create index payment_history on payments(gym_id,paid_at desc);
create index ready_jobs on notification_jobs(due_at) where completed_at is null;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select from public.platform_admins where user_id=auth.uid()) $$;
create function private.gym_role(g uuid) returns text language sql stable security definer set search_path='' as $$ select u.role from public.gym_users u join public.gyms g1 on g1.id=u.gym_id where g1.active and u.active and u.gym_id=g and u.user_id=auth.uid() and (u.role<>'member' or exists(select from public.members m where m.gym_id=g and m.user_id=u.user_id and m.active)) $$;
create function private.sees_member(g uuid,m uuid,trainer boolean default false) returns boolean language sql stable security definer set search_path='' as $$ select exists(select from public.members x where x.gym_id=g and x.id=m and case private.gym_role(g) when 'owner' then true when 'staff' then true when 'trainer' then trainer and x.trainer_id=auth.uid() when 'member' then x.user_id=auth.uid() else false end) $$;
alter table gyms enable row level security;
revoke all on gyms from public, anon, authenticated;
alter table profiles enable row level security;
revoke all on profiles from public, anon, authenticated;
alter table platform_admins enable row level security;
revoke all on platform_admins from public, anon, authenticated;
alter table webhook_events enable row level security;
revoke all on webhook_events from public, anon, authenticated;
alter table gym_users enable row level security;
revoke all on gym_users from public, anon, authenticated;
alter table plans enable row level security;
revoke all on plans from public, anon, authenticated;
alter table members enable row level security;
revoke all on members from public, anon, authenticated;
alter table memberships enable row level security;
revoke all on memberships from public, anon, authenticated;
alter table payments enable row level security;
revoke all on payments from public, anon, authenticated;
alter table receipts enable row level security;
revoke all on receipts from public, anon, authenticated;
alter table attendance enable row level security;
revoke all on attendance from public, anon, authenticated;
alter table membership_freezes enable row level security;
revoke all on membership_freezes from public, anon, authenticated;
alter table whatsapp_reminder_logs enable row level security;
revoke all on whatsapp_reminder_logs from public, anon, authenticated;
alter table notification_jobs enable row level security;
revoke all on notification_jobs from public, anon, authenticated;
alter table notification_preferences enable row level security;
revoke all on notification_preferences from public, anon, authenticated;
alter table push_subscriptions enable row level security;
revoke all on push_subscriptions from public, anon, authenticated;
alter table notification_logs enable row level security;
revoke all on notification_logs from public, anon, authenticated;
alter table whatsapp_account_links enable row level security;
revoke all on whatsapp_account_links from public, anon, authenticated;
alter table whatsapp_sessions enable row level security;
revoke all on whatsapp_sessions from public, anon, authenticated;
alter table audit_logs enable row level security;
revoke all on audit_logs from public, anon, authenticated;
alter table gym_subscriptions enable row level security;
revoke all on gym_subscriptions from public, anon, authenticated;
alter table workout_plans enable row level security;
revoke all on workout_plans from public, anon, authenticated;
alter table diet_plans enable row level security;
revoke all on diet_plans from public, anon, authenticated;
grant select on gyms to authenticated;
create policy read_gyms on gyms for select to authenticated using (private.gym_role(id) is not null or private.is_admin());
grant select on platform_admins to authenticated;
create policy read_platform_admins on platform_admins for select to authenticated using (user_id=auth.uid());
grant select on profiles to authenticated;
create policy read_profiles on profiles for select to authenticated using (id=auth.uid());
grant select on gym_users to authenticated;
create policy read_gym_users on gym_users for select to authenticated using (private.gym_role(gym_id)='owner' or (user_id=auth.uid() and private.gym_role(gym_id) is not null));
grant select on plans to authenticated;
create policy read_plans on plans for select to authenticated using (private.gym_role(gym_id) is not null);
grant select on members to authenticated;
create policy read_members on members for select to authenticated using (private.sees_member(gym_id,id,true));
grant select on memberships to authenticated;
create policy read_memberships on memberships for select to authenticated using (private.sees_member(gym_id,member_id,true));
grant select on attendance to authenticated;
create policy read_attendance on attendance for select to authenticated using (private.sees_member(gym_id,member_id,true));
grant select on workout_plans to authenticated;
create policy read_workout_plans on workout_plans for select to authenticated using (private.sees_member(gym_id,member_id,true));
grant select on diet_plans to authenticated;
create policy read_diet_plans on diet_plans for select to authenticated using (private.sees_member(gym_id,member_id,true));
grant select on receipts to authenticated;
create policy read_receipts on receipts for select to authenticated using (private.sees_member(gym_id,member_id));
grant select on payments to authenticated;
create policy read_payments on payments for select to authenticated using (private.sees_member(gym_id,member_id));
grant select on membership_freezes to authenticated;
create policy read_membership_freezes on membership_freezes for select to authenticated using (private.sees_member(gym_id,member_id));
grant select on notification_preferences to authenticated;
create policy read_notification_preferences on notification_preferences for select to authenticated using (private.sees_member(gym_id,member_id));
grant select on notification_jobs to authenticated;
create policy read_notification_jobs on notification_jobs for select to authenticated using (private.sees_member(gym_id,member_id));
grant select on whatsapp_reminder_logs to authenticated;
create policy read_whatsapp_reminder_logs on whatsapp_reminder_logs for select to authenticated using (private.gym_role(gym_id) in ('owner','staff'));
grant select on gym_subscriptions to authenticated;
create policy read_gym_subscriptions on gym_subscriptions for select to authenticated using (private.is_admin() or private.gym_role(gym_id)='owner');
grant select on audit_logs to authenticated;
create policy read_audit_logs on audit_logs for select to authenticated using (private.is_admin() or private.gym_role(gym_id)='owner');
create view renewal_requests with (security_invoker=true) as select * from payments where status='pending';
grant select on renewal_requests to authenticated;
create view member_directory with (security_invoker=true) as
select m.*, s.plan_name,s.start_date,s.end_date,s.plan_id,s.end_date-(now() at time zone g.timezone)::date as days_remaining,
case when not m.active then 'inactive' when m.frozen_at is not null then 'frozen' when s.id is null then 'unpaid' when s.end_date<(now() at time zone g.timezone)::date then 'expired' when s.start_date>(now() at time zone g.timezone)::date then 'scheduled' when s.end_date<=(now() at time zone g.timezone)::date+7 then 'expiring' else 'active' end as membership_status
from members m join gyms g on g.id=m.gym_id left join lateral(select * from memberships where gym_id=m.gym_id and member_id=m.id order by (start_date<=(now() at time zone g.timezone)::date and end_date>=(now() at time zone g.timezone)::date) desc,end_date desc limit 1)s on true;
grant select on member_directory to authenticated;
