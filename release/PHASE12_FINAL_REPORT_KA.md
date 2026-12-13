# Phase 12 — DocStream-ის აუდიტი და ლოკალური შესწორებები

ქვემოთ მოცემულია Phase 12-ის თავდაპირველი მდგომარეობა. მიმდინარე Production გამოშვება და WebP გადართვა აღწერილია [Phase 14-ის ანგარიშში](phase14/RESULTS_KA.md).

2026-12-11 · `audit/phase-1-baseline`. Production-ზე მუშაობს Phase 11-ის `22df0d4`, READY deployment `dpl_BMz7mhFxMcAEVoUVLchPUJ9ihQxr`. GitHub main არის მისი წინაპარი `08e6974`. სტატუსის დაწვრილებით მტკიცებულება და ხელით შესასრულებელი ნაბიჯები წერია ბმულებში.

| სფერო | დადასტურებული შედეგი |
|---|---|
| Production SEO | 172/172 sitemap URL HTML 200; video 67, image 65; robots სამივეს უთითებს. შემოწმდა canonical, Open Graph, manifest და მისი 3 ხატულა |
| მომხმარებლის ფუნქციები | Live მობილური ნავიგაცია, TV კლასი და სერიალის სეზონის გადართვა მუშაობს. ფილმის, მოკლე ვიდეოს, გაზიარების, ეპიზოდის, ანიმაციებისა და admin-ის ტესტები Chromium-შია. ფიზიკური TV და live admin ჩაწერა არ შემოწმებულა |
| რეალური დაკვრა | ორი წარმომადგენლობითი embed-ის HTTP პასუხი 200, მაგრამ დაკვრის დრო 0-ზე დარჩა. Rumble `v7ecof0` ორ metadata მოთხოვნაზე კვლავ 410, ბრაუზერის APIRequest-ზე 403. მიზეზი მფლობელის ჩანაწერების გარეშე უცნობია |
| Analytics / Speed Insights | საჯარო სკრიპტები 200, გამეორებული bootstrap ნიმუშებში არ დაფიქსირებულა, admin noindex და telemetry გამორიცხულია. საველე მონაცემების მიღება არ დადასტურებულა |
| Publishing | rebuild marker 200, rebuild და IndexNow ანონიმური GET 401. მოქმედი DB რიგის lease/cron შემოწმებას Supabase connector-ის უფლებები არ ეყო. isolated HMAC DB ტესტები წარმატებულია |
| IndexNow | ლოკალური, გამორთული მიგრაცია, ატომური claim, მუდმივი რიგი, დადასტურება, cooldown/backoff და ვადიანი lease. 12 ერთდროულ worker-დან ზუსტად ერთმა მიიღო პარტია. ავტომატური გაგზავნა ამჟამინდელ აპლიკაციის გზაზე არ არის მიბმული; დამოუკიდებელი გარე გაგზავნა არ დადასტურებულა |
| უსაფრთხოება | admin-ის ვიდეოების სიისა და კატეგორიის ტექსტი DOM-ის ტექსტურ კვანძებში გადატანილია; გარე ბმულები HTTP(S)-ით შემოიფარგლა. არსებული auth/RLS არ შეცვლილა. ასევე გასწორდა Analytics build-ის მიერ არასტანდარტული output directory-ის გამოყენება |

[Production მტკიცებულება](phase12/PRODUCTION_EVIDENCE_KA.md) · [IndexNow მიგრაცია და rollback](phase12/INDEXNOW_KA.md)

## წარმადობა

მობილურზე აქტიური hero-სთვის build ქმნის content-hash სახელით იმავე origin-ის ვარიანტს. სადაც WebP ტრანსკოდირება მინიმუმ 15%-ს ზოგავს, გამოიყენება მცირე ასლი. სხვა შემთხვევაში მობილური build ინახავს წყაროს ზუსტ ბაიტებს, რაც Storage-თან გარე კავშირს ხსნის. დესკტოპი წყაროს ჩვეულებრივი მისამართიდან იღებს. აქტიურ სლაიდს viewport-ის შესაბამისი preload აქვს. CSS და crossfade/zoom ეფექტები იგივეა.

| ტესტი | Phase 11 მედიანა / მაქსიმუმი | Phase 12 მედიანა / მაქსიმუმი |
|---|---:|---:|
| მობილური, 9-ვე hero ცალ-ცალკე | 2.332 / 4.344 წმ | 2.256 / 4.296 წმ, 7/9 <2.5 წმ |
| მობილური Lighthouse, 3 გაშვება | 2.575 / 5.075 წმ | 1.978 / 1.982 წმ |
| Desktop Lighthouse, 3 გაშვება | 0.294 / 0.373 წმ | 0.261 / 0.363 წმ |

