alter table gyms add column whatsapp_enabled boolean not null default false;
create function messaging_consent(g uuid,enabled boolean) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if private.gym_role(g) is distinct from 'owner' then raise exception 'Owner required'; end if;
 update gyms set whatsapp_enabled=enabled where id=g;
 insert into audit_logs(gym_id,actor,action,detail) values(g,auth.uid(),'messaging consent',enabled::text);
 return g;
end $$;
create function disconnect_whatsapp(g uuid) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare m uuid;
begin
 if private.gym_role(g) is distinct from 'member' then raise exception 'Member required'; end if;
 select id into strict m from members where gym_id=g and user_id=auth.uid();
 delete from whatsapp_sessions where gym_id=g and member_id=m;
 delete from whatsapp_account_links where gym_id=g and member_id=m;
 insert into audit_logs(gym_id,actor,action,subject) values(g,auth.uid(),'whatsapp disconnect',m);
 return m;
end $$;
revoke all on function messaging_consent(uuid,boolean),disconnect_whatsapp(uuid) from public,anon;
grant execute on function messaging_consent(uuid,boolean),disconnect_whatsapp(uuid) to authenticated;

