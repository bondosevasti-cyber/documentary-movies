# Phase 11 Preview

- აპლიკაციის შემოწმებული commit: `22df0d4160e0b9dcbc54fdcfa252cbce7d9fe47c`.
- deployment: `dpl_FCxeu1mmLAohmLfae37itKv3PcRM`, **READY**, `target: null` (Preview).
- URL: https://documentary-movies-rlte662yl-bondosevasti-cybers-projects.vercel.app
- წყარო: CLI, არსებული პროექტი `documentary-movies`, ბრენჩი `audit/phase-1-baseline`. GitHub-ზე push, main merge და Production deploy არ შესრულებულა.
- Vercel SSO დაცვა და Preview `noindex` შენარჩუნებულია. სერვერზე Root Directory კვლავ `studio-prisma-web`, Node 24.x, Vite; გასწორდა მხოლოდ ძველი, იგნორირებული ლოკალური linkage cache.
- ავტორიზებული Vercel MCP fetch: `/`, `/robots.txt`, `/sitemap.xml`, `/series/love-death-robots/` — HTTP 200, `X-Robots-Tag: noindex`.
- `/api/rebuild` და `/api/indexnow` GET — HTTP 401.
- სრული `seo:verify:live` დაცულ Preview-ზე CLI-დან არ შესრულებულა: ცალკე ავტორიზაციის გარეშე deployment მიუწვდომელია; production SEO პოლიტიკის ზოგი შემოწმება Preview-ის განზრახ `Disallow: /`-თან შეუთავსებელია. ავტორიზებული MCP route checks არ არის სრული live verifier-ის ჩანაცვლება. ლოკალური HTML/schema/SEO verifier წარმატებულია.
- მშობელი ანგარიშის დამატება: ეს ფაილი შეიცავს მხოლოდ Preview-ის შედეგებს; აპლიკაციის კოდი ამ შედეგების ჩაწერისას არ შეცვლილა.

## დარჩენილი ერთიანი ხელით შესამოწმებელი სია

1. შედით Preview-ზე თქვენი არსებული Vercel ანგარიშით; გახსენით მთავარი გვერდი desktop/mobile-ზე, ყველა 9 hero, Discover პირდაპირ, ფილმი, მოკლე ვიდეო, სერიალის სეზონები და ეპიზოდები. შეამოწმეთ crossfade და hover/focus ეფექტები.
2. Rumble native Play-ით შეამოწმეთ რეალური სურათი/ხმა და დროის წინსვლა; `v7ecof0` წყაროს 410 ცალკე გადაამოწმეთ მფლობელის ანგარიშში. პულტით მხოლოდ პირველი API Play კვლავ პროვაიდერის შეზღუდვაა.
3. ფიზიკურ TV-ზე შეამოწმეთ Arrow/OK/Back, fullscreen და სეზონის/ეპიზოდის გადართვა. Chromium სიმულაცია რეალური TV არ არის.
4. `.image-optimization/review/review.html`-ში სრული ზომით შეადარეთ 12 PNG/WebP; დაამტკიცეთ ხარისხი და მხოლოდ ამის შემდეგ განიხილეთ ცალკე ატვირთვის/URL mapping-ის თანხმობა. მიმდინარე PNG-ები უცვლელია.
5. თუ საჭიროა Preview-ზე სრული ავტომატური live შემოწმება, გამოიყენეთ მხოლოდ უკვე არსებული, ნებადართული ავტორიზაციის მექანიზმი. protection არ გამორთოთ; ახალი bypass secret არ შექმნათ ამ დავალების ფარგლებში. ბრძანებაა `npm run seo:verify:live -- --url <Preview-origin>` და შედეგი უნდა განიმარტოს Preview-ის `noindex` პოლიტიკის გათვალისწინებით.
6. Production გამოშვებამდე დარჩენილია ფართო ისტორიული diff-ის დამოუკიდებელი მიმოხილვა, mobile LCP-ის უარესი სლაიდები და საჭიროების შემთხვევაში IndexNow-ის durable cross-instance dedup-ის ცალკე დამტკიცებული დიზაინი. Production-ზე გასვლა ამ ფაზით ნებადართული არ არის.

ბიუჯეტი: ახალი ფასიანი ფუნქცია/სერვისი არ გააქტიურებულა; გამოყენებულია არსებული პროექტის Preview. invoice/ბილინგის საბოლოო ამონაწერი ამ ტექნიკური შემოწმების ნაწილი არ არის.
