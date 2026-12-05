# რეალურად ნანახი telemetry და $0 ლიმიტები

2026-12-05, ავტორიზებული Vercel Dashboard:

- Team `bondosevasti-cybers-projects` — **Hobby**. Paid upgrade/trial/Plus არ ჩართულა.
- DocStream Speed Insights → Production/Desktop/Last 7 Days: **31 events**, RES **100**; routes `/watch_movie.html` 20 events / RES100, `/` 7 /100, `/series/[slug]` 4 /78. ეს რეალურად დაგროვილი, მცირე ზომის შერჩევაა; ცალკე LCP/CLS/INP/FCP/TTFB რიცხვები UI-ში `–` და Available in Plus-ია, ამიტომ მათ field შედეგებს არ ვაცხადებთ.
- Mobile: **No data was reported for the current selection / No events collected**. 0-ის placeholder RES ცუდ ხარისხის დადასტურებად არ ითვლება.
- Project Usage/Last30Days: Speed Insights **45 / 10,000**, Web Analytics **108 / 50,000**, Build Time **24m /100h**, Fast Data Transfer **88.56MB /100GB**, Functions **70 /1,000,000**. სხვადასხვა report-ს სხვადასხვა დროის/device filters აქვს.
- Team Usage იმავე Last30Days ფანჯარაში: Speed Insights **53 /10,000**, Web Analytics **249 /50,000**. Team-ში DocStream-ის მიღმა გამოყენებაც არსებობს; სხვა პროექტები არ შეცვლილა. დარჩენილი Speed Insights allowance snapshot-ით 9,947 events, თუმცა გამოყენება დროთა განმავლობაში იცვლება.
- [მიმდინარე ოფიციალური pricing](https://vercel.com/docs/speed-insights/limits-and-pricing): უფასო 10,000 events ბოლო მოძრავ 30 დღეში team-ზე საერთოა. ლიმიტისას collection ჩერდება, საიტი მუშაობას განაგრძობს; უფასო დონეზე overage არ ირიცხება. Plus ფასიანია და არ ჩართულა. ძველი „მხოლოდ ერთი free project“ შეზღუდვა მიმდინარე დოკუმენტაციაში ამ shared allowance-ითაა ჩანაცვლებული.
- Sampling **10%**, soft navigation და private-route exclusion შენარჩუნდა. Vercel Analytics ახლა იმავე DNT/GPC/URL-redaction წესს იყენებს. Existing Cloudflare beacon შენარჩუნებულია ერთი ინსტანციით; DNT/GPC-ზე არ იტვირთება და supported `spa:false` პირადი ბიბლიოთეკის navigation tracking-ს არ რთავს. უცნობი query/hash-იანი საწყისი ვიზიტიც Cloudflare-ში არ იზომება. [Cloudflare SPA option](https://developers.cloudflare.com/web-analytics/get-started/web-analytics-spa/).
- ერთ გვერდზე თითო collector script, განმეორებითი ინიციალიზაციის გარეშე. Desktop/mobile/TV fixture UI-ში ნახული ორი წყვილი script request არის **ორი ცალკე document navigation**, არა ერთ document-ში დუბლირება.
- Ad blockers-ს არ ვუვლით გვერდს; სტანდარტული provider endpoints უცვლელია. Proxy/alternate collector, paid resources ან ახალი account integration არ დამატებულა.

Supabase read-only size snapshot: database **16,266,931 bytes**, Storage **55,264,868 bytes**, nonce rows21, cron run rows14. [Free limits](https://supabase.com/pricing): DB500MB, files1GB, 50k MAU, egress5GB + cached5GB. მიმდინარე billing-period egress/MAU quota არ წაკითხულა, ამიტომ დარჩენილ egress-ს არ ვვარაუდობთ. Cron არსებული DB-ის pg_cron-ით მუშაობს (1 job/5min), paid Vercel Cron არ დამატებულა. Nonces 24h, cron history7d cleanup უკვე არსებულ SQL-შია; job duplication არ არის.
