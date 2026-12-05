# DocStream — HMAC durable publishing

საწყისი Production: `5569c81a9b952f9eda3b40aeb3575e88a0f1ee23`. ეს ცვლილება ცალკე branch-ზეა. ახალი Production migration, deployment, Vault secret, scheduler და webhook-ები ჯერ არ აქტიურდება. მიმდინარე ხუთი Sensitive Production ცვლადი უცვლელია. ახალი dependency და ფასიანი სერვისი არ დამატებულა.

## პროტოკოლი

საჯარო endpoint უცვლელია: `/api/rebuild`. მისამართის ორი დასაშვები ფორმაა `/api/rebuild` (მოვლენა) და `/api/rebuild?drain=1` (რიგის დამუშავება). ორივე იყენებს POST-ს. მეთოდი, path და query ხელმოწერაში შედის; query-ის სხვა ფორმები უარყოფილია. Production წარმოშობა SQL signer-ში ფიქსირებულია `https://www.docstream.live`-ზე. სხვადასხვა გარემო არასოდეს იყენებს ერთსა და იმავე key-ს.

HMAC-SHA256-ის გასაღებია არსებული `REBUILD_SECRET`; header/body/URL/log/pg_net queue-ში თვითონ key არ გადადის. Header-ები:

- `Content-Type: application/json`
- `x-docstream-timestamp`: Unix წამები, ზუსტად 10 ASCII ციფრი, საწყისი ნულის გარეშე.
- `x-docstream-nonce`: cryptographic random 16 ბაიტი, 32 lowercase hex სიმბოლო.
- `x-docstream-signature`: `v1=` + 64 lowercase hex სიმბოლო.

კანონიკური ტექსტი UTF-8-ში, LF-ით გამოყოფილი ექვსი ველით, ბოლო LF-ის გარეშე:

```text
DOCSTREAM-REBUILD-HMAC-SHA256-V1
<timestamp>
<nonce>
POST
<path-and-query>
<lowercase SHA256 of exact raw request body bytes>
```

პირველი ხუთი ველი მკაცრი ASCII გრამატიკით იზღუდება და LF-ს ვერ შეიცავს. JSON-ის ხელახალი სერიალიზაცია verifier-ში არ ხდება. SQL hash-ავს `convert_to(body::text,'UTF8')`-ს — იმავე ბაიტებს, რომელსაც pg_net აგზავნის. Vercel-ის ოფიციალური Web Handler კითხულობს raw stream-ს; JSON იპარსება მხოლოდ ხელმოწერის შემოწმების შემდეგ. შედარება `crypto.timingSafeEqual`-ით სრულდება.

ვადა: მაქსიმუმ 120 წამი წარსულში და 30 წამი მომავალში. Node და DB დამოუკიდებლად ამოწმებს დროს. საჭიროა სერვერების სინქრონული საათები. სხეული მაქსიმუმ 4096 ბაიტია; წაკითხვის ვადა 3 წამი. უცნობი encoding/content-type, ზედმეტი query, malformed header, ძველი `x-rebuild-secret`, შეცვლილი სხეული/მეთოდი/endpoint უარყოფილია.

Drain body: `{}`. მოვლენის body შეიცავს მხოლოდ `schema`, `table`, `type` ველებს, მაგალითად `{"schema":"public","table":"movies","type":"UPDATE"}`. სრული row, account/პერსონალური ინფორმაცია საჭირო არ არის და არ გადაიცემა. სამი ცხრილია `movies`, `short_videos`, `articles`; სერიალები და ეპიზოდები `movies.seasons` JSON-ში რჩება. UPDATE-only views/updated_at ცვლილება არც HTTP wake-ს ქმნის და არც გამოქვეყნების ციკლს.

## Durable replay და უფლებები

ახალი migration `20261205010000_rebuild_hmac.sql` ამატებს private nonce table-სა და primitives-ს. იგი არსებულ outbox-ს, cooldown-სა და lease-ს არ ცვლის და არც HTTP მოთხოვნას ასრულებს.

`docstream_private.rebuild_nonces`-ის PRIMARY KEY არის nonce. `public.docstream_claim_signed_rebuild` ერთი ტრანზაქციით ასრულებს nonce-ის INSERT ON CONFLICT-ს და არსებულ `docstream_claim_rebuild(...,3600)`-ს. კონკურენტული დამოუკიდებელი კავშირები ერთ nonce-ს ორჯერ ვერ გამოიყენებს. nonce ინახება 24 საათი; წაშლა მხოლოდ ხელმოწერის ვადაზე ბევრად გვიან ხდება. მიღებული nonce HTTP შეცდომის შემდეგ არ თავისუფლდება. DB/claim შეცდომისას მთლიანი ტრანზაქცია ბრუნდება და იგივე მოთხოვნა შეიძლება განმეორდეს.

