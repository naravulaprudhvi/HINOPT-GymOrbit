-- Adds isolated demo flags (gyms/payments/receipts) and simulated WhatsApp conversation ledger.
-- Production gyms default to is_demo = false; demo records cannot be reclassified as production.

alter table public.gyms add column if not exists is_demo boolean not null default false;
alter table public.payments add column if not exists is_demo boolean not null default false;
alter table public.receipts add column if not exists is_demo boolean not null default false;

create or replace function private.stamp_payment_demo() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare gym_demo boolean;
begin
 select is_demo into gym_demo from public.gyms where id = new.gym_id;
 if tg_op = 'UPDATE' and old.is_demo and not new.is_demo then
  raise exception 'Demo payment cannot be reclassified as production';
 end if;
 if tg_op = 'INSERT' then
  new.is_demo := coalesce(gym_demo, false);
 end if;
 return new;
end $$;

create or replace function private.stamp_receipt_demo() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare gym_demo boolean;
begin
 select is_demo into gym_demo from public.gyms where id = new.gym_id;
 if tg_op = 'UPDATE' and old.is_demo and not new.is_demo then
  raise exception 'Demo receipt cannot be reclassified as production';
 end if;
 if tg_op = 'INSERT' then
  new.is_demo := coalesce(gym_demo, false);
 end if;
 if new.is_demo then
  new.snapshot := coalesce(new.snapshot, '{}'::jsonb) || jsonb_build_object('demo', true);
 end if;
 return new;
end $$;

drop trigger if exists payments_demo_stamp on public.payments;
create trigger payments_demo_stamp before insert or update on public.payments
for each row execute function private.stamp_payment_demo();

drop trigger if exists receipts_demo_stamp on public.receipts;
create trigger receipts_demo_stamp before insert or update on public.receipts
for each row execute function private.stamp_receipt_demo();

-- Allow Platform Admin to optionally mark a newly onboarded gym as an isolated demo tenant.
create or replace function public.gym_command(g uuid,action text,p jsonb) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid; path text:=nullif(p->>'attachment',''); target uuid:=(p->>'member')::uuid;
begin
 if length(p::text)>40000 then raise exception 'Payload too large'; end if;
 if action='diet' and path is not null and (split_part(path,'/',1)<>g::text or split_part(path,'/',2)<>target::text or not exists(select from storage.objects where bucket_id='gym-private' and name=path and metadata->>'mimetype'='application/pdf')) then raise exception 'Invalid private attachment'; end if;
 if action='plan' and (p->>'price')::numeric='NaN'::numeric then raise exception 'Invalid price'; end if;
 if action='settings' and ((p->>'color' is not null and p->>'color' !~ '^#[a-fA-F0-9]{6}$') or (nullif(p->>'upi','') is not null and p->>'upi' !~ '^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$')) then raise exception 'Invalid branding or UPI address'; end if;
 result:=private.gym_command_v2(g,action,p);
 if action='onboard' and (p->>'demo')='true' then update public.gyms set is_demo=true where id=result; end if;
 if action='diet' and p?'attachment' then update diet_plans set attachment=path where gym_id=g and member_id=target; end if;
 if action in ('closure','announcement') then update notification_jobs set message=left(trim(p->>'message'),500) where gym_id=g and dedupe=(p->>'key'); end if;
 if action='plan' and p->>'id' is null and p?'active' then update plans set active=(p->>'active')::boolean where id=result and gym_id=g; end if;
 return result;
end $$;
revoke all on function public.gym_command(uuid,text,jsonb) from public,anon;
grant execute on function public.gym_command(uuid,text,jsonb) to authenticated;

create table if not exists public.whatsapp_sim_messages(
 id uuid primary key default gen_random_uuid(),
 gym_id uuid not null references public.gyms,
 member_id uuid not null,
 direction text not null check(direction in ('inbound','outbound','system')),
 sender_label text not null default '',
 body text not null check(length(trim(body)) between 1 and 4000),
 message_type text not null default 'text' check(message_type in ('text','interactive','receipt','reminder','payment_request','system')),
 metadata jsonb not null default '{}'::jsonb,
 delivery_status text not null default 'delivered' check(delivery_status in ('queued','sent','delivered','read','failed')),
 attempts int not null default 1 check(attempts >= 1),
 error_message text,
 provider text not null default 'mock' check(provider = 'mock'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(gym_id, id),
 foreign key(gym_id, member_id) references public.members(gym_id, id)
);
create index if not exists sim_msg_thread on public.whatsapp_sim_messages(gym_id, member_id, created_at desc);

alter table public.whatsapp_sim_messages enable row level security;
revoke all on public.whatsapp_sim_messages from public, anon, authenticated;
grant select on public.whatsapp_sim_messages to authenticated;
grant select, insert, update, delete on public.whatsapp_sim_messages to service_role;

drop policy if exists read_whatsapp_sim_messages on public.whatsapp_sim_messages;
create policy read_whatsapp_sim_messages on public.whatsapp_sim_messages
for select to authenticated
using (private.sees_member(gym_id, member_id, false));

drop trigger if exists touch on public.whatsapp_sim_messages;
create trigger touch before update on public.whatsapp_sim_messages
for each row execute function private.touch();
