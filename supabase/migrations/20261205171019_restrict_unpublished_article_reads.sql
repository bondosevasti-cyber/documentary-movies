-- A legacy permissive SELECT/ALL policy must not expose unpublished articles.
-- Keep published articles public and allow existing database-verified admins.
begin;
create policy docstream_article_read_boundary on public.articles
as restrictive for select to anon, authenticated
using (is_published is true or (select public.is_admin()));
commit;