მობილურის Performance 98/98/98, desktop 100/100/100, accessibility ყველა გაშვებაში 100. წინა და ახალი გაზომვები ლაბორატორიულია. Lighthouse-ის სამ წყვილში მთავარი hero-ს არჩეული ასლი და bundle იგივეა, რაც საბოლოო build-ში. ორი ნელი სლაიდის რესურსი 105 და 128 KB-მდეა და throttling-ში გადმოწერის დასრულებას 3.26 და 4.23 წამი დასჭირდა. ყველა სლაიდის მიზანი მიღწეული არ არის. Lighthouse-ის Best Practices 96-ში ჩანს ლოკალური Cloudflare RUM CORS და ლოკალური endpoint-ის შეცდომები. Production-ის მოკლე ბრაუზერულ ტესტში იგივე CORS შეტყობინება არ დაფიქსირდა.

არსებული title WebP-ების ლოკალურად გამოყენებისას მედიანა 2.260 წმ, მაქსიმუმი 4.296 წმ იყო. სათაურების ზომის ეკონომია რჩება, ხოლო ამ ტესტში LCP-ის შემაფერხებელი იყო hero ფონები. [WebP projection](phase12/hero-title-webp-projection.json)

[ყველა hero და რესურსის დროები](phase12/hero-mobile.json) · [Lighthouse-ის 6 გაშვება](phase12/lighthouse.json)

## ისტორიული მიმოხილვა და მზადყოფნა

GitHub-იდან ახლად წამოღებულ main-თან შედარებაში Phase 11-მდე/ჩათვლით 339 გზა იყო: 147 release არტეფაქტი, 71 ძველი node_modules-ის წაშლა, 44 runtime, 26 artwork, 25 გადადგმული root აპის გზა, 18 SEO/tooling და 8 SQL/DB გზა. ყველა გზა აღრიცხულია [სრულ ინვენტარში](phase12/historical-diff.csv). მიმოხილვა მოიცავდა runtime ცვლილებებს, SEO-ს გენერატორს, build/dependency-ს, admin-ს, player/TV-ს, auth-სა და migration-ებს. ძველი Next/Astro root და vendored dependencies აღარ მონაწილეობენ Vercel-ის Vite build-ში. scope-ით შემოწმებულ ცვლილებულ ტექსტურ ფაილებში JWT-ის ნაპოვნი მნიშვნელობები მხოლოდ `anon` როლისაა. კერძო გასაღების, service JWT-ისა და Deploy Hook URL-ის ნიმუში არ დაფიქსირდა. ისტორიული ბინარული screenshot-ები ინვენტარშია და მათი ვიზუალური შინაარსის სრული აუდიტი არ ჩატარებულა. ჰოსტინგის რამდენიმე შემოწმება live access-ის შეზღუდვით დარჩა.

Production build, TypeScript, SEO/schema, იზოლირებული HMAC, IndexNow HTTP და DB concurrency, catalog/storage/auth/social regression და Playwright-ის 17/17 ტესტი წარმატებულია. არსებული HMAC fixture ავარიას, replay-ს, ვადიან lease-სა და 3600-წამიან cooldown-ს ფარავს. ახალი IndexNow სქემა არ ცვლის არსებულ outbox-ს. upstream-მიღებისა და ბაზის დადასტურების შუაში ავარიისას retry შესაძლებელია, ამიტომ ქსელის დონეზე აბსოლუტური exactly-once არ ცხადდება. ძველი URL-ის გაქრობისას მხოლოდ მკაფიო HTTP 410 იგზავნება. 404 შეიძლება private გვერდსაც ფარავდეს და სპეციალური tombstone-ის გარეშე რიგიდან იხსნება.

12 WebP ასლი ისევ ლოკალურია. ზუსტი ფაილები და URL-ები, ატვირთვა, ხელახლა გადამოწმება და შებრუნებული SQL წერია [WebP გეგმაში](phase12/WEBP_KA.md). GitHub fast-forward, Deploy Hook-ის სამიზნის შემოწმება, უსაფრთხო release/rollback, Google Search Console და Bing Webmaster Tools წერია [გამოშვების ინსტრუქციაში](phase12/RELEASE_KA.md).

Phase 12-ის Preview არ შექმნილა, რადგან საკითხები ლოკალურ ფიქსტურებსა და უკვე გამოქვეყნებული Phase 11-ის მხოლოდ წაკითხვით შემოწმებაში გაიტესტა. Production, GitHub main, Storage, DB, DNS ან hosting settings არ შეცვლილა. `docstreamer.online`-ს არ შევხებივარ. დამატებითი ფასიანი რესურსი არ გამოყენებულა. **დამატებითი ხარჯი $0**.
