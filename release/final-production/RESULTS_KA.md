# DocStream — Production release-ის ფაქტობრივი შედეგები

ბაზა: `de6f642` (ინტეგრირებული artwork/HMAC + season wheel). Release branch: `codex/final-secure-release`.

## შესრულებული მიგრაციები

Supabase პროექტი მხოლოდ `azrthnztbdenebqygcmp`:
- `20261205154830_docstream_rebuild_hmac_primitives`: HMAC SQL + pg_net/pg_cron.
- `20261205154916_docstream_episode_storage_and_admin_authorization`: Storage + შესწორებული Admin SQL + დადასტურებული existing Auth UID-ის grant ერთ ტრანზაქციაში.
- ადრე შესრულებული durable migration არ გამეორებულა.

მონაცემები შენარჩუნებულია: movies 16, short_videos 42, articles 7, existing Storage objects 257. Episodes/series nested movies.seasons-შია. Vault-ში secret-ის მხოლოდ სიგრძე/სახელის სისწორე შემოწმდა; მნიშვნელობა არ გამოჩენილა.

## რეალურად გავლილი ტესტები

- local isolated Admin RLS fixture: restrictive boundaries ძველ permissive policies-საც ბლოკავს; არარეკურსიული lookup; self-escalation denied; cross-owner Storage denied; admin CRUD allowed; public reads preserved.
- local HMAC fixture: canonical bytes, 16 concurrent replay/lease requests, expiry/future/modified signatures, role permissions, outage/recovery, cooldown/ack.
- lint, SEO/security regression, guarded fixture build, SEO artifact verification PASS.
- desktop/mobile/TV episode wheel + season-wide aspect + admin field/data preservation PASS.
- admin.html/admin_articles.html: non-admin denied, admin allowed; private telemetry 0.
- actual hosted anonymous Storage upload: HTTP 400 wrapper with 403 RLS denial; upload did not succeed.
- actual authenticated-role readonly DB check: confirmed UID is_admin=true and admin row readable without recursion.

## გამჭვირვალობა და დარჩენილი ეტაპები

Protected Preview `dpl_FiUqnNuP3kgEep7P5Dxd78j3k4sQ`, SHA `fa6590e46827dd3c52c101fb24ca7e4cd2081480` READY. Desktop/mobile/TV modes, SEO/sitemaps, Analytics/Speed Insights ერთი script თითოეულზე, 10% sampling, private telemetry exclusion PASS. Unsigned rebuild=401; valid isolated Preview signature=403 production guard.

ნამდვილი authenticated hosted upload PASS: 900×1600 WebP (8440B) + 480×853 thumbnail (4124B), owner UID დადასტურებულია; ორივე public URL decode წარმატებულია. Storage objects 257→259, existing files deleted=0, public content writes=0. Preview admin panel visible/login overlay hidden. მეორე რეალური non-admin account-ით login არ გამოგვიყენებია: denial დადასტურებულია hosted anonymous HTTP + isolated authenticated-role fixtures-ით.

Production code commit: `74f542db83e6f8e5a12b318eb3ef31b58896f66c`; main fast-forward, force push არ გამოყენებულა. GitHub main და local main ემთხვევა. Preview fixture key Production-ისგან იზოლირებულია; არსებული ხუთი server-side sensitive variable მხოლოდ Production-ში რჩება.

## Production და ავტომატური გამოქვეყნება

- ახალი Git Production build `dpl_3NhwPzogVD5edE3ierhVAwJQGomc`: READY, www.docstream.live alias, სწორი SHA, api/rebuild 6.27KB + api/legacy 8.39KB; invalid_function_name არ არის.
- Production live HTTP/browser checks PASS: home/hubs/film/series/season/episode/video/article, robots/sitemaps, TV=1/0 desktop/mobile, wheel, no overflow/errors, თითოერთი Analytics/Speed Insights, 10% sampling; admin private telemetry 0; unauthorized rebuild=401; Preview upload harness Production-ში არ არის.
- live search returns a result; episode iframe source rumble.com; same episode does not replace iframe; direct short-video player opens without the old intermediate flow; external embed HTTP200. Actual audiovisual playback and physical TV are not claimed.
- Vault→real Production signed drain HTTP200 idle, pending=false: secret equality დადასტურდა raw value-ის მიღების გარეშე.
- `20261205160927_docstream_activate_signed_publishing` შესრულდა: exactly one `docstream-publish-drain`, `*/5 * * * *`, postgres owner; exactly three signed HTTP triggers movies/short_videos/articles; authoritative outbox triggers შენარჩუნდა.
- isolated synthetic outbox event changed ONLY queue state; existing public content არ დარედაქტირებულა ამ ტესტით. revision `26735c27-6cf3-4aa0-9245-22b7ec4cba41` → signed event → one real automatic fresh Production deployment `dpl_ZbWD4T8iUmuww7cP8eN1dZfaWECq` READY on same SHA → public marker contains that revision → signed subsequent wake acknowledges publication and releases lease.
- პირველი event request HTTP503 იყო ambiguous hook/network response-ისას; Vercel build რეალურად შეიქმნა. Pending/lease შენარჩუნდა. Subsequent cron HTTP202 active did NOT duplicate the deployment; build publication was later confirmed. Exact low-level timeout cause is not logged; it is not claimed as definitively identified.
- Scheduler-ის ორი ბუნებრივი გაშვება 16:10 და 16:15 UTC წარმატებულია. HTTP პასუხები: 202 active და 202 cooldown; duplicate deployment 0. Parallel new UPDATE:movies events were durably retained with HTTP202 cooldown, no extra deployment. 3600-second minimum preserved; earliest next cron after 17:09:52 UTC is 17:10 UTC / 21:10 Asia/Tbilisi, 2026-12-05.
- ბოლო შემოწმებით latest pending revision `95053db3-93df-4f81-bbdf-309548067491` ჯერ cooldown-შია. იგი არ წაგვიშლია და გამოქვეყნებულად არ მოგვინიშნავს. Queue drain სისტემა აქტიურია; მომავალ შესრულებას დასრულებულად არ ვაცხადებთ.
- actual hosted readonly authenticated-role check with an unlisted fixture UID: is_admin=false and readable admin rows=0. მეორე რეალური მომხმარებლის credentials არ გამოგვიყენებია.
- content row counts 16 movies, 42 short_videos, 7 articles unchanged. ჩვენი upload ტესტი ზუსტად 2 ახალი ფაილია; პარალელურად დამატებითი Storage uploads დაფიქსირდა. Existing files/content არ წაშლილა ჩვენი ოპერაციებით.
- initial and automatic deployments' available error/fatal runtime logs: no entries. Known handled HTTP503 ცალკე ზემოთ არის აღწერილი.

