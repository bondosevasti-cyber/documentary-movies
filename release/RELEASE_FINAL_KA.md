> HMAC branch-ის შენიშვნა: ქვემოთ HTTP ავტორიზაციისა და scheduler-ის ძველი ინსტრუქციები ისტორიულია. ახალი უსაფრთხოების პროტოკოლი და დამტკიცების ეტაპები იხილეთ [HMAC_PUBLISHING_KA.md](HMAC_PUBLISHING_KA.md). Production კვლავ 5569c81-ზეა; HMAC migration და აქტივაცია ჯერ არ შესრულებულა.

# DocStream — საბოლოო გამოშვების ანგარიში

საწყისი commit: `6bfb11638a7fb382fa80ecb59da8d17720ee8722`. სამუშაო გაგრძელდა ამ ვერსიიდან. Production deployment, push, merge, production SQL და scheduler-ის აქტივაცია არ შესრულებულა. დამატებითი ხარჯი: **$0**.

## 1. სქემა და ერთადერთი მოქმედი webhook კონფიგურაცია

2026-12-05 ცოცხალი Supabase REST API-ის მხოლოდ წაკითხვის შემოწმება:

| ცხრილი | შედეგი | დაფარვა |
|---|---|---|
| `public.movies` | HTTP 200; `content_type`, `seasons` არსებობს | ფილმები, სერიალები და ჩაშენებული სეზონები/ეპიზოდები |
| `public.short_videos` | HTTP 200 | მოკლე ვიდეოები |
| `public.articles` | HTTP 200; `is_published` არსებობს | სტატიის გამოქვეყნება, შეცვლა, დამალვა, წაშლა |
| `public.series`, `public.episodes` | HTTP 404 / `PGRST205` | API-ის სქემაში არ არსებობს; მათზე webhook არ შექმნათ |
| `public.rebuild_queue` | HTTP 404 / `PGRST205` | ახალი მიგრაცია ჯერ გასაშვებია |

ეს ემთხვევა `src/data/catalog.ts`, `seo/generate.ts`, admin-ის შენახვის გზასა და `20261007090000_add_series.sql`-ს. ეპიზოდის დამატება/რედაქტირება არის `movies.seasons`-ის UPDATE და დაფარულია. პირდაპირი PostgreSQL კავშირი ამ გარემოდან ქსელურად მიუწვდომელი აღმოჩნდა; API-ის გარეთ დამალული ცხრილების არარსებობას არ ვაცხადებთ. წინასწარი SQL ინსპექცია მოცემულია `release/inspect-publishing.sql`-ში.

სავალდებულო ტრანზაქციული ტრიგერები ახალ მიგრაციაშია. HTTP webhooks მხოლოდ მუშაკს აღვიძებს; მათი დაკარგვა publication-ის დაკარგვას აღარ ნიშნავს. სამი Supabase Database Webhook შექმენით **მხოლოდ ახალი კოდის Production-ში შემოწმების შემდეგ და დამტკიცებით**:

| სახელი | Schema / Table | Events |
|---|---|---|
| `docstream-movies-rebuild` | `public.movies` | INSERT, UPDATE, DELETE |
| `docstream-videos-rebuild` | `public.short_videos` | INSERT, UPDATE, DELETE |
| `docstream-articles-rebuild` | `public.articles` | INSERT, UPDATE, DELETE |

ყველას ერთი HTTP კონფიგურაცია:

- Method: `POST`
- URL: `https://www.docstream.live/api/rebuild` — www აუცილებელია redirect-ის ასარიდებლად.
- Headers: `Content-Type: application/json`; `x-rebuild-secret: <REBUILD_SECRET>`.
- Timeout: `25000` ms, თუ UI/pg_net ვერსია იძლევა ამ მნიშვნელობას; უფრო მოკლე timeout-იც უსაფრთხოა, რადგან outbox დამოუკიდებელია.
- Supabase-ის ავტომატური payload დატოვეთ უცვლელი; browser-ის anon key, service-role key ან deploy hook აქ არ ჩასვათ.
- Endpoint-ის შემოწმება იყენებს **`x-rebuild-secret`**-ს, არა `Authorization: Bearer ...`-ს. Bearer service-role მხოლოდ server → Supabase კავშირში გამოიყენება.

Supabase-ის ფორმატის მაგალითი:

