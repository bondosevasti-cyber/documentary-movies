\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select auth.uid()='11111111-1111-4111-8111-111111111111'::uuid$$;
create table public.articles(id integer primary key,is_published boolean);
alter table public.articles enable row level security;
grant select on public.articles to anon,authenticated;
create policy legacy_public_read on public.articles for select to public using(true);
create policy legacy_authenticated_all on public.articles for all to authenticated using(true) with check(true);
insert into public.articles values(1,true),(2,false),(3,null);
\i /migration.sql
set role anon;
do $$begin if (select count(*) from public.articles)<>1 then raise exception 'anonymous draft leak'; end if;end$$;
reset role;
set role authenticated;
set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$begin if (select count(*) from public.articles)<>1 then raise exception 'nonadmin draft leak'; end if;end$$;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$begin if (select count(*) from public.articles)<>3 then raise exception 'admin draft access lost'; end if;end$$;
reset role;
select 'PASS published public; false/null unpublished hidden from anon and nonadmin despite legacy ALL policy; verified admin retains all rows' result;
