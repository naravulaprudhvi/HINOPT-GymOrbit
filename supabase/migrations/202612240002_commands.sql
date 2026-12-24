-- The authenticated role can execute this command but cannot write the ledgers.
create function public.gym_command(g uuid, action text, p jsonb) returns uuid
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
 today:=(now() at time zone gym.timezone)::date;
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
   insert into attendance(gym_id,member_id,attendance_date,check_in_method) values(g,target,today,case when r='member' then 'entrance' else 'staff' end) on conflict(gym_id,member_id,attendance_date) do nothing;
 when action='reminder' and r in ('owner','staff') then
   insert into whatsapp_reminder_logs(gym_id,member_id,action,actor) values(g,target,p->>'event',actor);
 when action in ('workout','diet') and (r='owner' or (r='trainer' and person.trainer_id=actor)) then
   if jsonb_typeof(p->'content') is distinct from 'array' then raise exception 'Weekly schedule required'; end if;
   execute format('insert into %I(gym_id,member_id,trainer_id,title,content) values($1,$2,$3,$4,$5) on conflict(gym_id,member_id) do update set title=excluded.title,content=excluded.content,trainer_id=excluded.trainer_id,updated_at=now()',case action when 'workout' then 'workout_plans' else 'diet_plans' end) using g,target,actor,p->>'title',p->'content';
   insert into notification_jobs(gym_id,member_id,kind,dedupe) values(g,target,action,gen_random_uuid()::text);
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
revoke all on function gym_command(uuid,text,jsonb) from public,anon;
grant execute on function gym_command(uuid,text,jsonb) to authenticated;
