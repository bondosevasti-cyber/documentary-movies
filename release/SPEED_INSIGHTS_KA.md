# DocStream — Vercel Speed Insights

შემოწმების თარიღი: 2026-12-05. დამატებითი ხარჯი: **$0**. Production deployment, push, merge, billing ცვლილება, Plus add-on ან Pro trial არ შესრულებულა. ცვლილებები ლოკალურ working tree-შია; ახალი commit არ შექმნილა.

## არქიტექტურის შემოწმება

Vercel-ის არსებული პროექტია `documentary-movies` (`prj_OYUudY4IVLTJDyzlm55p7JiRbLhj`), გუნდი `bondosevasti-cybers-projects`. API-მ და CLI inspect-მა დაადასტურა:

| პარამეტრი | ფაქტობრივი კონფიგურაცია |
|---|---|
| Production framework | React 19 + Vite 6; Framework Preset: Vite |
| Root Directory | `studio-prisma-web` |
| Install / Build | `npm install` / `npm run build` |
| Output / Node | `dist` / `24.x` |
| Production branch | `main` |
| Routing | React კატალოგი იყენებს `history.pushState`/`popstate` და `?section=`-ს; detail/hub გვერდები სტატიკურია |
| SEO build | ფილმების, სერიალების, ეპიზოდების, ვიდეოებისა და სტატიების HTML გენერირდება `seo/generate.ts`-ით |

Repository root-ში არსებული Next.js ფაილები ფაქტობრივი production entrypoint არ არის. ამიტომ Next.js-ის `app/layout.tsx`-ში ინტეგრაციის დამატება ამ საიტს ვერ დაფარავდა.

## უფასო გეგმისა და კვოტის შემოწმება

Vercel API: `plan=hobby`, `status=active`, `trial=null`; dashboard-იც Hobby-ს აჩვენებს. ბოლო 30 დღის Usage dashboard-ში სამუშაოს დაწყებისას **Speed Insights Events = 0** იყო. Billing CLI-მ ამ Hobby ანგარიშისთვის cost data ვერ დააბრუნა; ეს ნულად არ ჩაგვითვლია — 0 event ცალკე dashboard-ით დადასტურდა.

გუნდის ხუთივე პროექტი შემოწმდა. `documentary-movies`, `docstreamer`, `guesthouse` და `cyron-dev`-ის Speed Insights metadata-ში `hasData=false` იყო; `cyron-dev`-ის ძველი ინტეგრაცია გამორთულია (`disabledAt` არსებობს). `project-fdr8g`-ს Speed Insights კონფიგურაცია არ ჰქონდა. სხვა პროექტის მიერ ბოლო 30 დღეში უფასო კვოტის მოხმარება არ დაფიქსირდა. მიმდინარე დოკუმენტაციით კვოტა გუნდზე საერთოა; ძველი „მხოლოდ ერთი პროექტი“ წესით არ გვიხელმძღვანელია.

