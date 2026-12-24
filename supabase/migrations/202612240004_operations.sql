alter function public.gym_command(uuid,text,jsonb) set schema private;
revoke execute on function private.gym_command(uuid,text,jsonb) from authenticated;
create function public.gym_command(g uuid,action text,p jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare r text:=private.gym_role(g); m uuid:=(p->>'member')::uuid; path text:=p->>'path'; item uuid:=(p->>'id')::uuid;
begin
 if auth.uid() is null then raise exception 'Unauthorized'; end if;
 if (select count(*) from audit_logs where actor=auth.uid() and created_at>now()-interval '1 minute')>=120 then raise exception 'Please wait a minute'; end if;
 if action='asset' then
   if r is null or r not in ('owner','staff') or path is null or split_part(path,'/',1)<>g::text or split_part(path,'/',2)<>coalesce(m,g)::text then raise exception 'Unauthorized'; end if;
   if m is null and r='owner' then update gyms set logo_url=path where id=g;
   elsif m is not null then update members set photo_url=path where gym_id=g and id=m;
   else raise exception 'Unauthorized'; end if;
 elsif action='correction' then
   if r is distinct from 'owner' or length(trim(coalesce(p->>'reason','')))<5 then raise exception 'Owner and reason required'; end if;
   insert into audit_logs(gym_id,actor,action,subject,detail) select g,auth.uid(),'prior payment reference',id,coalesce(transaction_reference,'') from payments where gym_id=g and id=item and payment_mode='upi' for update;
   update payments set transaction_reference=nullif(upper(trim(p->>'reference')),'') where gym_id=g and id=item and payment_mode='upi' and nullif(trim(p->>'reference'),'') is not null;
   if not found then raise exception 'UPI payment required'; end if;
 else return private.gym_command(g,action,p); end if;
 insert into audit_logs(gym_id,actor,action,subject,detail) values(g,auth.uid(),action,coalesce(m,item),p->>'reason');
 return coalesce(m,item,g);
end $$;
revoke all on function public.gym_command(uuid,text,jsonb) from public,anon;
grant execute on function public.gym_command(uuid,text,jsonb) to authenticated;
create function public.claim_push_jobs() returns setof notification_jobs language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into notification_jobs(gym_id,member_id,kind,dedupe)
 select m.gym_id,m.id,'expiry','expiry/'||m.end_date||'/'||m.days_remaining from member_directory m join gyms g on g.id=m.gym_id and g.active join notification_preferences p on p.gym_id=g.id and p.member_id=m.id and p.enabled where m.membership_status in ('expiring','expired') and m.days_remaining in (7,3,0,-1,-7)
 on conflict do nothing;
 insert into notification_jobs(gym_id,member_id,kind,dedupe)
 select p.gym_id,p.member_id,'daily','daily/'||(now() at time zone g.timezone)::date from notification_preferences p join gyms g on g.id=p.gym_id and g.active join members m on m.gym_id=g.id and m.id=p.member_id and m.active
 where p.enabled and p.reminder_time<=(now() at time zone g.timezone)::time and (now() at time zone g.timezone)::time-p.reminder_time<interval '15 minutes' on conflict do nothing;
 return query with picked as(select j.id from notification_jobs j where completed_at is null and attempts<6 and due_at<=now() order by due_at limit 12 for update skip locked)
 update notification_jobs j set attempts=attempts+1,due_at=now()+interval '5 minutes'*least(12,attempts+1) from picked where picked.id=j.id returning j.*;
end $$;
revoke all on function claim_push_jobs() from public,anon,authenticated;
grant execute on function claim_push_jobs() to service_role;
grant select,insert,update,delete on all tables in schema public to service_role;
create index audit_actor_time on audit_logs(actor,created_at);