## ზუსტი ოპერაციული კონფიგურაცია

Production env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, REBUILD_SECRET, REBUILD_SITE_URL, DEPLOY_HOOK_URL (Sensitive, Production-only). URL values point to this Supabase project / https://www.docstream.live; secret values არსად იბეჭდება. Root studio-prisma-web, Vite, Node24, npm run build, dist. Live catalogue/revision build safeguards არ გამორთულა. Preview artifact არ გაპრომოუტებულა.

Signed webhooks public.movies (includes nested series/episode JSON updates), public.short_videos, public.articles. Sender POST /api/rebuild; body contains ONLY schema/table/type; scheduler POST /api/rebuild?drain=1 with {}. Headers Content-Type: application/json, x-docstream-timestamp, x-docstream-nonce, x-docstream-signature. Raw REBUILD_SECRET არ გადაიცემა. Default unsigned Supabase webhook არ დაამატოთ — signing trigger უკვე დაყენებულია. Duplicate jobs/triggers არ არის.

Canonical format: newline-separated version, timestamp, nonce, POST, exact endpoint, SHA256(raw body). HMAC-SHA256 v1 hex, constant-time server comparison; 120s age/30s future; durable atomic nonce consumption and queue lease. Vault names docstream_rebuild_secret and docstream_rebuild_url; anon/authenticated cannot read Vault or sign; service_role cannot access the private signer/nonces. Service_role is trusted Production backend; existing Vault SELECT privilege for it was not changed.

Additional paid services/trials/billing changes: none; additional budget $0. Supabase Cron uses the existing database, no paid Vercel Cron. Existing Hobby plan and Speed Insights allocation/sampling preserved.

## Rollback და შემდგომი შემოწმება

Preserved old READY reference: dpl_2ssdBe3vGNh1AsxANAt6WRJ6sjbN (5569c81); also preserve dpl_EnryaFhQej8vvTbPhEGJmV2UJ2wj. Current release initial READY dpl_3NhwPzogVD5edE3ierhVAwJQGomc is a newer fallback with HMAC.

Before reverting to pre-HMAC code: owner unschedules docstream-publish-drain and disables ONLY docstream_publish_http on the three content tables; keep docstream_publish_outbox, RLS, admin_users, nonce primitives, content, bucket/files. Then Vercel rollback the selected verified READY deployment. Never force/reset/drop content or repeat old durable migration. For subsequent code deployment use reviewed commit on main and a fresh Production build with existing env; never promote a Preview artifact.

Post-release checks: READY/SHA/aliases; rebuild-version equals acknowledged revision or newer pending remains durable; cron job active/last run + actual net HTTP response; one trigger per content table; pending cooldown retained and next eligible cron; no repeated deployments; /api/rebuild unauth401; pages/images/sitemaps/modes/scripts; available runtime errors. Real-user telemetry dashboards and external social previews remain separate observations, not inferred from script delivery.

Supabase advisor-ის pre-existing mutable-search-path warnings 4 ძველ ფუნქციაზე რჩება. Public view-counter definer RPC-ები განზრახ საჯაროა; is_admin მხოლოდ საკუთარი UID-ის boolean-ს აბრუნებს. Nonce/queue RLS-ს client policy განზრახ არ აქვს. Leaked-password protection არ ჩაგვირთავს ფასიანი შესაძლებლობის დასაშვებად მიჩნევის გარეშე.

ავტომატურმა უსაფრთხოების შემოწმებამ უარყო rollback-ით დაგეგმილი ფართო Production DML ტესტი შესაძლო trigger-side effects-ის გამო; ის არ შესრულებულა. გამოყენებულია იზოლირებული fixture და read-only Production inspection.

Rollback reference: `dpl_2ssdBe3vGNh1AsxANAt6WRJ6sjbN` (`5569c81`); automation rollback-მდე უნდა შეჩერდეს, RLS/content/files რჩება.
