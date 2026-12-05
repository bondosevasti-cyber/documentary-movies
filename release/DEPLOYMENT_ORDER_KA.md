# DocStream Production release — მოქმედი თანმიმდევრობა

ეს დოკუმენტი ანაცვლებს ძველ მითითებებს `published`, `user_roles`, `episode-artwork`, `REBUILD_HMAC_KEY` და `rebuild_hmac_key` შესახებ.

2026-12-05-ის ფაქტობრივი შესრულება: HMAC `20261205154830`, combined Storage/Admin `20261205154916`, signed automation activation `20261205160927` უკვე applied-ია. Source SQL filenames და MCP-generated migration history timestamps განსხვავდება. `supabase db push` მთელ ძველ საქაღალდეზე ბრმად არ გაუშვათ; ჯერ history/object baseline შეაჯერეთ. ქვემოთ მოცემული შესრულების ნაბიჯები ამ release-ზე აღარ გაიმეოროთ. საბოლოო ფაქტები: [final-production/RESULTS_KA.md](final-production/RESULTS_KA.md).

1. დააფიქსირეთ მიმდინარე READY Production deployment rollback-ისთვის. მიმდინარე reference: `dpl_2ssdBe3vGNh1AsxANAt6WRJ6sjbN`, commit `5569c81`.
2. Supabase MCP-ით გადაამოწმეთ მხოლოდ DocStream `azrthnztbdenebqygcmp`: არსებული durable outbox/RPC, სქემა, policy-ები და აუცილებელი ობიექტები. Migration history თუ ცარიელია/არ არსებობს, მხოლოდ სახელებით applied სტატუსი არ გამოიცნოთ.
3. უკვე შესრულებული `20261205000000_durable_publishing.sql` აღარ გაუშვათ: მისი ხელახალი გაშვება pending revision-ს ცვლის.
4. შეასრულეთ `20261205010000_rebuild_hmac.sql`: pg_net/pg_cron dependencies და private HMAC/nonce primitives. ეს თავისით არც job-ს, არც webhook trigger-ს ქმნის. **აუცილებელია ახალი HMAC endpoint-ის Production release-მდე.**
5. ერთ ტრანზაქციაში შეასრულეთ `20261205020000_episode_artwork_storage.sql`, `20261205025000_admin_roles.sql` და დადასტურებულ არსებულ Auth UUID-ზე პირველი admin grant. მიგრაციები დამოუკიდებლად არ ჩართოთ ისე, რომ პირველი admin დაუმატებელი დარჩეს.
6. `movies.seasons` არსებული JSONB-ია; ეპიზოდის ახალი SQL ცხრილი არ იქმნება. რეალური bucket: `episode-images`, public image delivery, 5 MiB, JPEG/PNG/WebP. ახალი admin სია: `public.admin_users`. `is_admin()` არის search_path-შეზღუდული SECURITY DEFINER; role table კლიენტისთვის მხოლოდ SELECT-ია. Content DML-ისა და managed Storage bucket-ების RESTRICTIVE საზღვრები ძველ permissive grant-საც ზღუდავს. საჯარო SELECT უცვლელია.
7. Vault-ში ხელით შეინახეთ არსებული Production `REBUILD_SECRET` სახელით `docstream_rebuild_secret`. ჩატში/SQL ფაილში მნიშვნელობა არ ჩაწეროთ. `docstream_rebuild_url` უნდა იყოს `https://www.docstream.live/api/rebuild?drain=1`. ცალკე `REBUILD_HMAC_KEY` არ გამოიყენება.
8. შექმენით დაცული Git Preview, Production service-role/deploy hook-ის გარეშე. შეამოწმეთ admin login/RLS, ნამდვილი isolated Storage upload და საჯარო image URL. ტესტით არსებული public content არ შეცვალოთ.
9. წარმატებული Preview-ის შემდეგ main განაახლეთ fast-forward-ით, force push-ის გარეშე. ახალი Git Production build იყენებს არსებულ Production env-ს. Preview artifact არ გააპრომოუტოთ. Vercel root: `studio-prisma-web`, Vite, Node 24, `npm run build`, `dist`.
10. გადაამოწმეთ READY, commit, live domain, marker, SEO/legacy routes, normal/TV, telemetry და admin. Production fixture/empty catalogue safeguards არ გამოირთოს.
11. მხოლოდ ამის შემდეგ ჩართეთ `studio-prisma-web/seo/webhooks-setup.sql` და `scheduler-setup.sql`. ერთ job-ს `docstream-publish-drain` აქვს გრაფიკი `*/5 * * * *`. ეს Supabase pg_cron-ია, Vercel paid Cron არ გამოიყენება. Signing header-ებია x-docstream-timestamp/nonce/signature; raw secret HTTP-ში არ გადადის.
12. პირველი signed drain უნდა ადასტურებდეს მიმდინარე artifact revision-ს; pending=false მდგომარეობაში hook არ უნდა გამოიძახოს. შემდეგ შეამოწმეთ კონტროლირებული outbox revision + signed event + რეალური automated build + ახალი revision-ის დადასტურება, არსებული public ჩანაწერების რედაქტირების გარეშე. lease, dedup და 3600წმ cooldown უცვლელია.

## Rollback

აქტივაციის პრობლემისას ჯერ გამორთეთ მხოლოდ `docstream-publish-drain` და `docstream_publish_http` trigger-ები; authoritative `docstream_publish_outbox` დატოვეთ. შეინარჩუნეთ HMAC primitives, admin role და RLS საზღვრები. გადაამისამართეთ Production ბოლო დამოწმებულ READY deployment-ზე; Git-ისთვის გამოიყენეთ ჩვეულებრივი revert, force/reset-ის გარეშე. არ წაშალოთ role/nonce tables, კონტენტი, bucket ან Storage files. უშუალოდ ძველ endpoint-ზე rollback-მდე signed automation აუცილებლად გამორთული უნდა იყოს. Public client/service-role credentials Preview-ში არ გადაიტანოთ.