```json
{
  "type": "UPDATE",
  "schema": "public",
  "table": "movies",
  "record": {"id": "<existing-row-id>", "seasons": [{"number": 1, "episodes": [{"number": 2, "video_url": "<url>"}]}]},
  "old_record": {"id": "<existing-row-id>", "seasons": []}
}
```

INSERT-ზე `old_record: null`, DELETE-ზე `record: null`; `type` ზუსტად `INSERT`, `UPDATE` ან `DELETE`. ნამდვილი payload შეიცავს შესაბამის სრულ row-ს. მუშაკი row-ის შიგთავსს არც ლოგავს, არც პასუხში აბრუნებს. პასუხები: 202 = რიგში/აქტიური/cooldown ან hook მიღებულია; 200 + `reason: idle` = დასამუშავებელი ცვლილება არ არის; 401 = header; 403 = არ არის Production; 400 = არასწორი payload; 502/503 = შეცდომა, outbox შენარჩუნებულია. Drain-ისთვის გამოიყენეთ `POST /api/rebuild?drain=1` და იგივე header, body `{}`.

სერვერული წყაროს ფორმატი დადასტურებულია [Supabase Database Webhooks-ის დოკუმენტაციაში](https://supabase.com/docs/guides/database/webhooks).

## 2. გამძლეობა და კონკურენტულობა

წინა in-memory fallback გაუქმებულია. Serverless მეხსიერება იკარგება restart-ისას, სხვადასხვა instance-ს შორის არ ნაწილდება და ვერ უზრუნველყოფს არც გამძლეობას, არც ერთჯერად claim-ს. ახალ კოდში durable კონფიგურაციის გარეშე მოთხოვნა 503-ით იხურება.

- Content-ის ცვლილება და UUID revision-ის შეცვლა **ერთ DB ტრანზაქციაშია**. რიგის ჩავარდნისას content write-ც rollbackდება: წარმატებულად ჩაწერილი, მაგრამ დაუთვლელი publication აღარ რჩება. DB-ის მთლიანი გათიშვისას თავად write ვერ commitდება; ადრე commitებული pending მდგომარეობა აღდგენის შემდეგ რჩება.
- `SELECT ... FOR UPDATE`-ზე დაფუძნებული RPC ატომურად გასცემს lease-ს; შემთხვევითი UUID token და captured revision ინახება DB-ში. 8 დამოუკიდებელი DB კავშირიდან ზუსტად ერთმა მიიღო claim. ახალ event-ს შეუძლია revision შეცვალოს lease-ის წაშლის გარეშე.
- Lease: 30 წუთი; მოთხოვნის მცდელობებს შორის მინიმუმ 3600 წამი. თითო საათში მაქსიმუმ ერთი automatic hook call; ერთდღიან ფანჯარაში დაახლოებით 24, საზღვრებზე 25. მუდმივი ცვლილებისას გამოქვეყნებას შესაძლოა დასჭირდეს cooldown-ის დარჩენილი დრო + scheduler-ის 5 წუთი + build/deploy დრო.
- Pending **არ იშლება hook-ის წარმატებულ HTTP პასუხზე**. Build ჯერ revision-ს კითხულობს და შემდეგ ყველა ტიპის content-ს. წარმატებული build უშვებს მხოლოდ UUID-ს შემცველ `/rebuild-version.json`-ს. შემდეგი drain ამ ფაილს production დომენიდან კითხულობს და მხოლოდ შესაბამის revision-ს ადასტურებს.
- Build-ისას დამატებული ცვლილება pending რჩება. Crash, hook timeout, გაურკვეველი პასუხი, წარუმატებელი deployment და cooldown pending-ს არ შლის. Lease-ის ვადის გასვლისა და cooldown-ის შემდეგ ხდება ხელახალი ცდა; გარანტია არის განმეორებადი დამუშავება, არა ზუსტად ერთი deployment.
- `short_videos` ან `articles` წაკითხვის შეცდომა ახლა build-ს აჩერებს. არასრული sitemap აღარ გამოქვეყნდება წარმატებული ვერსიის სახელით.
- Counter-only `views`/`updated_at` UPDATE არ ქმნის publication revision-ს. HTTP webhook-ის გაღვიძება შეიძლება მაინც მოხდეს; idle/cooldown ახალ build-ს არ ქმნის.
- Live marker-ის განსხვავება ადრე დადასტურებული ვერსიისგან, მათ შორის rollback-ისას, ახალი დამუშავების საჭიროებას აფიქსირებს. განზრახ rollback-ის წინ scheduler და HTTP webhooks გააჩერეთ.

ქსელის/პროვაიდერის განუსაზღვრელი გათიშვა, წაშლილი queue ან Free პროექტის pause არ იძლევა დასრულების ვადის გარანტიას. Pending მდგომარეობა რჩება; აღდგენის შემდეგ მუშაკი აგრძელებს. Scheduler აუცილებელია — მხოლოდ webhook-ები trailing event-ის საბოლოო გამოქვეყნებას ვერ უზრუნველყოფს.

## 3. RLS და credentials

ახალ queue-ზე ჩართულია RLS; `PUBLIC`, `anon`, `authenticated` კარგავენ ყველა table privilege-ს და RPC EXECUTE-ს. არც permissive RLS policy რჩება. მხოლოდ service_role-ს აქვს საჭირო SELECT/INSERT/UPDATE და worker/build RPC EXECUTE. Enqueue trigger არის `SECURITY DEFINER` მკაცრი ცარიელი `search_path`-ით; RPC-ები — `SECURITY INVOKER`. არსებული content-table policies არ იცვლება.

ქსელიდან გამოთიშულ PostgreSQL 16-ში შემოწმდა რეალური SQL, `anon`/`authenticated` უფლებების არქონა, service_role-ის claim, rollback და კონკურენტულობა. Production-ზე ამ უფლებების არსებობას ჯერ ვერ ვადასტურებთ: მიგრაცია არ გაშვებულა. გაუშვით მხოლოდ წაკითხვის `release/inspect-publishing.sql` მიგრაციამდე და მის შემდეგ.

Vercel-ის env metadata შემოწმდა ღირებულებების გაშიფვრის გარეშე. ახალი rebuild credentials ჯერ არ არსებობდა. არსებული `DATABASE_URL` იყო `Production + Preview`; მისი scope შეიცვალა მხოლოდ **Production**-ზე. ეს deployment არ იწვევს და უკვე შექმნილი ძველი Preview artifacts-იდან credentials-ს უკან ვერ იწვევს: გამოშვების უსაფრთხოების შემოწმებისას გაითვალისწინეთ ძველი Preview-ების გამორთვა და credential rotation საჭიროების მიხედვით. იზოლირებული test DB-ის გარეშე Preview-ზე production database credential არ დააბრუნოთ.

Vercel → documentary-movies → Settings → Environment Variables:

| Variable | ზუსტი მნიშვნელობა / წყარო | Environment |
|---|---|---|
| `SUPABASE_URL` | `https://azrthnztbdenebqygcmp.supabase.co` | მხოლოდ Production |
| `SUPABASE_SERVICE_ROLE_KEY` | ამავე production Supabase პროექტის service_role secret | მხოლოდ Production, Sensitive |
| `REBUILD_SECRET` | ახალი კრიპტოგრაფიულად შემთხვევითი 32 byte მნიშვნელობა, მაგალითად `openssl rand -hex 32` | მხოლოდ Production, Sensitive |
| `DEPLOY_HOOK_URL` | ამ Vercel პროექტის production branch-ზე მიბმული Deploy Hook URL | მხოლოდ Production, Sensitive |
| `REBUILD_SITE_URL` | `https://www.docstream.live` | მხოლოდ Production |
| `SEO_SITE_URL` | `https://www.docstream.live` (სურვილისამებრ; ესვე default-ია) | Production |
| `DATABASE_URL` | არსებული production კავშირი; ამ Vite worker-ს არ სჭირდება | მხოლოდ Production |

არ დააყენოთ `VITE_`/`NEXT_PUBLIC_` prefix არც ერთ secret-ზე. `VERCEL_ENV=production` ავტომატურად მოდის Vercel-იდან — ხელით არ დააყენოთ. `ALLOW_PREVIEW_REBUILD`, `REBUILD_COOLDOWN_SECONDS`, `CRON_SECRET`, `SEO_ALLOW_EMPTY`, `SEO_FIXTURE_FILE` Production-ზე არ გამოიყენოთ; პირველი ორი ძველი override აღარ მოქმედებს. Preview/Development-ს production hook/key/secret არ მისცეთ. Browser-ის უკვე არსებული URL/anon config საჯაროა; `NEXT_PUBLIC_SUPABASE_ANON_KEY` service role არ არის.

## 4. $0 scheduler — ზუსტი ინსტრუქცია

Vercel Hobby-ზე cron არის მაქსიმუმ დღეში ერთხელ, საათის სიზუსტით; 5-წუთიანი Vercel Cron deployment-ზე არ დაიშვება. ამიტომ `vercel.json`-ში scheduler არ დამატებულა. გამოიყენება უკვე არსებულ Supabase DB-ში pg_cron + pg_net + Vault. ეს არ საჭიროებს Edge Function-ს, GitHub Actions-ს ან ახალ ფასიან სერვისს. [Vercel Cron-ის მიმდინარე შეზღუდვები](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Supabase scheduler/Vault-ის ოფიციალური მაგალითი](https://supabase.com/docs/guides/functions/schedule-functions).

**ეს ნაბიჯები production automation-ის აქტივაციაა და მოითხოვს ცალკე მკაფიო დამტკიცებას. ჯერ არ შესრულებულა.**

1. Supabase Dashboard → Database → Extensions: შეამოწმეთ/ჩართეთ `pg_cron`, `pg_net`; Vault ხელმისაწვდომი უნდა იყოს (`supabase_vault`).
2. Supabase Vault-ში დაამატეთ ზუსტად თითო secret: `docstream_rebuild_url` = `https://www.docstream.live/api/rebuild?drain=1`; `docstream_rebuild_secret` = ზუსტად Vercel Production-ის `REBUILD_SECRET`. Secret-ის ღირებულება SQL ფაილში, git-ში ან cron command-ში არ ჩასვათ.
3. იზოლირებულ რეალურ pg_net-ზე დადასტურდა `net.http_request_queue`-ის საწყისი საჯარო წვდომა. Setup script აუქმებს ამ კონკრეტული ცხრილის ყველა უფლებას `PUBLIC`/`anon`/`authenticated`-ისთვის, რადგან HTTP headers-ში worker secret ხვდება. შემდეგ ამოწმებს, რომ კლიენტის როლები ვერ კითხულობდეს Vault-სა და request queue-ს. Production-ზე წინასწარ შეამოწმეთ არსებული `net.http_post` დამხმარეები: client SECURITY INVOKER გამოძახებები უნდა გადაიტანოთ server wrapper-ში; Supabase Database Webhook-ის `supabase_functions.http_request` უნდა მუშაობდეს სანდო owner-ის SECURITY DEFINER კონტექსტით. სხვა extension tables-ის უფლებები არ იცვლება. Production endpoint-ისა და marker-ის შემოწმების შემდეგ SQL Editor-ში გაუშვით **მხოლოდ** `studio-prisma-web/seo/scheduler-setup.sql`. Schedule: `*/5 * * * *`, job: `docstream-publish-drain`. UTC/თბილისი განსხვავება ამ ინტერვალისთვის არაფერს ცვლის. განმეორებით გაშვება იმავე სახელის job-ს აახლებს.
4. წაიკითხეთ `cron.job`, `cron.job_run_details`, `net._http_response`. Cron-ის `succeeded` მხოლოდ HTTP მოთხოვნის რიგში ჩასმას ადასტურებს; HTTP status ცალკე შეამოწმეთ. Endpoint ყოველ ცდაზე საიტის live marker-ს ამოწმებს.
5. დროებითი შეჩერება: `select cron.unschedule('docstream-publish-drain');`. აღდგენა: იგივე setup script, მხოლოდ დამტკიცებით. Vault secrets დატოვეთ server-side.

30 დღეში არის დაახლოებით 8,640 invocation, 31 დღეში 8,928; რიგი ერთი row-ა, cron-ის მხოლოდ ამ job-ის 7 დღეზე ძველი ისტორია იწმინდება. pg_net-ის დროებითი რიგი თავად durable outbox არ არის და მისი დაკარგვაც შემდეგ tick-ზე აღდგება.

Free-tier შემოწმება 2026-12-05: Vercel Hobby — 1M function invocation/თვე, 4 CPU საათი, 360 GB-hour provisioned memory, 6,000 build წუთი/თვე, 100 deployment/დღე; სხვა პროექტებისა და ჩვეულებრივი traffic-ის მოხმარებაც ითვლება. საათობრივი rebuild ზღუდავს ავტომატურ deployment-ებს, მაგრამ build-minute/traffic quota მაინც უნდა აკონტროლოთ. Hobby-ის quota ამოწურვა ნიშნავს შეზღუდვას, არა ფასიან upgrade-ს. [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Vercel limits](https://vercel.com/docs/limits).

Supabase Free — 500 MB DB, 5 GB egress, 2 აქტიური პროექტი, inactivity-ის ერთი კვირის შემდეგ შესაძლო pause; Cron ჩვეულებრივი Postgres module-ია და ცალკე ფასიანი scheduler არ ემატება. Pause/outage-ისას Cron-იც გაჩერდება და pending აღდგენის შემდეგ დამუშავდება. [Supabase Free pricing](https://supabase.com/pricing), [Supabase Cron](https://supabase.com/docs/guides/cron). ზემოთ ჩამოთვლილი ლიმიტები არ ნიშნავს production account-ის დარჩენილი quota-ს ან გეგმის billing-ის აუდიტს. არ გაააქტიუროთ paid upgrade/overage მხოლოდ scheduler-ისთვის; უკვე ფასიან გეგმაზე $0 დამატებითი ხარჯი დამოკიდებულია დარჩენილ quota-სა და არსებული ხარჯვის ლიმიტზე.

## 5. CLS — გარეგნობის შენარჩუნება

Chrome 158.0.8127.88, production build-ის ლოკალური preview, ახალი browser context ყოველ ცდაზე, DPR=1; თითო viewport-ზე 3 ცდა, 35 წამი page load-ის შემდეგ. გამოყენებულია ცოცხალი საჯარო კატალოგის ერთი უცვლელი ასლი (16 movies / 42 short_videos / 7 articles), API-ზე 800ms დაყოვნება; სურათები/ფონტები რეალური URL-ებიდან, CPU throttling-ის გარეშე. TV არის Chrome viewport + `?tv=1`, არა ფიზიკური ტელევიზორი.

| Viewport | CLS მანამდე (3/3 ცდა) | CLS შემდეგ (3/3 ცდა) | 105-წამიანი სრული ციკლი შემდეგ |
|---|---:|---:|---:|
| Desktop 1440×900 | 0.110645 | 0.012780 | 0.092531 |
| Mobile 390×844 | 0.124298 | 0.017443 | 0.036006 |
| TV 1920×1080 | 0.064437 | 0.008472 | 0.050727 |

წინა `≈0.377` შედეგი პრაქტიკულად გამეორდა: desktop-ზე ყველა individual shift-ის ჯამი იყო **0.375707**, შესწორების შემდეგ **0.034319–0.038341**. Mobile-ზე ჯამი **0.367848 → 0.034885**; TV-ზე **0.160858–0.216822 → 0.016944–0.025416**. ჯამი და თანამედროვე CLS ერთ მაჩვენებლად არ უნდა ავურიოთ: მოქმედი CLS არის მაქსიმალური session window (მაქსიმუმ 5 წამი, shifts-ს შორის <1 წამი), არა მთელი ვიზიტის ჯამი. [მეტრიკის ოფიციალური განმარტება](https://web.dev/articles/cls).

წყაროს დაფიქსირებული მოძრაობა: `.os-hero-inner` desktop-ზე `y=254 → 394 → 254`; ახლად შექმნილი title PNG ერთი კადრით კარგავდა 140px სიმაღლეს. Intrinsic ზომების შენახვა ამ collapse-ს ასწორებს. სრული ციკლის დარჩენილი მაქსიმუმი 0.092531 განსხვავებული ტექსტების/დამალული სათაურების არსებულ სიმაღლეებს უკავშირდება; ერთნაირი მუდმივი copy-height დიზაინს შეცვლიდა და არ დამატებულა. სამივე ტესტირებულ ზომაზე მიზანი ≤0.1 მიღწეულია. ეს ლაბორატორიული შედეგია; production-ის field/p75 ჯერ არ გაზომილა.

შედეგების ციფრები ინახება `release/cls-results.json`-ში; გამეორების ხელსაწყოა `release/measure-cls.cjs`. გამოიყენეთ არსებული Playwright, `CLS_FIXTURE_FILE`-ში იგივე read-only snapshot, `CLS_BASE_URL`-ში ლოკალური production preview; default არის 3×35 წამი, სრული ციკლისთვის `CLS_RUNS=1 CLS_DURATION_MS=105000`. ახალი dependency არ დამატებულა.

ზომები/ფერები/spacing/სლაიდების დრო და transition უცვლელია. ახალი კოდი title image-ის ბუნებრივ width/height-ს წინასწარ კითხულობს და იგივე intrinsic ზომებს აწერს `<img>`-ს. პირველ decode-მდე copy დროებით დამალულია, რათა 0-height შუალედური მდგომარეობა არ გამოჩნდეს. Skeleton-ის hero იღებს რეალური hero-ის იმავე responsive სიმაღლეს. redesign არ გაკეთებულა.

## 6. რეგრესიის შედეგები

- `npm --prefix "studio-prisma-web" run lint` — PASS.
- `npm --prefix "studio-prisma-web" run seo:test` — PASS: ახალი/რედაქტირებული/დამალული/წაშლილი content, სტაბილური URL-ები, episode pages; ახალი production marker იკითხება content-მდე; ვიდეო/სტატიის outage build-ს აჩერებს; auth, environment isolation, active/cooldown, hook failure, outage და missing marker.
- `SEO_FIXTURE_FILE=<public-snapshot> SEO_NO_LIVE_LOCK=1 npm --prefix "studio-prisma-web" run build` და `npm --prefix "studio-prisma-web" run seo:verify` — PASS: 16 title, 89 episode, 42 video, 7 article; sitemap-ში 162 URL; 164/164 public გვერდზე analytics. არსებული საინფორმაციო warning: SPA index-ზე static h1 არ არის, React ქმნის; `tv.js` რჩება standalone script-ად.
- იზოლირებული PostgreSQL 16: მიგრაციის განმეორებითი გაშვება, RLS/grants, ეპიზოდის JSON ცვლილება, short-video/article მოვლენები, counter-only update, rollback, write failure, lease timeout, live/missing marker, rollback reconciliation — PASS. 8 დამოუკიდებელი კავშირი → ზუსტად ერთი claim.
- ქსელის გარეშე Supabase PostgreSQL 17.12.0.002 + რეალური pg_cron/pg_net/Vault: მიგრაცია და scheduler setup, განმეორებით ზუსტად ერთი 5-წუთიანი job, Vault-იდან სწორი header, cron command-ში secret-ის არქონა, საჯარო request-queue წვდომის გაუქმება — PASS. მხოლოდ ყალბი სატესტო secret; არცერთი production HTTP მოთხოვნა არ გაგზავნილა. ტესტის საწყისი Vault კონფიგურაციისა და pg_net permissions-ის პრობლემები იზოლირებულ გარემოში გასწორდა.
- Chrome production-preview UI: 7/7 carousel slide, intrinsic ზომები, save toggle, search/Escape, play URL/history — PASS desktop/mobile/TV; mobile swipe და TV remote ArrowRight focus — PASS. runtime page errors: 0. ყველა 35-წამიანი ცდისა და სრული 105-წამიანი ციკლის CLS ≤0.1.
- `git diff --check` — PASS. Production deployment/webhook delivery განზრახ არ გამოცდილა; ისინი დამტკიცებას ელოდება.

იზოლირებული SQL ტესტების harness: `studio-prisma-web/seo/fixtures/publishing-run.sh` (Postgres 16) და `scheduler-run.sh` (Supabase Postgres 17). გამოიყენეთ ერთჯერადი Docker კონტეინერი `--rm --network none --user postgres`, `/tmp` tmpfs; `/fixture`-ზე fixtures directory, `/migration.sql`-ზე ახალი migration და `/scheduler.sql`-ზე scheduler draft მხოლოდ read-only mount-ებით. Scheduler harness-ს სჭირდება `/tmp:rw,exec,mode=1777`, რადგან Vault მხოლოდ დროებით test key script-ს ასრულებს. Harness-ში ჩაშენებული key/secret მხოლოდ ამ offline ტესტისთვისაა და production-ში არ გამოიყენება.

## 7. Production-ის გაშვების პროცედურა — მხოლოდ დამტკიცების შემდეგ

დადასტურებული Vercel პროექტი: `documentary-movies`, ID `prj_OYUudY4IVLTJDyzlm55p7JiRbLhj`, team `team_zryBCLbjjNVGFT4YOpgD4NVB`; domain `www.docstream.live`. CLI inspect: Root Directory `studio-prisma-web`, Framework Vite, Build `npm run build`, Output `dist`, Install `npm install`, Node `24.x`. Root package-ის Next.js build არ გამოიყენოთ. Build კითხულობს repository-ის მშობელ დირექტორიაში legacy ფაილებს; არსებული “Include source files outside Root Directory” პარამეტრი ჩართული უნდა დარჩეს.

1. დაადასტურეთ საბოლოო commit და scope. აიღეთ ამჟამინდელი READY production deployment-ის ID rollback-ისთვის; დროებით გააჩერეთ არსებული გამოქვეყნების automation თუ არსებობს. აქ ახალი automation ჯერ არაა.
2. გაუშვით მხოლოდ წაკითხვის `release/inspect-publishing.sql`. შეადარეთ ცხრილები, episodes JSON, არსებული queue/policies/triggers. Production schema drift-ისას ჯერ განმარტეთ სხვაობა.
3. **მიგრაციის ცალკე დამტკიცებით** Supabase SQL Editor-ში გაუშვით repository root-ის `supabase/migrations/20261205000000_durable_publishing.sql` მთლიანად. იგი `BEGIN/COMMIT` ტრანზაქციაა; cron/HTTP webhook არ აქტიურდება. რიგი თავდაპირველად pending ხდება. არ გაუშვათ ძველი nested `studio-prisma-web/supabase/migrations/20261204000000_rebuild_queue.sql`; ის გაუქმებული draft-ია. არ გაუშვათ ბრმად `supabase db push` — root-ში სხვა ისტორიული მიგრაციებიცაა და remote history ჯერ არ შეგვიდარებია. CLI history თუ გამოიყენება, მხოლოდ შემოწმების შემდეგ დაარეგისტრირეთ ზუსტად ეს ვერსია `supabase migration repair --status applied 20261205000000 --linked`; repair SQL-ის გაშვებას არ ცვლის და სხვა ვერსიებს არ უნდა შეეხოს.
4. ისევ read-only ინსპექცია: queue RLS, grants, EXECUTE ACL და სამი `docstream_publish_outbox` trigger. Content-ის მიგრაციისგან განსხვავებული დამატებითი SQL არ გაუშვათ.
5. Vercel Settings → Git → Deploy Hooks: შექმენით hook **ამ პროექტის რეალურ production branch-ზე** (Git პარამეტრებში გადაამოწმეთ `main`). დააყენეთ ზემოთ მოცემული env-ები მხოლოდ Production-ზე. შექმნა/შენახვა hook-ს არ უნდა გამოიძახებდეს. credentials-ის ღირებულებები ანგარიშში ან git-ში არ გადაიტანოთ.
6. გაუშვით შეთანხმებული source commit-ის **production rebuild** Vercel-ში Git integration-ით. Push/merge/deploy თითოეული მხოლოდ თქვენი მკაფიო დამტკიცებით. Dashboard-ის Create Deployment/Redeploy-ზე აირჩიეთ ზუსტი commit; source ცვლილებებს ძველი commit-ის redeploy ვერ აიღებს. CLI ალტერნატივა, მხოლოდ repository root-დან და არსებული `.vercel` project link-ის გადამოწმებით: `npx vercel@65.11.0 deploy --prod` — ეს ატვირთავს ადგილობრივ source-ს და production build-ს გაუშვებს. `--prebuilt` არ გამოიყენოთ: local test fixture build-ს production marker არ აქვს.
7. დაელოდეთ READY-ს და custom domain-ზე გადაამოწმეთ ახალი build. `/rebuild-version.json` უნდა აბრუნებდეს მხოლოდ `{"revision":"<uuid>"}`-ს, `Cache-Control: no-store`-ით; key/hook/secret არ უნდა იყოს browser assets-ში. Service key-ით build revision-ის წაკითხვა წარმატებული უნდა იყოს.
8. ახალი endpoint-ის unauthenticated მოთხოვნა 401 უნდა იყოს. ავტორიზებული drain-ისთვის უსაფრთხო operator script-ში გამოიყენეთ `x-rebuild-secret` header; secret არ ჩასვათ URL-ში ან პირდაპირ shell history-ში. პირველი drain არსებული live marker-ის revision-ს დაადასტურებს; თუ შუალედში content შეიცვალა, შემდეგ build-ს დაგეგმავს.
9. მხოლოდ automation-ის დამტკიცების შემდეგ შექმენით სამი HTTP webhook და გაააქტიურეთ scheduler. Durable queue-ს დაგროვება ამ დრომდეც შეუძლია, მხოლოდ დამუშავება არ იმუშავებს.

## 8. Rollback

1. Automation-ის შეჩერების დამტკიცების შემდეგ გაუშვით `select cron.unschedule('docstream-publish-drain');` და Supabase UI-ში გათიშეთ სამი HTTP webhook. საჭიროებისას Deploy Hook წაშალეთ/შეცვალეთ, რათა pending ან გარე მოთხოვნამ ძველი branch არ ააწყოს.
2. Vercel Dashboard → Deployments → წინასწარ შენახული ძველი READY production deployment → Instant Rollback. უკვე აშენებული artifact გადაამისამართეთ, ძველი კოდი ახალი production env-ებით თავიდან არ ააწყოთ. ეს მოქმედებაც production ცვლილებაა და დამტკიცებას საჭიროებს.
3. Queue და ტრიგერები ჩვეულებრივ დატოვეთ: ახალი content durable pending-ად დარჩება მომავალი შესწორებისთვის. ძველ worker-ს ახალი რიგის მართვა არ მიანდოთ; scheduler/webhook გამორთული დარჩეს.
4. მხოლოდ თუ DB trigger თვითონ აფერხებს content writes-ს, ცალკე დამტკიცებით გაუშვით `release/rollback-publishing.sql`: ის მხოლოდ სამ enqueue trigger-ს შლის. არ შლის content-ს, queue-ს, revision-ებს ან columns-ს. ამ გამონაკლისის შემდეგ durable tracking შეჩერებულია; რედაქტირებები დროებით შეზღუდეთ და ხელახალ მიგრაციაზე initial pending გამოიყენეთ.
5. აღდგენისას ახალი მიგრაცია ხელახლა უსაფრთხოდ აყენებს ტრიგერებს და ახალ revision-ს; გამოაქვეყნეთ შესწორებული source და მხოლოდ ამის შემდეგ ჩართეთ automation.

## 9. გამოშვების შემდგომი checklist

- [ ] ზუსტი commit-ის production build არის READY; ძველი READY deployment ID შენახულია.
- [ ] Desktop 1440×900, mobile 390×844 და TV `?tv=1` 1920×1080: გარეგნობა, autoplay, pause, arrows, swipe, remote focus/Enter/Escape, play, save, search, sections მუშაობს.
- [ ] დომენზე `/rebuild-version.json`, sitemap, video-sitemap, film/series/episode/video/article URL-ები სწორია; draft/unpublish/delete ინდექსიდან ქრება.
- [ ] Marker UUID უდრის DB-ის `published_revision`-ს, როცა queue idle-ია; დაუმუშავებელი ცვლილებისას `pending=true` რჩება.
- [ ] Queue-ზე anon/authenticated table და RPC წვდომა აკრძალულია; ახალი service key/hook მხოლოდ Production scope-ზეა, browser bundle-ში არ ჩანს.
- [ ] ავტორიზაციის გარეშე endpoint 401; preview 403, როცა endpoint-ის auth კონფიგურირებულია; production secrets-ის გარეშე preview პრაქტიკულად 401-ით დაიხურება.
- [ ] Cron-ის SQL success-ს ახლავს HTTP 200/202; net timeout/5xx-ის შემდეგ pending არ გამქრალა. დაძველებული pending (`pending_since` > 2 საათი) გამოიკვლიეთ.
- [ ] მხოლოდ სპეციალურად დამტკიცებული content ცვლილებით შეამოწმეთ movie/short-video/article publish და movies.seasons episode edit; cooldown/მიმდინარე build-ისას ახალი revision pending რჩება. Production DB outage-ის ხელოვნურად გამოწვევა საჭირო არ არის.
- [ ] განმეორებითი CLS გაზომვა custom domain-ზე იგივე viewport-ებით; Lighthouse/field შედეგები ლოკალურ გაზომვას ცალკე შეადარეთ.
- [ ] Free quota, DB ზომა, egress, build წუთები და მიმდინარე billing/spend limit შემოწმებულია; ფასიანი სერვისი არ ჩართულა.
