# DocStream · ოპერაციული სახელმძღვანელო

[Production](https://www.docstream.live/) · [Vercel პროექტი](https://vercel.com/bondosevasti-cybers-projects/documentary-movies) · [Supabase პროექტი](https://supabase.com/dashboard/project/azrthnztbdenebqygcmp) · [GitHub](https://github.com/bondosevasti-cyber/documentary-movies)

მიმდინარე მდგომარეობა და ღია საკითხები იხილეთ [Phase 16-ის ანგარიშში](RESULTS_KA.md). ქვემოთ აღწერილი საგანგებო ცვლილებები გამოიყენეთ მხოლოდ შესაბამისი თანხმობით და სწორი Production პროექტის დადასტურების შემდეგ.

## კონტენტის გამოქვეყნება და SEO

1. შედით [DocStream Admin-ში](https://www.docstream.live/admin.html) არსებული უფლებამოსილი ანგარიშით. ფილმის, სერიალის და მისი სეზონებისა და ეპიზოდების, მოკლე ვიდეოს ან სტატიისთვის შეავსეთ შესაბამისი ჩანაწერი. მიუთითეთ რეალური სათაური, ქართული აღწერა, პოსტერი, გამოქვეყნების სტატუსი და არსებული წყაროს ოფიციალური embed. ქართული დუბლირება, ვიდეოს თარიღი და ხანგრძლივობა მხოლოდ დადასტურებული ინფორმაციის მიხედვით მიუთითეთ. დაუმთავრებელი სტატია დატოვეთ გამოუქვეყნებელი, ხოლო ეპიზოდს ვიდეოს გარეშე დაკვრის სტატუსი არ მიანიჭოთ.
2. შეინახეთ და გადაამოწმეთ შესაბამისი საჯარო გვერდი. კონტენტის ცვლილებას DB-ის outbox trigger ინახავს და ხელმოწერილი HTTP trigger აღვიძებს არსებულ worker-ს. `docstream-publish-drain` ყოველ 5 წუთში აგრძელებს რიგის დამუშავებას. deployment-ებს შორის მინიმუმ 3600 წამია. cooldown-ისას `pending=true` რიგში დარჩენილ ცვლილებას ნიშნავს.
3. Vercel Production build Supabase-დან იღებს კატალოგს და ვერსიას, შემდეგ ქმნის Vite-ის სტატიკურ HTML-ს, canonical/Open Graph/JSON-LD მეტამონაცემებს, sitemap-ებსა და რევიზიის ფაილებს. `rebuild-version.json`-ის რევიზია აჩვენებს, რომ განახლებული არტეფაქტი უკვე საჯარო დომენზეა. არსებული worker სწორედ ამ რევიზიას ადასტურებს `published_revision`-ში.
4. წარმატებული გამოქვეყნების შემდეგ შეამოწმეთ ახალი გვერდის HTTP 200, სათაური, პოსტერი, დაკვრა და შესაფერის sitemap-ში არსებული canonical მისამართი. Vercel-ში გადაამოწმეთ READY deployment, მოქმედი დომენის alias და Git SHA. ჩვეულებრივი კონტენტის ცვლილებისთვის გამოიყენეთ არსებული რიგი და დაელოდეთ შესაბამის ციკლს.

## რიგისა და IndexNow-ის ნახვა

Supabase SQL Editor-ში ყოველდღიური შემოწმება მხოლოდ ამ `SELECT` მოთხოვნებით შეიძლება.

```sql
select pending, revision, published_revision, last_trigger_at, lease_until, last_result
from public.rebuild_queue where id = 1;

select jobname, schedule, active
from cron.job where jobname = 'docstream-publish-drain';

select d.start_time, d.status
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname = 'docstream-publish-drain'
order by d.start_time desc limit 5;

select enabled, generation, lease_until, next_batch_at,
       (select count(*) from jsonb_object_keys(snapshot)) as page_count
from docstream_private.indexnow_control where id;

select path, pending, attempts, next_at, last_sent_at
from docstream_private.indexnow_queue
order by coalesce(last_sent_at, next_at) desc limit 20;
```

- [რევიზიის ფაილი](https://www.docstream.live/rebuild-version.json) და [IndexNow snapshot](https://www.docstream.live/indexnow-snapshot.json) უნდა ემთხვეოდეს DB-ის `published_revision`-ს მას შემდეგ, რაც worker build-ს დაადასტურებს. `pending=false` და ცარიელი rebuild lease ნიშნავს, რომ რიგში ახალი გამოქვეყნება აღარ ელოდება.
- Production-ის `INDEXNOW_AUTO=1` და DB-ის `enabled=true` ერთად აძლევს არსებულ scheduler-ს IndexNow-ის დამუშავების უფლებას. საწყისი snapshot მხოლოდ საწყის მდგომარეობას ინახავს. შემდეგი გამოქვეყნებული ვერსიებიდან გაგზავნაში ხვდება დამატებული და შეცვლილი საჯარო URL. გასული URL-ის გაგზავნას სჭირდება მისი ადრე გამოქვეყნებული არსებობა და მიმდინარე HTTP 410.
- ერთ დროს მაქსიმუმ ერთი worker ამუშავებს პარტიას, მაქსიმუმ 50 URL-ით. თითო URL-ზე მოქმედებს 6-საათიანი cooldown. გაურკვეველი HTTP პასუხის ან შეწყვეტილი lease-ის შემდეგ შესაძლებელია ხელახალი ცდა. ცარიელი რიგისას `indexNow=idle` ნორმალურია. `last_sent_at` ინახავს ჯერ კიდევ შენახული წარმატებული ჩანაწერის შედეგს. ძველი ჩანაწერები იწმინდება, ამიტომ ეს ცხრილი მუდმივი ისტორიის წყარო არ არის. დამატებით ნახეთ Bing Webmaster Tools-ის **IndexNow** ანგარიში. [IndexNow პროტოკოლი](https://www.indexnow.org/documentation) · [Bing ანგარიშის ინსტრუქცია](https://www.bing.com/webmasters/help/URL-Submission-62f2860b)
- ცალ-ცალკე აღრიცხეთ ტექნიკური ხელმისაწვდომობა, შეტყობინების HTTP პასუხი, crawler-ის ვიზიტი, ინდექსში მოხვედრა და საძიებო შედეგების პოზიცია. HTTP 200 ან 202 ნიშნავს შეტყობინების მიღებას. 202-ზე საკუთრების გასაღების დადასტურება შეიძლება ჯერ მიმდინარეობდეს. რეალური crawl და ინდექსაცია შესაბამის საძიებო სისტემაში გადაამოწმეთ.

## საძიებო სისტემების ხელით შემოწმება

Production sitemap-ები

- [გვერდები](https://www.docstream.live/sitemap.xml)
- [ვიდეოები](https://www.docstream.live/video-sitemap.xml)
- [სურათები](https://www.docstream.live/image-sitemap.xml)

URL Inspection-ის მცირე ნაკრები

- [მთავარი](https://www.docstream.live/)
- [ფილმი · Kiss the Ground](https://www.docstream.live/film/kiss-the-ground/)
- [სერიალი · Love, Death & Robots](https://www.docstream.live/series/love-death-robots/)
- [სეზონი 1](https://www.docstream.live/series/love-death-robots/season-1/)
- [ეპიზოდი 1](https://www.docstream.live/series/love-death-robots/season-1/episode-1/)
- [მოკლე ვიდეო](https://www.docstream.live/video/akhali-chipi-romelmats-qvelaferi-sheidzleba-shetsvalos/)
- [სტატიების კატალოგი](https://www.docstream.live/articles/)

1. **Google Search Console.** გახსენით არსებული `docstream.live` domain property ან `https://www.docstream.live/` URL-prefix property. **Sitemaps**-ში შეამოწმეთ სამივე მისამართი და დაამატეთ მხოლოდ გამოტოვებული. თითო ნიმუშზე გამოიყენეთ **URL Inspection → Test Live URL**, შეამოწმეთ crawl-ის დაშვება და canonical. არსებული ინდექსის მდგომარეობა და Google-ის არჩეული canonical ნახეთ იმავე ანგარიშის indexed ვერსიაში. ახალი ან არსებითად შეცვლილი მნიშვნელოვანი URL-ისთვის ერთხელ გამოიყენეთ **Request Indexing**. ვიდეოებისთვის ნახეთ **Video indexing**. [Search Console](https://search.google.com/search-console/about) · [Sitemaps](https://support.google.com/webmasters/answer/7451001) · [URL Inspection](https://support.google.com/webmasters/answer/9012289/) · [ხელახალი crawl](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
2. **Bing Webmaster Tools.** აირჩიეთ DocStream-ის უკვე დამოწმებული საიტი, **Sitemaps**-ში გადაამოწმეთ არსებული წარდგენები და გამოტოვებული Production sitemap-ები დაამატეთ. გამოიყენეთ **URL Inspection** და **IndexNow → View Complete Report** პირველი ბუნებრივი გაგზავნის შემდეგ. მიღებული URL-ის ხელით ხელახლა წარდგენა საჭირო არ არის. [Bing Webmaster Tools](https://www.bing.com/webmasters/) · [Bing IndexNow](https://www.bing.com/webmasters/help/URL-Submission-62f2860b)
3. **Brave Search.** მოძებნეთ `site:docstream.live` და რამდენიმე გვერდის ზუსტი სათაური. გადაამოწმეთ `robots.txt` და იმავე გვერდზე canonical. საჭიროების შემთხვევაში მნიშვნელოვანი ახალი საჯარო URL ერთხელ წარადგინეთ Brave-ის ოფიციალური ფორმით. Brave-ის crawl-ის წესები ცალკე წყაროშია. [Brave Search](https://search.brave.com/) · [Submit URL](https://search.brave.com/submit-url) · [Brave Search Crawler](https://search.brave.com/help/brave-search-crawler)
4. **სხვა IndexNow მონაწილეები.** სისტემა გზავნის ერთ მოთხოვნას საერთო `api.indexnow.org` endpoint-ზე. მონაწილეთა ოფიციალურ სიაში არიან Bing, Yandex, Seznam, Naver, Yep, Internet Archive და Amazonbot. ხელით იგივე URL მეორედ არ გაგზავნოთ სხვა endpoint-ზე. თუ შესაბამისი აუდიტორია გაქვთ და უკვე ფლობთ დამოწმებულ ანგარიშს, გამოიყენეთ Yandex Webmaster-ის ინდექსაციის და Naver Search Advisor-ის საიტის შემოწმების ანგარიშები. თითოეული საძიებო სისტემა დამოუკიდებლად იღებს ინდექსაციის გადაწყვეტილებას. [მონაწილეთა მიმდინარე სია](https://www.indexnow.org/searchengines.json) · [Yandex Webmaster](https://webmaster.yandex.com/) · [Naver Search Advisor](https://searchadvisor.naver.com/)
5. **Ahrefs Site Audit.** გამოიყენეთ მფლობელის უფასო დამოწმებული პროექტი, სასურველია არსებული Search Console property-დან იმპორტით. **Site Audit → Crawl settings**-ში დატოვეთ მცირე URL ნაკრები, გამორიცხეთ admin, API, Preview, `?play=` და სურათებისა და ვიდეოების რესურსების მასობრივი შემოწმება. გაუშვით მოთხოვნით და ნახეთ **Issues**, **Indexability**, **Canonical** და **Internal links**. სახარჯო კრედიტების არსებობა არ ცვლის Supabase/Vercel-ის ტრაფიკის კვოტას. [Ahrefs Site Audit](https://ahrefs.com/site-audit) · [უფასო კვოტა](https://help.ahrefs.com/en/articles/13002606-what-can-i-use-for-free-in-ahrefs)
6. **Google Rich Results Test.** აირჩიეთ **URL**, გამოცადეთ ერთი ეპიზოდი და ერთი ფილმი, შეადარეთ `VideoObject` და breadcrumb გვერდის რეალურ შინაარსს. მოძებნეთ შეცდომები და გაფრთხილებები. ეს ტესტი ადგენს მონაცემების ვალიდურობასა და მდიდარი შედეგისთვის ტექნიკურ შესაბამისობას. [Rich Results Test](https://search.google.com/test/rich-results)
7. **PageSpeed Insights.** ჩასვით ერთი canonical გვერდი, გახსენით **Mobile** და **Desktop**, ცალკე ჩაიწერეთ საველე და ლაბორატორიული LCP, INP და CLS. შეადარეთ ერთი და იგივე გვერდის თანაბარი პირობები. არასაკმარისი საველე მონაცემების შემთხვევაში ჩაიწერეთ ეს შეზღუდვა. ერთი წარმომადგენლობითი ტესტი გამოიყენეთ საჭიროებისას. [PageSpeed Insights](https://pagespeed.web.dev/) · [ანგარიშის ინტერპრეტაცია](https://developers.google.com/speed/docs/insights/v5/about)

## კვოტები და უსაფრთხოება

- [Supabase Usage](https://supabase.com/dashboard/org/nmfkqzvbrptgxnqxlqxq/usage)-ში აკონტროლეთ **Cached Egress**, **Egress**, **Storage Size** და **Database Size**. განსაკუთრებით შეადარეთ Cached Egress-ის მიმდინარე გამოყენება 5 GB-ს და შემდეგი პერიოდის დაწყებას. [Vercel Usage](https://vercel.com/bondosevasti-cybers-projects/~/usage)-ში გადაამოწმეთ მოძრავი 30 დღის **Fast Data Transfer**, **Fast Origin Transfer**, **Function Invocations**, CPU და Memory. კვოტასთან მიახლოებისას დასაწყისისთვის შეამცირეთ ხელით crawl-ები და განმეორებითი ტესტები.
- Vercel Hobby განკუთვნილია პირადი ან არაკომერციული გამოყენებისთვის. მფლობელმა პერიოდულად გადაამოწმოს შემოსავლის წყაროები, მესამე მხარის პლატფორმაზე მონეტიზაცია და ვიდეოების გავრცელების უფლებები. გამოყენებული ვიდეოები იტვირთება გარე ოფიციალური embed-იდან. [Vercel-ის პირობები](https://vercel.com/legal/terms) · [Supabase-ის პირობები](https://supabase.com/terms)
- პერიოდულად გადაამოწმეთ admin-ის `noindex` და ავტორიზაცია, RLS-ის ფუნქციური საზღვრები, Production-ზე შემოფარგლული სერვერული პარამეტრები და ანონიმურ `/api/rebuild` და `/api/indexnow` მოთხოვნებზე 401. View-counter-ის და უფლებების ჩაწერის ტესტები გამოიყენეთ იზოლირებულ გარემოში. საიდუმლოები შეინახეთ მხოლოდ Supabase Vault-ში და Vercel-ის სერვერულ გარემოში. Deploy Hook URL, ხელმოწერები და ტოკენები ლოგებიდან და ანგარიშებიდან გამორიცხეთ.

## ხარვეზი და დაბრუნება

1. გაჭიანურებული გამოქვეყნებისას ჩაიწერეთ DB რევიზია, ბოლო წარმატებული cron-ის დრო, `last_trigger_at`, `lease_until` და საჯარო marker. ჯერ გადაამოწმეთ 3600-წამიანი cooldown და მიმდინარე build-ის სტატუსი. წარუმატებელი deployment-ისთვის გახსენით **Deployments → Build Logs**. runtime შეცდომებზე გადაამოწმეთ მიმდინარე დროისა და `/api/rebuild` გზის ლოგები. Supabase-ში განასხვავეთ cron job-ის წარმატებით დაწყება და HTTP პასუხი. HTTP 503-ისას შეამოწმეთ, შენარჩუნებულია თუ არა outbox-ის `pending` მდგომარეობა. ორი scheduler-ის ან ხელით განმეორებითი deployment-ების დამატება თავიდან აიცილეთ.
2. მხოლოდ **IndexNow-ის ავარიული შეჩერებისთვის** გამოიყენეთ `update docstream_private.indexnow_control set enabled=false where id;`. IndexNow რიგი ინახება. მიეცით უკვე დაწყებულ პარტიას მაქსიმუმ 90-წამიანი lease-ის დასრულების დრო და გადაამოწმეთ სტატუსი. ჩვეულებრივი durable publishing ცალკე მუშაობს. ხელახალი ჩართვისას საჯარო არტეფაქტის generation და დადასტურებული რევიზია გადაამოწმეთ.
3. **აპლიკაციის rollback-ისთვის** Vercel **Deployments**-ში დააფიქსირეთ მიმდინარე alias და წინა READY deployment. Hobby-ზე ხელმისაწვდომია უშუალოდ წინა deployment-ზე დაბრუნება. ამ ანგარიშის დროს ის იყო `dpl_Go5S2q3aRobLvB2Ly75Vf3ppKjSs`. გამოიყენეთ **Instant Rollback**, შემდეგ გადაამოწმეთ დომენი, SHA და ორივე რევიზიის ფაილი. დაბრუნებული არტეფაქტი საკუთარ გარემოს ცვლილებებს ინარჩუნებს. ძველი IndexNow generation-ის შემთხვევაში გამოიყენეთ დამტკიცებული ახალი build, როცა გამოშვების აღდგენა დასაშვები გახდება. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)
4. **ორიგინალი PNG მითითებების აღსადგენად** გამოიყენეთ [Phase 14-ის ზუსტი rollback SQL](../phase12/title-webp-rollback.sql). მანამდე [შეადარეთ 12 მიმდინარე მითითება ასლს](../phase14/original-reference-backup.json), გადაამოწმეთ PNG-ები და შესაბამისი თანხმობა. SQL მხოლოდ მოცემულ ID-ებსა და WebP URL-ებს ადარებს. დაელოდეთ არსებულ scheduler-ს და გადაამოწმეთ ახალი გამოქვეყნებული რევიზია. Vercel alias rollback ბაზის URL-ებს ვერ აღადგენს.

## მიგრაციების ისტორია

ყოველი მიგრაციის წინ გადაამოწმეთ CLI-ის ვერსია, აშკარად მითითებული Production project ref, `migration list`-ის შედეგი და აპლიკაციის თავსებადობა. SQL Editor-იდან შესრულებულ მიგრაციას CLI-ის ჟურნალში ცალკე შეჯერება სჭირდება. `migration repair --status applied` მხოლოდ ისტორიას აღნიშნავს. ჯერ შეადარეთ ბაზის ობიექტები Git-ში მიმოხილულ SQL-ს, შემდეგ ჩაიწერეთ სრული ისტორია ცვლილებამდე და შემდეგ. არსებული შეუთავსებლობისას შეაჩერეთ ცვლილება და ცალ-ცალკე დაადგინეთ ისტორიული შესაბამისობა. [Supabase CLI migration repair](https://supabase.com/docs/reference/cli/supabase-migration-repair) · [მიგრაციების ისტორიის დოკუმენტაცია](https://supabase.com/docs/guides/deployment/database-migrations)
