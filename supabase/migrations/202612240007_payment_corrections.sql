create table payment_corrections(
 id uuid primary key default gen_random_uuid(),gym_id uuid not null references gyms,payment_id uuid not null,
 member_id uuid not null,actor uuid not null references auth.users,reason text not null,
 original jsonb not null,revised jsonb not null,request_key uuid not null,created_at timestamptz not null default now(),
 unique(gym_id,id),unique(gym_id,request_key),
 foreign key(gym_id,payment_id) references payments(gym_id,id),foreign key(gym_id,member_id) references members(gym_id,id)
);
alter table payment_corrections enable row level security;
revoke all on payment_corrections from public,anon,authenticated;
grant select on payment_corrections to authenticated;
grant all on payment_corrections to service_role;
create policy correction_read on payment_corrections for select to authenticated using(private.gym_role(gym_id)='owner');
create function correct_payment(g uuid,item uuid,p jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare pay payments; previous jsonb; revised jsonb; amount_new numeric(12,2):=(p->>'amount')::numeric; ref text:=upper(nullif(trim(p->>'reference'),''));
begin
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
revoke all on function correct_payment(uuid,uuid,jsonb) from public,anon;
grant execute on function correct_payment(uuid,uuid,jsonb) to authenticated;

