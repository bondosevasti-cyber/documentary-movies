# საბოლოო release — ფაქტობრივი შუალედური შედეგები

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

Protected Preview, authenticated hosted photo upload, fresh Production build და signed automation E2E ჯერ არ არის დასრულებული; ამ დოკუმენტში წარმატებად არ ითვლება. Preview fixture key Production-ისგან იზოლირებულია.

Supabase advisor-ის pre-existing mutable-search-path warnings 4 ძველ ფუნქციაზე რჩება. Public view-counter definer RPC-ები განზრახ საჯაროა; is_admin მხოლოდ საკუთარი UID-ის boolean-ს აბრუნებს. Nonce/queue RLS-ს client policy განზრახ არ აქვს. Leaked-password protection არ ჩაგვირთავს ფასიანი შესაძლებლობის დასაშვებად მიჩნევის გარეშე.

ავტომატურმა უსაფრთხოების შემოწმებამ უარყო rollback-ით დაგეგმილი ფართო Production DML ტესტი შესაძლო trigger-side effects-ის გამო; ის არ შესრულებულა. გამოყენებულია იზოლირებული fixture და read-only Production inspection.

Rollback reference: `dpl_2ssdBe3vGNh1AsxANAt6WRJ6sjbN` (`5569c81`); automation rollback-მდე უნდა შეჩერდეს, RLS/content/files რჩება.
