create function claim_webhook(event_id text) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into webhook_events(id) values(event_id) on conflict(id) do update set created_at=now() where not webhook_events.completed and webhook_events.created_at<now()-interval '2 minutes';
 return found;
end $$;
revoke all on function claim_webhook(text) from public,anon,authenticated;
grant execute on function claim_webhook(text) to service_role;
