alter table diet_plans add column attachment text;
alter table notification_jobs add column message text;
alter table webhook_events add column request_key uuid not null default gen_random_uuid();
alter function public.gym_command(uuid,text,jsonb) rename to gym_command_v2;
alter function public.gym_command_v2(uuid,text,jsonb) set schema private;
revoke execute on function private.gym_command_v2(uuid,text,jsonb) from authenticated;
create function public.gym_command(g uuid,action text,p jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid; path text:=nullif(p->>'attachment',''); target uuid:=(p->>'member')::uuid;
begin
 if length(p::text)>40000 then raise exception 'Payload too large'; end if;
 if action='diet' and path is not null and (split_part(path,'/',1)<>g::text or split_part(path,'/',2)<>target::text or not exists(select from storage.objects where bucket_id='gym-private' and name=path and metadata->>'mimetype'='application/pdf')) then raise exception 'Invalid private attachment'; end if;
 if action='plan' and (p->>'price')::numeric='NaN'::numeric then raise exception 'Invalid price'; end if;
 if action='settings' and ((p->>'color' is not null and p->>'color' !~ '^#[a-fA-F0-9]{6}$') or (nullif(p->>'upi','') is not null and p->>'upi' !~ '^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$')) then raise exception 'Invalid branding or UPI address'; end if;
 result:=private.gym_command_v2(g,action,p);
 if action='diet' and p?'attachment' then update diet_plans set attachment=path where gym_id=g and member_id=target; end if;
 if action in ('closure','announcement') then update notification_jobs set message=left(trim(p->>'message'),500) where gym_id=g and dedupe=(p->>'key'); end if;
 if action='plan' and p->>'id' is null and p?'active' then update plans set active=(p->>'active')::boolean where id=result and gym_id=g; end if;
 return result;
end $$;
revoke all on function gym_command(uuid,text,jsonb) from public,anon;
grant execute on function gym_command(uuid,text,jsonb) to authenticated;
create function whatsapp_request(sender text,tenant uuid,product uuid,event_id text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare m members; k uuid;
begin
 select request_key into strict k from webhook_events where id=event_id and not completed and created_at>now()-interval '5 minutes';
 select x.* into strict m from whatsapp_account_links l join members x on x.gym_id=l.gym_id and x.id=l.member_id join gym_users u on u.gym_id=x.gym_id and u.user_id=x.user_id and u.role='member' and u.active join gyms g on g.id=x.gym_id and g.active where x.active and l.phone=sender and x.gym_id=tenant;
 perform set_config('request.jwt.claim.sub',m.user_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',m.user_id)::text,true);
 return public.gym_command(tenant,'request',jsonb_build_object('member',m.id,'plan',product,'mode','cash','key',k));
end $$;
revoke all on function whatsapp_request(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function whatsapp_request(text,uuid,uuid,text) to service_role;