RPC-ს მხოლოდ `service_role` ასრულებს და მხოლოდ API-ის HMAC verification-ის შემდეგ უნდა გამოიძახოს. nonce table-ზე პირდაპირი უფლება `service_role`-საც არ აქვს. RLS ჩართულია, policies არ არის. Signer-სა და Vault lookup-ს მხოლოდ trusted `postgres`/owner იყენებს; private schema/function EXECUTE გაუქმებულია PUBLIC/anon/authenticated/service_role როლებისთვის. საწყისი service-role-only RPC უცვლელია rollback-თან თავსებადობისთვის; service-role credentials კვლავ მხოლოდ trusted backend-ში უნდა იყოს.

Hosted pg_net-ის PUBLIC grants-ის გაუქმება postgres-ით შეუძლებელია. ამიტომ ძველი queue-confidentiality guard ჩანაცვლებულია რეალური Vault/signer/nonce ACL და RLS შემოწმებებით. რიგი განიხილება როგორც თავდამსხმელის მიერ წაკითხვადი და შესაცვლელი სივრცე. იქ მხოლოდ მოკლევადიანი, ერთჯერადი ხელმოწერაა: შეცვლა verification-ს ვერ გადის, განმეორება DB-ში იბლოკება. წაკითხული ვალიდური მოთხოვნის სწრაფმა გამმეორებელმა შეიძლება ზუსტად იმავე დაშვებული wake-ის შესრულება დაასწროს პირველს, მაგრამ ვერ შეცვლის ოპერაციას ან შექმნის დამატებით claim-ს. რიგის წაშლით/worker-ის შეფერხებით DoS სრულად ვერ აიკრძალება; durable outbox და ახალი cron nonce აღადგენს დამუშავებას. pg_net HTTP delivery durable queue-ად არ ითვლება.

მოთხოვნის სტატუსებია: 401 არასწორი/ვადაგასული ხელმოწერა; 409 უკვე გამოყენებული nonce; 400 არასწორი ხელმოწერილი payload; 413/415/408 body შეზღუდვა; 503 კონფიგურაციის/DB შეფერხება; 502 hook failure; 200 idle; 202 active/cooldown/claimed. Preview-ზე სწორი იზოლირებული ხელმოწერა 403-ს იღებს და DB/hook-მდე ვერ მიდის; bypass პარამეტრი არ არსებობს.

## დადასტურებული ლოკალური ტესტები

`npm --prefix studio-prisma-web run publishing:test:hmac` იყენებს უკვე არსებულ Supabase PostgreSQL 17.12.0.002 image-ს, Docker `--network none`-ს, დროებით DB-სა და მხოლოდ იზოლირებულ test key-ს. bootstrap role განსხვავდება ნამდვილი NOSUPERUSER postgres-ისგან; net ობიექტებს supabase_admin ფლობს და PUBLIC grants შენარჩუნებულია, როგორც hosted გარემოში. ძველი superuser fixture აღარ გამოიყენება.

- 16 იგივე nonce → 1 claim/mock hook, 15 replay rejection.
- 16 განსხვავებული nonce → 1 claim/mock hook, 15 active lease.
- ნამდვილი PostgreSQL pgcrypto + Vault + pg_net queue bytes ემთხვევა Node verifier-ს drain/webhook შემთხვევაში; key queue-ში არ არის.
- anon/authenticated/custom untrusted role ვერ კითხულობს Vault-ს, ვერ აწერს ხელს და ვერ იძახებს replay RPC-ს. service_role-ს signer/nonce storage-ზე პირდაპირი წვდომა არ აქვს.
- expired/future timestamp, nonce reuse სხვადასხვა timestamp-ით, DB outage და claim transaction error, hook failure, lease expiry, live revision acknowledgement და cooldown — PASS.
- სამივე ცხრილის და nested episode-ის trigger-ები, counter-only skip, rollback და duplicate activation — PASS.
- signer-ზე არასწორი grant-ის დამატება scheduler-ის guard-ს აჩერებს — PASS.
- Handler-ის unit ტესტები ამოწმებს malformed/duplicate header-ს, body/path/method tampering-ს, დროის ზუსტ საზღვრებს, oversized/invalid UTF-8 payload-ს, raw-secret rejection-ს და Preview isolation-ს.

