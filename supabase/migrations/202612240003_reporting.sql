-- Merge consecutive paid intervals for renewal dates; retain individual terms in the ledger.
create or replace view member_directory with (security_invoker=true) as
select m.*, s.plan_name,s.start_date,s.end_date,s.plan_id,s.end_date-d.today as days_remaining,
case when not m.active then 'inactive' when m.frozen_at is not null then 'frozen' when s.end_date is null then 'unpaid' when s.end_date<d.today then 'expired' when s.start_date>d.today then 'scheduled' when s.end_date<=d.today+7 then 'expiring' else 'active' end as membership_status
from members m join gyms g on g.id=m.gym_id cross join lateral(select (now() at time zone g.timezone)::date today)d
left join lateral(
 with terms as(select h.*,case when lag(end_date) over(order by start_date)=start_date-1 then 0 else 1 end boundary from memberships h where h.gym_id=m.gym_id and h.member_id=m.id),
 blocks as(select *,sum(boundary) over(order by start_date) block from terms)
 select min(start_date) start_date,max(end_date) end_date,(array_agg(plan_name order by (d.today between start_date and end_date) desc,end_date desc))[1] plan_name,(array_agg(plan_id order by (d.today between start_date and end_date) desc,end_date desc))[1] plan_id
 from blocks group by block order by (d.today between min(start_date) and max(end_date)) desc,(min(start_date)>d.today) desc,case when min(start_date)>d.today then min(start_date) end,max(end_date) desc limit 1
)s on true;
create function gym_summary(g uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with local_day as(select (now() at time zone timezone)::date d,timezone tz from gyms where id=g),
directory as(select * from member_directory where gym_id=g),
metrics as(select count(*) total,count(*) filter(where membership_status in ('active','expiring')) active,count(*) filter(where membership_status='expiring') expiring,count(*) filter(where membership_status='expired') expired,count(*) filter(where membership_status='frozen') frozen from directory)
select to_jsonb(metrics)||jsonb_build_object('pending',(select count(*) from payments where gym_id=g and status='pending'),'today',(select count(*) from attendance,local_day where gym_id=g and attendance_date=d),'revenue',(select coalesce(sum(amount),0) from payments,local_day where gym_id=g and status='confirmed' and date_trunc('month',paid_at at time zone tz)=date_trunc('month',d::timestamp)),'forecast',(select coalesce(sum(p.price),0) from directory m join plans p on p.id=m.plan_id where m.membership_status='expiring'),'week',(select jsonb_agg(jsonb_build_object('day',d-i,'count',(select count(*) from attendance where gym_id=g and attendance_date=d-i)) order by i desc) from local_day,generate_series(0,6)i)) from metrics where private.gym_role(g) in ('owner','staff') $$;
revoke all on function gym_summary(uuid) from public,anon;
grant execute on function gym_summary(uuid) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('gym-private','gym-private',false,5242880,array['image/png','image/jpeg','application/pdf']) on conflict do nothing;
-- Folder layout is gym UUID / member UUID / filename. Branding uses the gym UUID twice.
create policy gym_file_read on storage.objects for select to authenticated using(bucket_id='gym-private' and (private.sees_member(((storage.foldername(name))[1])::uuid,((storage.foldername(name))[2])::uuid,true) or ((storage.foldername(name))[1]=(storage.foldername(name))[2] and private.gym_role(((storage.foldername(name))[1])::uuid) is not null)));
create policy gym_file_add on storage.objects for insert to authenticated with check(bucket_id='gym-private' and ((private.gym_role(((storage.foldername(name))[1])::uuid) in ('staff','owner') and (storage.foldername(name))[1]<>(storage.foldername(name))[2]) or private.gym_role(((storage.foldername(name))[1])::uuid)='owner' or (private.gym_role(((storage.foldername(name))[1])::uuid)='trainer' and private.sees_member(((storage.foldername(name))[1])::uuid,((storage.foldername(name))[2])::uuid,true))));
create function private.touch() returns trigger language plpgsql as $$begin new.updated_at:=now(); return new; end$$;
create trigger touch before update on gym_users for each row execute function private.touch();
create trigger touch before update on plans for each row execute function private.touch();
create trigger touch before update on members for each row execute function private.touch();
create trigger touch before update on memberships for each row execute function private.touch();
create trigger touch before update on payments for each row execute function private.touch();
create trigger touch before update on receipts for each row execute function private.touch();
create trigger touch before update on attendance for each row execute function private.touch();
create trigger touch before update on membership_freezes for each row execute function private.touch();
create trigger touch before update on whatsapp_reminder_logs for each row execute function private.touch();
create trigger touch before update on notification_jobs for each row execute function private.touch();
create trigger touch before update on notification_preferences for each row execute function private.touch();
create trigger touch before update on push_subscriptions for each row execute function private.touch();
create trigger touch before update on notification_logs for each row execute function private.touch();
create trigger touch before update on whatsapp_account_links for each row execute function private.touch();
create trigger touch before update on whatsapp_sessions for each row execute function private.touch();
create trigger touch before update on audit_logs for each row execute function private.touch();
create trigger touch before update on gym_subscriptions for each row execute function private.touch();
create trigger touch before update on workout_plans for each row execute function private.touch();
create trigger touch before update on diet_plans for each row execute function private.touch();

