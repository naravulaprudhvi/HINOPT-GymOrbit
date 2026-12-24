-- Fictional local fixtures. Run through local Supabase only.
insert into gyms(id,name,phone,address,upi_id) values ('10000000-0000-4000-8000-000000000001','Orbit Athletic Club','+12025550101','North studio, Example City',null),('20000000-0000-4000-8000-000000000002','Fieldhouse Studio','+12025550102','South studio, Example City',null) on conflict do nothing;
insert into plans(gym_id,name,duration_days,price,description)
select g.id,v.name,v.days,v.price,'Full studio access' from gyms g cross join(values('Monthly',30,1800),('Quarterly',90,4900),('Half-yearly',180,9200),('Annual',365,17000))v(name,days,price) on conflict do nothing;
insert into members(gym_id,full_name,phone,member_code) select g.id,v.name,'+120255501'||lpad(v.i::text,2,'0'),'GO-'||lpad(v.i::text,4,'0') from gyms g cross join(values(10,'Mira Shah'),(11,'Arjun Rao'),(12,'Nina Patel'),(13,'Ishan Roy'),(14,'Leena Das'),(15,'Dev Mehta'),(16,'Zoya Ali'),(17,'Ravi Sen'))v(i,name) on conflict do nothing;
insert into memberships(gym_id,member_id,plan_id,start_date,end_date,plan_price_snapshot,plan_name) select m.gym_id,m.id,p.id,current_date-30+v.days,current_date+v.days,p.price,p.name from members m join plans p on p.gym_id=m.gym_id and p.name='Monthly' cross join lateral(select (array[7,3,0,-2,19,12,15,21])[right(m.member_code,2)::int-9] days)v where not exists(select from memberships h where h.member_id=m.id);

