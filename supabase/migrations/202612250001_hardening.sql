-- Hardening migration:
-- 1. Add per-actor rate limiting to correct_payment, messaging_consent, and disconnect_whatsapp (SEC-01).
-- 2. Add authorized gym_staff_directory RPC so owners and staff see readable names instead of raw UUIDs.

create or replace function public.gym_staff_directory(g uuid)
returns table(user_id uuid, role text, active boolean, full_name text, email text)
language sql stable security definer set search_path=public,pg_temp as $$
  select
    u.user_id,
    u.role,
    u.active,
    coalesce(nullif(trim(p.full_name),''), case when private.gym_role(g)='owner' then nullif(trim(p.email),'') end, initcap(u.role)) as full_name,
    case when private.gym_role(g)='owner' then p.email else null end as email
  from public.gym_users u
  left join public.profiles p on p.id = u.user_id
  where u.gym_id = g
    and (
      private.gym_role(g) = 'owner'
      or (private.gym_role(g) = 'staff' and u.role = 'trainer' and u.active)
    )
  order by u.role, full_name, u.user_id;
$$;
revoke all on function public.gym_staff_directory(uuid) from public,anon;
grant execute on function public.gym_staff_directory(uuid) to authenticated;

create or replace function public.correct_payment(g uuid,item uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare pay payments; previous jsonb; revised jsonb; amount_new numeric(12,2):=(p->>'amount')::numeric; ref text:=upper(nullif(trim(p->>'reference'),''));
begin
 if auth.uid() is null then raise exception 'Unauthorized'; end if;
 if (select count(*) from audit_logs where actor=auth.uid() and created_at>now()-interval '1 minute')>=120 then raise exception 'Please wait a minute'; end if;
 if private.gym_role(g) is distinct from 'owner' then raise exception 'Owner required'; end if;
 if p->>'verified' is distinct from 'true' or length(trim(coalesce(p->>'reason',''))) not between 5 and 500 then raise exception 'Verification and correction reason required'; end if;
 select * into strict pay from payments where gym_id=g and id=item and status='confirmed' for update;
 if exists(select from payment_corrections where gym_id=g and payment_id=item and request_key=(p->>'key')::uuid) then return item; end if;
 if amount_new is null or amount_new<0 or amount_new='NaN'::numeric or p->>'mode' is null or p->>'mode' not in ('upi','cash') or (p->>'mode'='upi' and ref is null) then raise exception 'Invalid corrected payment'; end if;
 previous:=jsonb_build_object('amount',pay.amount,'mode',pay.payment_mode,'reference',pay.transaction_reference);
 revised:=jsonb_build_object('amount',amount_new,'mode',p->>'mode','reference',case when p->>'mode'='upi' then ref end);
 insert into payment_corrections(gym_id,payment_id,member_id,actor,reason,original,revised,request_key) values(g,item,pay.member_id,auth.uid(),trim(p->>'reason'),previous,revised,(p->>'key')::uuid);
 update payments set amount=amount_new,payment_mode=p->>'mode',transaction_reference=revised->>'reference' where id=item and gym_id=g;
 update receipts set snapshot=snapshot||revised||jsonb_build_object('amended',now()::date) where gym_id=g and payment_id=item;
 insert into audit_logs(gym_id,actor,action,subject,detail) values(g,auth.uid(),'payment correction',item,p->>'reason');
 return item;
end $$;
revoke all on function public.correct_payment(uuid,uuid,jsonb) from public,anon;
grant execute on function public.correct_payment(uuid,uuid,jsonb) to authenticated;

create or replace function public.messaging_consent(g uuid,enabled boolean) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null then raise exception 'Unauthorized'; end if;
 if (select count(*) from audit_logs where actor=auth.uid() and created_at>now()-interval '1 minute')>=120 then raise exception 'Please wait a minute'; end if;
 if private.gym_role(g) is distinct from 'owner' then raise exception 'Owner required'; end if;
 update gyms set whatsapp_enabled=enabled where id=g;
 insert into audit_logs(gym_id,actor,action,detail) values(g,auth.uid(),'messaging consent',enabled::text);
 return g;
end $$;
revoke all on function public.messaging_consent(uuid,boolean) from public,anon;
grant execute on function public.messaging_consent(uuid,boolean) to authenticated;

create or replace function public.disconnect_whatsapp(g uuid) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare m uuid;
begin
 if auth.uid() is null then raise exception 'Unauthorized'; end if;
 if (select count(*) from audit_logs where actor=auth.uid() and created_at>now()-interval '1 minute')>=120 then raise exception 'Please wait a minute'; end if;
 if private.gym_role(g) is distinct from 'member' then raise exception 'Member required'; end if;
 select id into strict m from members where gym_id=g and user_id=auth.uid();
 delete from whatsapp_sessions where gym_id=g and member_id=m;
 delete from whatsapp_account_links where gym_id=g and member_id=m;
 insert into audit_logs(gym_id,actor,action,subject) values(g,auth.uid(),'whatsapp disconnect',m);
 return m;
end $$;
revoke all on function public.disconnect_whatsapp(uuid) from public,anon;
grant execute on function public.disconnect_whatsapp(uuid) to authenticated;
