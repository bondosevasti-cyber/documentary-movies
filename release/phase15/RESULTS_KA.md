# DocStream · Phase 15 IndexNow

2026 წლის 11 დეკემბერი, თბილისის დროით.

## მიგრაცია და უსაფრთხოება

Production პროექტზე `azrthnztbdenebqygcmp` ტრანზაქციულად შესრულდა [მხოლოდ IndexNow მიგრაცია](../../supabase/migrations/20261211010000_durable_indexnow.sql). Supabase MCP-ს ამ პროექტზე მიგრაციის უფლება არ ჰქონდა, ამიტომ არსებული ადმინისტრაციული სესიიდან SQL Editor გამოვიყენეთ. ცხრილები და RPC-ები ადგილზეა. ორივე Production RPC-ის სხეულის ჰეში დამტკიცებულ SQL-ს დაემთხვა. Supabase CLI-ის მიგრაციების ისტორიაში `20261211010000` ავტომატურად არ ჩაწერილა. მომდევნო `db push`-მდე მონიშნეთ უკვე შესრულებული მიგრაცია `supabase migration repair 20261211010000 --status applied --remote=azrthnztbdenebqygcmp` და გადაამოწმეთ `supabase migration list --remote=azrthnztbdenebqygcmp`. [Supabase-ის მიგრაციების ისტორია](https://supabase.com/docs/guides/deployment/database-migrations)

ორივე ცხრილზე ჩართულია RLS. `anon`, `authenticated` და `service_role` ცხრილებზე პირდაპირ ვერ კითხულობენ და ვერ წერენ. ორი RPC-ის გამოძახება მხოლოდ სერვერულ `service_role`-ს შეუძლია. ორივე ფუნქციას ცარიელი `search_path` აქვს. იზოლირებულ PostgreSQL ტესტში 12 პარალელური worker-იდან ერთმა მიიღო პარტია. ტესტმა გაიარა განმეორებითი ხელმოწერის უარყოფა, ვადაგასული lease-ის აღდგენა, ძველი lease-ით დადასტურების აკრძალვა, წარუმატებელი პარტიის ხელახალი ცდა და 6-საათიანი URL cooldown. აპლიკაციის ტესტებმა გაიარა HMAC, Production/Preview იზოლაცია, HTTP 429-ის შემდეგ აღდგენა, მოქმედი რევიზიის შემოწმება და მხოლოდ აშკარად წაშლილი HTTP 410 გვერდების გაგზავნა.

## არსებული ინფრასტრუქტურა

- GitHub `main` და საწყისი READY Production Deployment `dpl_Go5S2q3aRobLvB2Ly75Vf3ppKjSs` ერთ SHA-ზეა `80b5ffec700afe8ea063b5144c5261d0061b9fe8`. იგივე deployment არის rollback-ის სამიზნე.
- აქტიურია ერთი `docstream-publish-drain` job, `*/5 * * * *`, სამი ხელმოწერილი HTTP trigger და სამი არსებული outbox trigger. დადასტურებული რევიზიაა `4b3cc295-7843-4858-ab80-e85ce3b3fbf5`.
- საჯარო ownership ფაილი canonical დომენის root-ზე აბრუნებს HTTP 200-ს, `text/plain`-ს და ზუსტ გასაღებს. snapshot-ის 172 URL ზუსტად ემთხვევა sitemap-ს. `/api/indexnow` და `/api/rebuild` ანონიმურად HTTP 401-ს აბრუნებს. [IndexNow პროტოკოლი](https://www.indexnow.org/documentation)
- Phase 14-ის HTTP 503-ის პასუხში დადასტურდა `publishing unavailable; database outbox retained`. იმ დროის Vercel runtime მოთხოვნამ შესაბამისი დეტალი არ დააბრუნა. რიგი შემდგომ გამოქვეყნდა და lease გათავისუფლდა. 503-ის ზუსტი მიზეზი უცნობია.

## აქტივაცია და რეალური scheduler

- `INDEXNOW_AUTO=1` დაემატა მხოლოდ Production-ს. Vercel-მა შექმნა ერთი ახალი READY Production Deployment `dpl_HaQwDCdCUtu1Yi3viWTreKk1f1WK` იმავე `main` SHA-დან. მიმდინარე დომენის marker და snapshot დადასტურებულ DB რევიზიას ემთხვევა. ახალი snapshot generation არის `1796994220607`. ანონიმური `/api/indexnow` POST-ზე და `/api/rebuild` GET-ზე შემოწმდა HTTP 401, მთავარ გვერდზე HTTP 200.
- თბილისის დროით 17:05-ისა და 17:10-ის ორივე ბუნებრივ scheduler ციკლზე არსებული ხელმოწერილი `/api/rebuild` გამოეხმაურა HTTP 200 და `indexNow=idle`. პირველმა ციკლმა 172 საჯარო URL-ის საწყისი snapshot ჩაიწერა, მეორემ იგივე generation დატოვა. ორივე ციკლზე IndexNow რიგში იყო 0 ჩანაწერი, 0 მომლოდინე და 0 გაგზავნილი. ორივე lease თავისუფალი იყო. კონტენტი დასატესტად არ შეცვლილა. პირველი რეალური გაგზავნა ბუნებრივ გამოქვეყნებას ელოდება. [შემოწმების ჩანაწერი](verification.json)

## უფასო კვოტა

| რესურსი | გამოყენება / ლიმიტი | დარჩენილი |
|---|---:|---:|
| Supabase Storage | 0.816 / 1 GB | 0.184 GB |
| Supabase Egress | 0.238 / 5 GB | 4.762 GB |
| Supabase Cached Egress | 4.416 / 5 GB | 0.584 GB |
| Supabase Database Size | 0.033 / 0.5 GB | 0.467 GB |
| Vercel Fast Data Transfer | 791.43 MB / 100 GB | დაახლოებით 99.21 GB |
| Vercel Fast Origin Transfer | 8.02 MB / 10 GB | დაახლოებით 9.99 GB |
| Vercel Function Invocations | 3.2 ათასი / 1 მილიონი | დაახლოებით 996.8 ათასი |
| Vercel Active CPU | 4 წთ 43 წმ / 4 სთ | 3 სთ 55 წთ 17 წმ |
| Vercel Provisioned Memory | 1.2 / 360 GB-სთ | 358.8 GB-სთ |

Supabase Free-ის მიმდინარე პერიოდი 26 ნოემბრიდან 26 დეკემბრამდეა. Vercel Hobby-ს მოძრავი 30-დღიანი ფანჯარა აქვს. ჩვეულებრივ ციკლში არსებულ ფუნქციას ემატება ერთი დაახლოებით 20.5 KB snapshot და ერთი მცირე RPC. ყოველ 5 წუთზე ეს არის დაახლოებით 177 MB snapshot 30 დღეში, შეკუმშვამდე. პარტიისას ემატება ერთი snapshot-ის გადამოწმება და მაქსიმუმ 50 URL-ის გაგზავნა. შეფასება არ მოიცავს საძიებო სისტემების შემდგომ crawl-ს. დამატებითი scheduler, ფასიანი რესურსი ან გამოწერა არ დამატებულა. **დამატებითი ხარჯი $0.** [Supabase კვოტები](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Vercel Hobby კვოტები](https://vercel.com/docs/plans/hobby)

## შეჩერება და საძიებო სისტემები

ავარიულად გამორთეთ მხოლოდ IndexNow შეერთებულ Production ბაზაზე `update docstream_private.indexnow_control set enabled=false where id;`. რიგი შეინახება. დაელოდეთ მაქსიმუმ 90-წამიან lease-ს და შეამოწმეთ `indexnow_control.lease_until`. გარემოს ცვლილების უკან დასაბრუნებლად წაშალეთ მხოლოდ Vercel-ის Production `INDEXNOW_AUTO` და გამოიყენეთ წინა READY deployment, თუ საჭიროა მყისიერი დაბრუნება. არსებული კონტენტის გამოქვეყნების scheduler და რიგი ადგილზე დატოვეთ. [დეტალური ინსტრუქცია](../phase12/INDEXNOW_KA.md)

Google Search Console-ში გახსენით DocStream-ის არსებული property, გადაამოწმეთ **Sitemaps** და მნიშვნელოვანი მისამართებისთვის გამოიყენეთ **URL Inspection → Test Live URL**. Bing Webmaster Tools-ში აირჩიეთ იგივე property და **IndexNow**-ში გადაამოწმეთ პირველი ბუნებრივი ცვლილების მიღება. ხელით ხელახლა გაგზავნას მოერიდეთ, თუ რიგმა URL უკვე მიიღო. შეტყობინების მიღება crawl-ს ან ინდექსაციას არ ადასტურებს. [Google URL Inspection](https://support.google.com/webmasters/answer/9012289/) · [Bing IndexNow](https://www.bing.com/indexnow)
