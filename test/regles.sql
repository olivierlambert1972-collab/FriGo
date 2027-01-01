\set ON_ERROR_STOP on
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
grant usage on schema auth, public to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
\i supabase/migrations/001_planning.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
create function refuse(q text) returns void language plpgsql as $$ begin begin execute q; exception when others then raise notice 'refusé : %', sqlerrm; return; end; raise exception 'AURAIT DÛ ÊTRE REFUSÉ : %', q; end $$;
set role authenticated;
set t.uid='00000000-0000-0000-0000-000000000001';
select creer_famille('[{"nom":"Anna"},{"nom":"Ben"},{"nom":"Dan"}]') as code \gset
insert into items(famille,id,genre,data) values (ma_famille(),'t1','tache','{"titre":"x"}');
insert into items(famille,id,genre,data) values (ma_famille(),'t1','tache','{"titre":"y"}') on conflict (famille,id) do update set data=excluded.data;
set t.uid='00000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from items)=0; assert (select count(*) from membres)=0; end $$;
select refuse('select rejoindre(''MAUVAIS'', gen_random_uuid())');
select id as dan from membres_libres(:'code') where nom='Dan' \gset
select rejoindre(:'code', :'dan');
do $$ begin assert (select count(*) from items)=1; assert (select count(*) from membres)=3; assert not je_planifie(); end $$;
select refuse('insert into items(famille,id,genre) values (ma_famille(),''t2'',''tache'')');
select refuse('insert into items(famille,id,genre,data) select ma_famille(),''f1'',''fait'',jsonb_build_object(''membre'',(select id from membres where nom=''Anna''))');
insert into items(famille,id,genre,data) values (ma_famille(),'f2','fait',jsonb_build_object('membre',mon_membre()));
insert into items(famille,id,genre,data) values (ma_famille(),'e1','evenement','{}');
insert into items(famille,id,genre,data) values (ma_famille(),'prefs:'||mon_membre(),'prefs',jsonb_build_object('membre',mon_membre()));
select refuse('insert into items(famille,id,genre,data) values (ma_famille(),''prefs:autre'',''prefs'',jsonb_build_object(''membre'',mon_membre()))');
select refuse('update membres set compte = auth.uid()');
update membres set planificateur = true where id = mon_membre();
do $$ begin assert not je_planifie(), 'élévation'; end $$;
update items set data='{"titre":"pirate"}' where id='t1';
do $$ begin assert (select data->>'titre' from items where id='t1')='y'; end $$;
select refuse('select * from envois');
set t.uid='00000000-0000-0000-0000-000000000003';
select refuse(format('select rejoindre(%L,%L)', :'code', :'dan'));
do $$ begin assert (select count(*) from items)+(select count(*) from membres)+(select count(*) from familles)=0; end $$;
select refuse('select creer_famille(''{}'')');
set role anon; set t.uid='';
select refuse('select * from items'); select refuse(format('select * from membres_libres(%L)', :'code'));
\echo TOUT EST BON