დეტალები: `release/hmac-security-results.json`. Lint, არსებული SEO/publishing/Speed Insights ტესტები და Vite build/SEO verification წარმატებულია. frontend/player/TV/CLS/Analytics/Speed Insights ფაილები უცვლელია; JS/CSS build hashes იგივეა.

## შემდეგი Production ეტაპები — მხოლოდ ცალკე დამტკიცებით

1. წაიკითხეთ და დაამტკიცეთ მხოლოდ ახალი `supabase/migrations/20261205010000_rebuild_hmac.sql`. ძველი durable migration არ გაიმეოროთ და `supabase db push` არ გაუშვათ. გაშვება ტრანზაქციულია; schema/RPC permissions გადაამოწმეთ secret-ის წაკითხვის გარეშე.
2. დაამტკიცეთ შემოწმებული ახალი commit-ის fresh Production build. Preview artifact არ გადმოიტანოთ. ხუთივე არსებული Production ცვლადი რჩება უცვლელი. ავტომატიზაცია ჯერ გამორთული რჩება.
3. Vault UI-ში ხელით შექმენით `docstream_rebuild_secret` არსებული `REBUILD_SECRET` მნიშვნელობით (მინიმუმ 32 ბაიტი) და `docstream_rebuild_url` ზემოთ მოცემული ზუსტი drain URL-ით. key არ ჩასვათ ჩატში, SQL-ში, shell history-ში ან Git-ში. Vercel Sensitive მნიშვნელობა უკან არ იკითხება: საჭიროა თქვენი უსაფრთხოდ შენახული ორიგინალი. არ ხდება key rotation.
4. ცალკე გააქტიურეთ უფასო pg_cron (`pg_catalog`) და pg_net (`extensions`). PUBLIC queue grants არ წარმოადგენს საიდუმლოების შენახვის დაცვას.
5. დაამტკიცეთ/გაუშვით მხოლოდ `studio-prisma-web/seo/scheduler-setup.sql`: ერთი `docstream-publish-drain` job, `*/5 * * * *`, trusted postgres. Cron command შეიცავს მხოლოდ private function call-სა და 7-დღიანი log retention-ს. მის ქვემოთ service-role ან hook URL არ ინახება.
6. დაამტკიცეთ/გაუშვით `studio-prisma-web/seo/webhooks-setup.sql`: თითო `docstream_publish_http` trigger სამივე სწორ ცხრილზე. უკვე არსებული სხვა HTTP webhook-ისას script ჩერდება; დუბლირებას არ ქმნის. Dashboard-ში დამატებით unsigned/legacy HTTP webhook არ შექმნათ.
7. კონტროლირებული Production E2E მოითხოვს ცალკე შეთანხმებულ სცენარს: შესაძლებელია queue-only სატესტო revision-ის შექმნა, უცვლელი საჯარო კონტენტით, ერთი deployment-ისა და შემდგომი live revision confirmation-ის დადასტურებით. ეს არ ამოწმებს ახალი საჯარო row-ს შექმნას. რეალური row mutation ცალკე შეთანხმდება. შეამოწმეთ cron run, HTTP status, nonce replay, lease/cooldown და ახალი READY marker. HTTP enqueue success თავისთავად სრული შედეგი არ არის.

5 წუთი ნიშნავს 288 HTTP drain-ს/დღეში, დაახლოებით 8640-ს/30 დღეში. Deployment მხოლოდ pending ცვლილებისთვის და მინიმუმ 3600 წამის ინტერვალით სრულდება. მოქმედი უფასო კვოტები და ფაქტობრივი usage აქტივაციამდე კვლავ უნდა შემოწმდეს. არც paid add-on, არც ახალი hosting/database არ სჭირდება.

## შეჩერება და rollback

პირველად `cron.unschedule('docstream-publish-drain')`; შემდეგ გამორთეთ მხოლოდ სამი `docstream_publish_http` trigger. არასოდეს წაშალოთ `docstream_publish_outbox` ან durable queue. nonce table/RPC შეიძლება დარჩეს — საჯარო კონტენტს არ ეხება. ძველ Production-ზე rollback მხოლოდ დამტკიცებით; წინასწარ HTTP ავტომატიზაცია უნდა შეჩერდეს, რადგან ძველი handler HMAC-ს ვერ იღებს. Vault secret არ წაიშალოს/შეიცვალოს ნებართვის გარეშე.