[მოქმედი ოფიციალური პირობები](https://vercel.com/docs/speed-insights/limits-and-pricing):

- უფასო Speed Insights: **10,000 event ბოლო მოძრავ 30 დღეში**, გუნდზე საერთო; ცალკე project fee და event overage fee არ აქვს.
- ლიმიტზე შეგროვება ჩერდება მინიმუმ 14 დღით; pause გრძელდება, სანამ ბოლო 30 დღის მოხმარება უფასო ლიმიტის ნახევარზე მეტია. საიტი მუშაობას აგრძელებს.
- უფასო dashboard აჩვენებს **RES-ს**; LCP/CLS/INP/FCP/TTFB-ის ინდივიდუალური დეტალური ხედები **Speed Insights Plus**-შია. უფასო SDK-ის გაგზავნილ payload-ში ხუთივე მეტრიკა დადასტურდა; ეს არ ნიშნავს ხუთივე chart-ის უფასო გახსნას.
- Plus Pro-ზე არის $10/project/თვე და დამატებითი event usage; Hobby-ზე Plus-ს Pro upgrade სჭირდება. **არცერთი არ გააქტიურებულა.**

## ინტეგრაცია და კონფიდენციალურობა

გამოყენებულია ოფიციალური, ზუსტად დაფიქსირებული `@vercel/speed-insights@2.1.1` და Vite/standalone JavaScript-ისთვის განკუთვნილი `injectSpeedInsights()`. [ოფიციალური Quickstart](https://vercel.com/docs/speed-insights/quickstart), [SDK პარამეტრები](https://vercel.com/docs/speed-insights/package).

ერთი საერთო `/speed-insights-init.js` ემატება build-ისას ყველა საჯარო HTML-ს, React shell-ის ჩათვლით. ამ build-ში დაფარულია **165 საჯარო HTML გვერდი**; 2 admin გვერდი გამორიცხულია. მომავალში გენერირებული HTML-იც იმავე პასით იფარება. შემთხვევით ორჯერ გაშვებულ build pass-ს მეორე tag არ ემატება; browser-ში global guard და თავად SDK-ის script guard განმეორებით collector-ს არ ქმნის.

- Bootstrap და collector იტვირთება `defer`-ით, არ ცვლის DOM-ის ვიზუალურ ნაწილს და დამატებით React runtime-ს არ საჭიროებს.
- `sampleRate: 0.1`, `softNavs: true`, `debug: false`. Sampling-ის supported პარამეტრი კოდშია; ხარჯის/კვოტის შემცირების გარანტია კონკრეტული traffic-ის გარეშე არ გამოითვლება. Events არ უდრის visits-ს: ერთ ვიზიტს რამდენიმე მეტრიკა და soft navigation შეიძლება ჰქონდეს.
- `pushState`, `replaceState`, `popstate` სინქრონიზაციას უწევს უსაფრთხო route label-ს. Native history arguments/state/return value შენარჩუნებულია. Chromium-ში soft-navigation FCP რეალურად დაფიქსირდა. Soft-navigation მეტრიკები browser-ის მხარდაჭერაზეა დამოკიდებული; TTFB ახალი დოკუმენტის metric-ია და soft navigation-ზე არ იგზავნება.
- გამორიცხულია admin/API/internal/auth/account/settings/private/draft/preview namespaces, 404 და `noindex` გვერდები. Watchlist/History სექციები არ იზომება. კერძო ბიბლიოთეკიდან საჯარო სექციაში გადასვლამ ინიციალიზაცია შეიძლება პირველად მაშინ გაუშვას.
- DNT/GPC opt-out-ისას collector საერთოდ არ იტვირთება; `beforeSend` ამოწმებს privacy მდგომარეობას გაგზავნის დროსაც.
- URL-ის query, fragment, credentials, ID, slug და საძიებო ტექსტი არ იგზავნება. ცნობილ detail routes-ს აქვს `[slug]`/episode template; უცნობი მომავალი საჯარო path გადადის `/[public-page]/` ჯგუფში. ამიტომ ახალი საჯარო გვერდები იზომება მათი თავისუფალი path-ის გაგზავნის გარეშე.
- SDK-ის მიმდინარე payload შეიცავს metric ID/type/value/navigationType-ს, ზოგ შემთხვევაში სტატიკურ DOM selector attribution-ს; form values, search text, email ან user profile ამ ინტეგრაციას არ ემატება. მომავალ public გვერდებზე DOM id/class-ებში პირადი მონაცემები არ ჩასვათ. `beforeSend`-ის ოფიციალური API selector attribution-ის რედაქტირებას არ გვთავაზობს.
- გამოყენებულია ჩვეულებრივი `/_vercel/speed-insights/script.js` და `/vitals` endpoints; content blocker-ის მოსატყუებელი proxy, alternate collector ან retry bypass არ დამატებულა.
- არსებული Vercel Web Analytics და Cloudflare Analytics შენარჩუნებულია. ახალი privacy ფილტრი Speed Insights-ს ეხება; სხვა არსებული ანალიტიკის პოლიტიკა ამ ცვლილებით არ გადაწერილა.

Bootstrap: **3911 bytes** (gzip **1871 bytes**); შემოწმებული Vercel collector: 20,277 bytes (gzip 7,271). Collector-ის ზომა Vercel-ის განახლებებით შეიძლება შეიცვალოს. ახალი env variable, secret, cookie identifier, server endpoint, CSP გამონაკლისი ან ფასიანი სერვისი არ დამატებულა.

## შეცვლილი ფაილები

ყველა ქვემოთ ჩამოთვლილი app path არის `studio-prisma-web/`-ში:

| ფაილი | ცვლილება |
|---|---|
| `package.json`, `package-lock.json` | ოფიციალური SDK 2.1.1; ახალ unit test-ს ასრულებს არსებული `seo:test` |
| `seo/plugin.ts` | SEO/არსებული analytics-ის შემდეგ საერთო Speed Insights build pass |
| `seo/speed-insights.ts` | bootstrap bundle, საჯარო HTML დაფარვა და idempotence |
| `src/telemetry/speed-insights.ts` | ერთჯერადი SDK init, 10% sampling, navigation და runtime privacy gate |
| `src/telemetry/privacy.ts` | საერთო private-route გამორიცხვა, URL normalization, DNT/GPC |
| `seo/test-speed-insights.mjs` | public/future coverage, private/noindex, idempotence, privacy ტესტები |
| `seo/test-speed-insights-browser.mjs` | რეალური collector-ის browser regression |

Repository root-ის `release/SPEED_INSIGHTS_KA.md` არის ეს ანგარიში; `release/speed-insights-test-results.json` შეიცავს შემოკლებულ browser შედეგებს. ძველი `node_modules/.package-lock.json` ცვლილება და `screenshots/` უკვე არსებობდა და ამ სამუშაოს ნაწილად არ შეცვლილა.

## lint/build/ავტომატური ტესტები

- `npm --prefix "studio-prisma-web" run lint` — PASS.
- `npm --prefix "studio-prisma-web" run seo:test` — PASS: არსებული SEO/URL/draft/delete/episode/rebuild ტესტები და ახალი privacy/coverage/idempotence ტესტები.
- Build საჯარო კატალოგის უცვლელი read-only fixture-ით — PASS: 16 title, 89 episode, 42 video, 7 article. Production credentials ამ ლოკალურ build-ს არ გამოუყენებია.
- `npm --prefix "studio-prisma-web" run seo:verify` — PASS: 162 sitemap URL; არსებული Vercel Analytics 164/164 public static გვერდზეა; SPA კვლავ runtime Analytics-ს იყენებს.
- `git diff --check` — PASS. ძველი informational warnings: SPA index-ის h1 React-ში იქმნება; standalone `tv.js` არ bundleდება module-ად. ამ ინტეგრაციით ახალი build error არ დამატებულა.

## desktop/mobile და რეალური collector-ის ტესტი

Chrome 158, 1440×900 და 390×844. გამოყენებულია Vercel-ის საჯარო endpoint-იდან წაკითხული რეალური collector script, არა ჩვენი გამოგონილი metric implementation. POST payload-ები ლოკალურად დაიჭირა regression harness-მა და Production-ში არ გადაუგზავნია.

ორივე viewport-ზე დადასტურდა **FCP, TTFB, LCP, CLS, INP** PerformanceEntries-დან. ერთ დოკუმენტზე ერთი collector; bootstrap-ის დამატებით ორჯერ შესრულებისას მეორე init არ მოხდა. იდენტური metric event-ები არ გამეორდა. რამდენიმე განსხვავებული batch ნორმალური ქცევაა და დუბლირებას არ ნიშნავს. Query token/email მაგალითი, fragment და search text payload-ში არ აღმოჩნდა. Public/private SPA გადასვლები და native history state შემოწმდა. DNT, GPC, admin, internal, content blocker და sampling exclusion შემთხვევებში telemetry POST არ გავიდა. Runtime page errors: 0.

ტესტის შეზღუდვა: headless Chrome tab-ს მუდმივად visible-ად ტოვებდა. ამიტომ **მხოლოდ test harness-ში** მოხდა hidden lifecycle-ის სიმულაცია final web-vitals-ის გასაგზავნად, opt-in sample-ის არჩევა და collector-ის automation filter-ისთვის ჩვეულებრივი browser UA/flag გამოყენება. Metric მნიშვნელობები არ ჩამოგვიყალიბებია ხელით. Shipping code-ში დარჩა 10% sampling, ნორმალური lifecycle და vendor bot filtering. თავსებადობა შემოწმდა Chrome-ის desktop/mobile viewport-ებში; ფიზიკურ ტელეფონზე და Safari/Firefox-ში ცალკე მიღება არ გაზომილა.

## დაცული Preview და მიღების ტესტი

[დაცული საბოლოო Preview](https://documentary-movies-ma629l0eh-bondosevasti-cybers-projects.vercel.app/about.html)

საბოლოო deployment: **dpl_ANj58j4kWgEhBKPfiBYiSEYgRn8D**, READY, Production target არ აქვს; Vercel Authentication ჩართულია. ავტორიზაციის გარეშე მოთხოვნა გადადის `vercel.com/sso-api`-ზე — protection არ მოხსნილა. Preview-ში DOM-ით დადასტურდა ერთი SDK 2.1.1 collector, `defer`, `sampleRate=0.1`, `framework=vite` და უსაფრთხო route label; საჯარო გვერდებს შორის ნავიგაცია მუშაობს.

დაცულ Preview intake-ს ოფიციალური `vercel curl`-ით გადაეცა ლოკალურ browser-ში რეალურად გაზომილი, გაწმენდილი ხუთი metric; პასუხი იყო **HTTP 200**. Payload-ში localhost-ის სატესტო URL-ები შენარჩუნდა — ისინი Preview-ის რეალურ field measurement-ად არ გაგვისაღებია. ეს ადასტურებს outbound payload-სა და დაცული intake-ის HTTP მიღებას. Dashboard-ში ინდექსირება ჯერ **არ დადასტურდა** (`hasData=false` დარჩა შემოწმების მომენტში); HTTP 200 თავისთავად RES-ის გამოჩენას არ გვაძლევს გარანტიად. Browser sampling, bot filtering და ingestion დაყოვნება რეალური visit-ების გამოჩენაზე მოქმედებს.

ორი Preview build გამოყენებულია არსებულ Hobby გეგმაზე. ფასიანი პარამეტრი, Plus, trial, public bypass setting ან production alias არ შეცვლილა. Preview გარემო production rebuild credentials-ს არ იღებს; production hook არ გამოძახებულა.

## საჭირო dashboard ნაბიჯები

1. გახსენით პროექტის **Speed Insights**. ამ ანგარიშში free Get Started უკვე ხელმისაწვდომია; დამატებითი ფასიანი activation არ არის საჭირო. გამოიყენეთ SDK-ის დამატება → deploy → visit ინსტრუქცია. **Upgrade / Plus / Pro trial არ ჩართოთ.**
2. Preview-ის შემოწმებისას აირჩიეთ **Preview**, Production გამოშვების შემდეგ — **Production**. Desktop/Mobile ფილტრებიც ცალკეა.
3. რეალური, opt-out-ის გარეშე, sampled browser visit-ის შემდეგ გაიარეთ საჯარო გვერდები და დაელოდეთ ingestion-ს. ყველა ვიზიტი 10% sampling-ში არ მოხვდება. Privacy setting ან content blocker არ გადალახოთ მონაცემის გამოსაჩენად.
4. Usage-ში აკონტროლეთ გუნდის rolling 30-day Speed Insights Events. უფასო ლიმიტის ამოწურვისას შეგროვების pause მიიღეთ; ამ სამუშაოს ფარგლებში billing upgrade/overage არ გამოიყენოთ.
5. მოსალოდნელი უფასო შედეგია RES. ხუთივე ინდივიდუალური metric-ის დეტალური dashboard მოთხოვნა $0 ფარგლებში ვერ დაკმაყოფილდება მიმდინარე Plus პირობების გამო.

## Production deployment-ის ინსტრუქცია — მხოლოდ ცალკე დამტკიცების შემდეგ

1. გადახედეთ ცვლილებებს და დააფიქსირეთ შეთანხმებულ commit-ში. Push/merge მხოლოდ თქვენი დამტკიცებით.
2. გადაამოწმეთ ზემოთ ჩამოთვლილი Vercel project/root/build პარამეტრები და მხოლოდ Production-ზე scoped credentials. ამ ინტეგრაციას საკუთარი secret/env არ სჭირდება.
3. წინა გამოშვების durable publishing-ის წინაპირობები ძალაში რჩება: Production build-ს სჭირდება დამტკიცებული `20261205000000_durable_publishing.sql` და შესაბამისი `SUPABASE_*` server credentials. ეს მიგრაცია და production credentials ამ სამუშაოში არ გაშვებულა/არ დამატებულა; დეტალებია `release/RELEASE_FINAL_KA.md`-ში. Production build-ის fail-closed შემოწმება არ მოხსნილა.
4. დამტკიცების შემდეგ repository root-დან, არსებული `.vercel` project link-ის გადამოწმებით: `npx vercel@65.11.0 deploy --prod --non-interactive`, ან შეთანხმებული commit-ის production Git deployment. Root Next.js build არ გამოიყენოთ. Fixture build-ის `--prebuilt` ან Preview-ის პირდაპირ promotion არ გამოიყენოთ — Production გარემოში ახალი build არის საჭირო.
5. READY-ის შემდეგ საჯარო გვერდზე გადაამოწმეთ ერთი `/speed-insights-init.js` და ერთი collector, `sampleRate=0.1`; admin/noindex/DNT/GPC შემთხვევაში collector არ უნდა დაიტვირთოს. შეამოწმეთ უსაფრთხო metric URL-ები და duplicate init-ის არქონა.
6. Speed Insights → Production-ში მოიცადეთ რეალური sampled ვიზიტები. ინდექსირების არქონა ჯერ request status-ით, sampling-ით, privacy gate-ითა და content blocker-ით გამოიკვლიეთ; ფასიანი activation პრობლემის ავტომატურ გადაწყვეტად არ გამოიყენოთ.

დიზაინის, layout-ის, player-ის, existing analytics-ის, SEO content-ის, RLS-ის, webhook-ისა და deployment protection-ის ფუნქციური ცვლილება ამ ინტეგრაციაში არ გაკეთებულა.
