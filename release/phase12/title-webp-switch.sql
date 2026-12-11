-- REVIEW ONLY. Requires explicit Production approval and verified uploads.
begin;
set local lock_timeout = '5s';
do $mapping$
declare changed integer;
begin
  update public.movies as target set title_image_url = mapping.destination
  from (values
    ('b96de420-7896-44a9-8d98-5c51ee34ef6d'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/movie_title_1789639987017.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/movie_title_1789639987017-c704a68c0582d2db.webp'),
    ('9f824ed7-39f0-4e59-8e15-c92aad5da013'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/movie_title_1789640959888.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/movie_title_1789640959888-d7373daa2b68a47f.webp'),
    ('cede925a-4bc7-41c0-9fd5-a7280a8bb21e'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/movie_title_1791390040312.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/movie_title_1791390040312-ae4cc90c9f609bf4.webp'),
    ('71cdd198-e71c-4de2-81c8-c15398c3518d'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/movie_title_1789636933013.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/movie_title_1789636933013-6ff3226e2a84b474.webp')
  ) as mapping(id,source,destination)
  where target.id=mapping.id and target.title_image_url=mapping.source;
  get diagnostics changed = row_count;
  if changed <> 4 then raise exception 'Unexpected movies mapping count: %', changed; end if;
  update public.short_videos as target set title_image_url = mapping.destination
  from (values
    ('1d26bc15-3a90-4cc7-a862-88a9acb22fce'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1789729851831.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1789729851831-e2866f9d2b645953.webp'),
    ('2d669dbb-42d0-42cd-b514-b0075ea35cc0'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1789730348449.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1789730348449-22845921cc45277f.webp'),
    ('698dea0e-57d4-4130-849a-340496288692'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1789976811875.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1789976811875-582dd5ca0dc58518.webp'),
    ('a8ab8710-da45-4bc7-8b26-c31db1bae888'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1791046268284.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1791046268284-1807069c56743618.webp'),
    ('46181224-e40f-46b1-9c43-93bd2ae4aed0'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1790266382093.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1790266382093-a9dae843fc9b843b.webp'),
    ('bf09b6fa-b4db-4e41-8626-dad098fb0266'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1790266708408.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1790266708408-eb6b285e05824c6a.webp'),
    ('59338cd3-05b6-420d-8e0e-b526ce83f1e8'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1791046689131.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1791046689131-bedda7e8ab09c7af.webp'),
    ('145a329b-89f4-48f8-b9b3-2e487d80aeab'::uuid,'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/video_title_1791121330550.png','https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/movie-images/title-webp/video_title_1791121330550-be92155369419d3c.webp')
  ) as mapping(id,source,destination)
  where target.id=mapping.id and target.title_image_url=mapping.source;
  get diagnostics changed = row_count;
  if changed <> 8 then raise exception 'Unexpected short_videos mapping count: %', changed; end if;
end;
$mapping$;
commit;
