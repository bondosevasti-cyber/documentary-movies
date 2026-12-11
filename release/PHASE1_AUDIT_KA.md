# Phase 1 — საწყისი აუდიტი და უსაფრთხოების ბაზისი (DocStream)

- **თარიღი:** 2026-12-11
- **ბრენჩი:** `audit/phase-1-baseline` (შექმნილია `feature/advanced-seo-optimization`-დან)
- **საიტი:** https://www.docstream.live/
- **სტატუსი:** Phase 1 დასრულებულია. კოდის ცვლილება ამ ფაზაში **არ გაკეთებულა** — მხოლოდ აუდიტი და დოკუმენტაცია.
- **შეზღუდვები დაცულია:** production ბაზა, ჰოსტინგი, DNS და სეკრეტები არ შეხებია. `docstreamer.online` არ შეხებია. ხარჯი $0.

---

## 1. რა შემოწმდა

| არეალი | მეთოდი |
|---|---|
| რეპოზიტორი და არქიტექტურა | `git ls-files`, `read_files`, `code_search` |
| ტექნიკური SEO და ინდექსაცია | ცოცხალი `curl` + ლოკალური `dist/` ანალიზი |
| Sitemap-ები და robots | ცოცხალი HTTP |
| სტრუქტურირებული მონაცემები | JSON-LD პარსინგი 172 გვერდზე (`npm run seo:verify`) |
| მეტამონაცემები და canonical | **172 გვერდი** ავტომატურად შემოწმებული |
| წარმადობა | Lighthouse (მობილური + დესკტოპი, Chrome headless) |
| ხელმისაწვდომობა | Lighthouse a11y + კოდის შემოწმება |
| უსაფრთხოება და გამოქვეყნება | HTTP პასუხები, `api/rebuild.js`, `seo/plugin.ts` |
| Smart TV | `tv.js`, `tv.css` კოდის წაკითხვა |

---

## 2. არქიტექტურის რუკა

```
/                                  ძველი სტატიკური გვერდები (admin.html, watch_*.html, style.css…)
/scripts/generate-brand-assets.mjs ბრენდის, favicon-ის და OG სურათების გენერატორი
/supabase/                         migrations, edge functions (send-push, tmdb-movie-lookup)
/studio-prisma-web/                მთავარი აპი (Vercel root)
   index.html                      SPA shell
   src/                            React 19 + Vite 6 (კატალოგი, hero, რელსები, TOP 10, TV)
   seo/generate.ts                 SEO გენერატორი (≈2000 სტრიქონი)
   seo/home-render.tsx             მთავარი გვერდის SSR prerender
   seo/plugin.ts                   ბილდის შემდეგ: გენერაცია + Analytics + Speed Insights
   seo/verify.mjs                  ავტომატური SEO რეგრესიის ტესტები
   seo/test-*.mjs                  fixture ტესტები (SEO, HMAC, rebuild, speed, social)
   api/rebuild.js                  ხელმოწერილი (HMAC) rebuild endpoint
   api/legacy.js                   ძველი URL-ების სერვერის მხარეს რენდერი
   server/rebuild-auth.js          ხელმოწერის ვერიფიკაცია
   vercel.json                     headers, rewrites, function limits
```

**მონაცემები:** ბილდის დროს `seo/generate.ts` კითხულობს Supabase REST-ს
(`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`). ბრაუზერი კითხულობს იმავე ბაზას
მხოლოდ anon გასაღებით `supabase-config.js`-იდან.
`DATABASE_URL` (Prisma pooler) ამჟამად არასწორი პაროლია — ბილდს არ სჭირდება.

**გამოქვეყნების ჯაჭვი (მოქმედი):**
DB trigger → ხელმოწერილი webhook → `/api/rebuild` (HMAC, 401 უგონოდ) →
`docstream_claim_signed_rebuild` RPC (durable outbox + lease + cooldown, replay დაცვა) →
Vercel Deploy Hook → ბილდი → `/rebuild-version.json` (revision UUID).
ცარიელი ბილდი მკაცრად ვარდება (`SEO_ALLOW_EMPTY` არ არის ნებადართული production-ზე).

**მოთამაშე და Smart TV:** ვიდეო Rumble embed-ით; `tv.js` არის ES5, ინექციას აკეთებს
მხოლოდ TV რეჟიმში, კლავიატურის დამუშავებას ამაგრებს მხოლოდ იმ რეჟიმის სიცოცხლეში.

---

## 3. დადასტურებული ბაზისი (ჩემი გაზომვები)

### 3.1 ინდექსაცია და robots

| შემოწმება | შედეგი | შენიშვნა |
|---|---|---|
| `robots.txt` | 200, სწორი | `Disallow: /admin.html`, `/admin_articles.html`, `/api/`, `/rebuild-version.json`; 3 sitemap |
| `sitemap.xml` | 200, **172 `<loc>`** | 12 film, 103 series (89 episode), 42 video, 7 article, 4 hub, 4 static |
| `video-sitemap.xml` | 200, **67 ჩანაწერი** | — |
| `image-sitemap.xml` | 200, **172 ჩანაწერი**, `<image:title>` აქვს | — |
| `lastmod` sitemap-ში | მხოლოდ 7 ჩანაწერზე | დანარჩენზე არ არის |
| `<meta name="robots">` | index,follow ძირითად გვერდებზე | `/documents.html`-ზე **არ არის** |
| `X-Robots-Tag` | admin: `noindex, nofollow` | HTML-ზე არ არის (სწორია) |
| `hreflang` | არ არის | ერთენოვანი საიტი — ნორმაა |
| 404 | Vercel-ის ტექსტური `NOT_FOUND` | **საკუთარი 404 გვერდი არ არსებობს** |

### 3.2 HTTP სტატუსები (ცოცხალი)

| URL | სტატუსი |
|---|---|
| `/`, `/films/`, `/series/`, `/videos/`, `/articles/` | 200 |
| `/about.html`, `/privacy.html`, `/terms.html`, `/documents.html` | 200 |
| `/film/<slug>/`, `/series/<slug>/season-N/episode-N/` | 200 |
| `/admin.html` | 200 + `no-store`, `noindex` |
| `/api/rebuild` (ავტორიზაციის გარეშე) | **401** |
| `/rebuild-version.json` | 200 + `no-store`, `noindex` |
| `/watch_movie.html` (id-ის გარეშე) | **404** (rewrite მხოლოდ `?id=`-ზე მუშაობს) |
| `/llms.txt` | **404** |

### 3.3 მეტამონაცემები (ლოკალური `dist/`, 172 გვერდი)

- ერთი `<title>` ყველგან, **გამეორებული სათაური 0**.
- `canonical` აბსოლუტურია და ემთხვევა sitemap URL-ს ყველა გვერდზე.
- `description` აკლია 1 ფაილს (noindex/დამხმარე), **გამეორებული აღწერა 0**.
- `<html lang="ka">` ყველგან; JSON-LD ვალიდურია ყველგან.

### 3.4 სტრუქტურირებული მონაცემები

| გვერდის ტიპი | `@type` |
|---|---|
| მთავარი | Organization, WebSite |
| `/films/`, `/videos/`, `/articles/` | Organization, WebSite, BreadcrumbList, CollectionPage, ItemList, ListItem, ImageObject |
| ფილმი | Organization, WebSite, BreadcrumbList, WebPage, **Movie** |
| ეპიზოდი | Organization, WebSite, BreadcrumbList, WebPage, **TVEpisode** |
| სტატია | Organization, WebSite, BreadcrumbList, WebPage, **Article** |
| `/documents.html` | **JSON-LD არ აქვს** |

### 3.5 სემანტიკა და ხელმისაწვდომობა

- ერთი `<h1>` ყველა გვერდზე; ცარიელი H1 არ არის.
- `<img>` alt-ის გარეშე: **0** (172 გვერდი).
- ბმული სახელის გარეშე: **0**.
- გატეხილი შიდა ბმული: **0**.
- Lighthouse Accessibility: **100** (მობილური და დესკტოპი, ლოკალური ბილდი).

### 3.6 წარმადობა (Lighthouse, Chrome headless)

| მეტრიკა | მობილური (ცოცხალი) | მობილური (ლოკალური) | დესკტოპი (ცოცხალი) | დესკტოპი (ლოკალური) |
|---|---|---|---|---|
| Performance | 71 | 81–85 | 82 | 96 |
| Accessibility | 95 | 100 | 96 | 100 |
| Best Practices | 100 | 96* | 100 | 96* |
| SEO | 100 | 100 | 100 | 100 |
| LCP | 5.3 s | 4.1–4.5 s | 1.8 s | 1.2 s |
| FCP | 3.0 s | 1.9–2.0 s | 1.1 s | 0.8 s |
| CLS | 0 | 0 | 0.167 | 0 |
| TBT | 190 ms | 50–130 ms | 0 | 0 |
| წონა | 7 089 KiB | 7 077 KiB | 7 394 KiB | 7 382 KiB |
| მოთხოვნა | 39 | 39 | 43 | 43 |

\* 96 მხოლოდ `vite preview`-ზე: `/_vercel/insights/*` 404 და Cloudflare RUM CORS.
production-ზე ეს ბილიკები არსებობს.

**წონის მთავარი მიზეზი:** hero-ს სათაურის 4 PNG ფაილი (0.85–1.9 MB თითო) = ≈5.1 MB
`movie-images` bucket-იდან. ეს ფაილები `cache-control: private, no-cache`-ით მოდის,
ამიტომ ყოველ ვიზიტზე თავიდან იტვირთება. ყდები: `public, max-age=3600`.

### 3.7 უსაფრთხოების ბაზისი

| კონტროლი | მდგომარეობა |
|---|---|
| HSTS | `max-age=63072000` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin` |
| `X-Frame-Options` | მხოლოდ `/admin*` |
| `Content-Security-Policy` | **არ არის** |
| `/api/rebuild` ავტორიზაციის გარეშე | 401 |
| HMAC + nonce + timestamp + replay დაცვა | კოდში და ტესტებში |
| Preview გარემო | ვერ მოიხმარს production nonce-ს (403) |
| RLS / admin როლები | უცვლელი, არ შეხებია |

---

## 4. გარე აუდიტის ბაზისი (მოცემული, მე არ გადამიმოწმებია)

| მეტრიკა | მნიშვნელობა | შენიშვნა |
|---|---|---|
| Ahrefs Health Score | 100/100 | ინსტრუმენტის შედეგი |
| AI Discoverability | 91/100 | ვერ გავამეორე (ფასიანი) |
| Machine Readability | 69/100 | ვერ გავამეორე |
| Crawled URLs | 208 | ჩემი sitemap = 172 → ≈36 URL sitemap-ს გარეთ |
| Warnings / Notices | 144 / 280 | დეტალები არ მაქვს |
| Google indexed pages | 4 | ვერ გადავამოწმე |
| Google indexed videos | 0 | 67 video sitemap ჩანაწერის მიუხედავად |
| Lighthouse Desktop | 90 / 96 / 100 / 100 | ჩემი: 82 / 96 / 100 / 100 |
| Agentic Browsing | 1/2 | ვერ გავამეორე |

### 4.1 შეუსაბამობები, რომლებიც უნდა გაირკვეს Phase 2-ში

1. **208 crawled vs 172 sitemap.** სავარაუდო წყარო: ძველი `watch_*.html` URL-ები,
   `?id=` ვარიანტები, `/documents.html`, admin გვერდები. ზუსტი სია მხოლოდ Ahrefs-შია.
2. **Google-ში 4 გვერდი 172-ის ნაცვლად.** ტექნიკური ბლოკირება არ ჩანს (robots, canonical,
   sitemap სუფთაა). მიზეზი შეიძლება იყოს: ახალი URL-ები, სუსტი შიდა ბმულები,
   ან Search Console-ის მდგომარეობა. საჭიროა Search Console/Bing-ის რეალური მონაცემები.
3. **0 ინდექსირებული ვიდეო 67-ის ნაცვლად.** საჭიროა `VideoObject` ხილულ კონტენტთან
   შედარება და Search Console-ის „Video“ ანგარიში.
4. **Machine Readability 69.** კონკრეტული მიზეზი უცნობია. ჩემი ჰიპოთეზები:
   `llms.txt` არ არის, 404 გვერდი არ არის, `/documents.html`-ს JSON-LD არ აქვს,
   სტატიების ტექსტი მოკლეა.
5. **Agentic Browsing 1/2.** ხელსაწყო ითხოვს მანქანურად მართვად სტრუქტურას
   (მკაფიო ბმულები/ფორმები). ზუსტი კრიტერიუმი არ ვიცი.

---

## 5. დადასტურებული ხარვეზები (ფიქსი Phase 2+)

| # | ხარვეზი | სიმძიმე | ფესვი | სად |
|---|---|---|---|---|
| 1 | hero-ს სათაურის 4 PNG = ≈5.1 MB, `no-cache` | მაღალი | ადმინის ატვირთვა დაუკუმშავი PNG | `movie-images` bucket (კონტენტი) |
| 2 | საკუთარი 404 გვერდი არ არსებობს | საშუალო | `dist/404.html` არ გენერირდება | `seo/generate.ts`, `vercel.json` |
| 3 | `/documents.html`-ს JSON-LD და robots meta არ აქვს | დაბალი | ხელით დაწერილი გვერდი | `documents.html` |
| 4 | `llms.txt` არ არის | დაბალი | არ შექმნილა | ახალი ფაილი |
| 5 | sitemap `lastmod` მხოლოდ 7 URL-ზე | დაბალი | გენერატორი ნაწილობრივ ავსებს | `seo/generate.ts` |
| 6 | CSP თავი არ არის | საშუალო (უსაფრთხოება) | არ დაყენებულა | `vercel.json` |
| 7 | `/watch_movie.html` id-ის გარეშე = 404 | დაბალი | rewrite პირობა | `vercel.json` |
| 8 | ქეშის ხელსაწყოსთვის ცნობილი 5.4 MB | მაღალი | `max-age=0` (გამოსწორებულია, deploy არ არის) | `vercel.json` — **უკვე გასწორებული, deploy-ს ელოდება** |

შენიშვნა: #8 უკვე შესწორებულია წინა ამოცანაში, მაგრამ ცოცხალ საიტზე ჯერ არ მოქმედებს.

---

## 6. სამუშაო ხის მდგომარეობა ბრენჩის შექმნისას

`audit/phase-1-baseline` შეიქმნა `feature/advanced-seo-optimization`-დან (`6f7c504`).
**18 ფაილი დაუკომიტებელია** — ეს არის წინა SEO ამოცანის ცვლილებები:

```
M admin.html, admin_articles.html, detail-page.js, supabase-config.js
M studio-prisma-web/{index.html, vercel.json}
M studio-prisma-web/seo/{generate.ts, verify.mjs}
M studio-prisma-web/src/{CatalogApp.tsx, cinema.css, data/catalog.ts}
M studio-prisma-web/src/components/{MediaCard,TopRankRail,HeroCarousel,SearchOverlay,Top5Coverflow,GenreRail,StudioRail}.tsx
```

ეს ცვლილებები ლოკალურად გატესტილია: `npm run build`=0, `npm run seo:verify`=0,
`npm run seo:test`=0. ისინი **არ არის** push ან deploy.

---

## 7. რა არ შეიცვალა

- ვიზუალი, ანიმაციები, ტიპოგრაფია, Smart TV, მოთამაშე — არ შეხებია.
- Supabase: ცხრილები, RLS, როლები, bucket-ები — არ შეხებია.
- Vercel: პროექტის პარამეტრები, env ცვლადები, დომენი — არ შეხებია.
- გასაღებები და `.env.local` — არ გამოქვეყნებულა.
- `docstreamer.online` — არ შეხებია.

---

## 8. შემოწმების ბრძანებები (გამრავლებადი)

```bash
# ბილდი და SEO ტესტები
cd studio-prisma-web
npm run build
npm run seo:verify
npm run seo:test

# ცოცხალი ვერიფიკაცია (deploy-ის შემდეგ)
npm run seo:verify:live

# robots / sitemap
curl -s https://www.docstream.live/robots.txt
curl -s https://www.docstream.live/sitemap.xml | grep -c '<loc>'

# ქეშის შემოწმება
curl -sI https://www.docstream.live/assets/<hash>.js | grep -i cache-control

# Lighthouse (ადგილობრივი)
npx lighthouse https://www.docstream.live/ --only-categories=performance,accessibility,best-practices,seo
```

---

## 9. შემდეგი ფაზისთვის მზადების სია (არ შესრულებულა)

1. Search Console + Bing Webmaster-ის რეალური მონაცემების მიღება (ინდექსაციის 4 vs 172).
2. საკუთარი 404 გვერდი + `vercel.json` 404 mapping.
3. `llms.txt` და AI-სთვის სასარგებლო სტრუქტურა.
4. `documents.html`-ის JSON-LD და robots meta.
5. sitemap `lastmod` ყველა URL-ზე.
6. სათაურის არტის ოპტიმიზაცია (კონტენტი, ადმინის ხელით ან ავტომატური დამუშავებით).
7. CSP-ის უსაფრთხო დანერგვა (report-only რეჟიმით).
8. Google-ის ვიდეო ინდექსაციის მიზეზების გარკვევა.

---

## 10. ცვლილებების ისტორია

| თარიღი | ცვლილება |
|---|---|
| 2026-12-11 | საწყისი აუდიტი, ბრენჩი `audit/phase-1-baseline`, ეს ანგარიში |
| 2026-12-11 | Phase 2 — ტექნიკური SEO ფიქსები (იხ. თავი 11) |

---

# Phase 2 — ტექნიკური SEO ფიქსები

- **ბრენჩი:** `audit/phase-1-baseline` (იგივე)
- **deploy:** არ გაკეთებულა
- **ხარჯი:** $0; production ბაზა/ჰოსტინგი/სეკრეტები არ შეხებია

## 11.1 Ahrefs-ის ჩამონათვალის გარჩევა

| Ahrefs | რეალურია? | რა გაკეთდა |
|---|---|---|
| 92 ძალიან გრძელი `<title>` | **კი** (ლოკალურად 121 გვერდი >60 სიმბოლო) | სიგანეზე დაფუძნებული მოჭრა გენერატორში |
| 22 მოკლე description | **ნაწილობრივ** (6 გვერდი <70 სიმბოლო) | ვიდეოს/ფილმის/სტატიის აღწერებს დაემატა ჭეშმარიტი დამატებითი წინადადება |
| 9 გრძელი description | **კი** (13 გვერდი >160) | ერთი საერთო ჭრის წესი `renderHead`-ში |
| 4 structured data შეცდომა | ვერ დავადასტურე | დაემატა მკაცრი ვალიდაცია ტესტში (VideoObject-ის სავალდებულო ველები) |
| 3 სურათი alt-ის გარეშე | **კი, მაგრამ noindex ადმინზე** | ადმინის 4 სურათს დაემატა alt; დანარჩენი `aria-hidden` დეკორაციაა |
| 1 redirect chain | **კი** | `http://docstream.live` → `https://docstream.live` → `https://www.docstream.live` — DNS/დომენის დონეა, დამტკიცების გარეშე არ შევცვალე |
| 4 redirecting URL | ნაწილობრივ | ძველი `watch_*.html?id=` → 308 ერთ ნაბიჯში კანონიკურ გვერდზე (სწორია) |
| 1 გვერდი დაბალი სიტყვებით | **კი** (`documents.html`, 38 სიტყვა) | დაემატა რეალური შესავალი ტექსტი და 3 შიდა ბმული (38 → 83 სიტყვა) |
| 2 indexable გვერდი 2+ H1-ით | **უკვე გასწორებულია** (Phase 1-მდე) | დარჩა 1 H1 ყველა გვერდზე |
| 9 non-indexable გვერდი 2+ H1-ით | **კი** (მხოლოდ `admin.html`) | ადმინი განზრახ noindex-ია; H1-ები ფუნქციური სათაურებია — არ შევცვალე |
| სუსტი შიდა ბმულები | ნაწილობრივ | სეზონის გვერდს დაემატა ახსნა + ბმული სერიალზე; `documents.html`-ს 3 ბმული |
| 11 გვერდი Product schema-ს გარეშე | **არა — არასწორი მოთხოვნა** | ფილმი/ვიდეო პროდუქტი არ არის; არ დაემატა (მიზანმიმართული გადაწყვეტილება) |
| 85 გვერდი ორ sitemap-ში | **ლეგიტიმური** | main + video sitemap ერთად სწორია; არაფერი წაშლილა |
| 2 noindex გვერდი | **კი — განზრახ** | `admin.html`, `admin_articles.html`; უცვლელი |

## 11.2 რა შეიცვალა კოდში

**`studio-prisma-web/seo/generate.ts`** (ერთი საერთო გენერატორი — ახალი კონტენტიც ავტომატურად იცავს წესებს):

- `titleWidth()` — ტექსტის სავარაუდო სიგანე 20px-ზე (ქართული ასოები უფრო განიერია).
- `fitTitle()` — ჯერ აშორებს `— DocStream`-ს, შემდეგ ჭრის სიტყვის საზღვარზე; ბიუჯეტი 580px.
- `fitDescription()` / `fillDescription()` — მაქს. 158 სიმბოლო; ძალიან მოკლე აღწერას ემატება გვერდის ტიპის შესაბამისი ჭეშმარიტი წინადადება.
- `renderHead()` — `<title>`, description, OG და Twitter ყველა ერთი წესით იჭრება.
- ეპიზოდის სათაური: `სეზონი 3 ეპიზოდი 7` → `ს3 ე7` — ნომრები რჩება სიგანეში.
- სეზონის გვერდი: დაემატა `<p class="seo-lead">` ეპიზოდების რაოდენობით და ბმულით სერიალის გვერდზე.

**`documents.html`**: დაემატა `robots` meta, `CollectionPage` + `BreadcrumbList` JSON-LD, ახალი სათაური და შესავალი ტექსტი 3 შიდა ბმულით.

**`admin.html`**: 4 სურათს დაემატა აღწერითი `alt`.

**`studio-prisma-web/seo/verify.mjs`** — ახალი რეგრესიის ტესტები:

- `<title>` სიგანე ≤600px (entity-ების გაშიფვრით).
- description 70–165 სიმბოლო (გარდა ძველი `watch_*.html` shell-ებისა).
- `VideoObject`, თუ არსებობს, უნდა შეიცავდეს `name`, `description`, `thumbnailUrl`, `uploadDate`, `embedUrl`.

## 11.3 გაზომვები ლოკალურ ბილდზე (179 HTML)

| მეტრიკა | Phase 2-მდე | Phase 2-ის შემდეგ |
|---|---|---|
| `<title>` >600px | 121 | **0** (მაქს. 590px, საშ. 510px) |
| description <70 სიმბოლო | 6 | **2** (ორივე ძველი `watch_*` shell) |
| description >165 სიმბოლო | 13 | **0** (მაქს. 158) |
| გვერდი 2+ H1-ით | 1 (`admin.html`, noindex) | 1 (იგივე) |
| `<img>` alt-ის გარეშე | 19 (მხოლოდ ადმინი) | **2** (`admin.html`, noindex) |
| `documents.html` სიტყვები | 38 | 83 (40 ახალი შესავალი) |
| `VideoObject` გვერდები | 0 | **0** (იხ. 11.4) |

`npm run build` = 0, `npm run seo:verify` = 0 (172 URL), `npm run seo:test` = 0.

## 11.4 ვერ გამოსწორდა — ზუსტი მიზეზი

1. **`VideoObject` არსად არ არის.** გენერატორი მზადაა, მაგრამ ბაზაში **არ არსებობს**
   ვიდეოს გამოქვეყნების/ატვირთვის თარიღის ველი (`short_videos` და ეპიზოდები მხოლოდ
   `created_at`/`updated_at`-ს აქვთ). `created_at` „ატვირთვის თარიღი“ არ არის, ამიტომ
   პროექტის არსებული წესი („no synthetic video upload date“) დავიცავი.
   **საჭიროა დამტკიცება:** `published_at timestamptz` სვეტი `short_videos`-ში და
   ეპიზოდის JSON-ში; ამის შემდეგ `VideoObject` ავტომატურად გამოჩნდება.
2. **Redirect chain** `http://docstream.live` → `https://docstream.live` → `https://www.docstream.live`
   — Vercel-ის დომენის/DNS პარამეტრია. შეცვლა დამტკიცების გარეშე აკრძალულია.
3. **`/film/x` და `/film/x/` ორივე 200-ს აბრუნებს** (Vercel directory index).
   `trailingSlash` გლობალური ცვლილება `.html` გვერდებს გააფუჭებს, ამიტომ არ შევეხე;
   canonical სწორ ვერსიაზე მიუთითებს.
4. **69 სათაური კვლავ „…“-ით მთავრდება** — ეს გრძელი ქართული სათაურების სიტყვის
   საზღვარზე ჭრაა 600px ბიუჯეტში, არა ბაგი.

## 11.5 საჭიროა დამტკიცება (მომავალი ფაზა)

- `published_at` ველი ვიდეოებსა და ეპიზოდებში (მიგრაცია მზადდება მხოლოდ დამტკიცების შემდეგ).
- deploy (production) — Phase 2-ის შედეგები ცოცხალ საიტზე ჯერ არ ჩანს.

---

# Phase 3 — გლობალური საძიებო სისტემები

- **ბრენჩი:** `audit/phase-1-baseline`
- **deploy:** არ გაკეთებულა; გარე ანგარიშები (GSC, Bing, Yandex) არ შეხებია
- **ხარჯი:** $0

## 12.1 ოფიციალური დოკუმენტაციის შედეგი (2026-12-11)

| ძრავა | რას იღებს | როგორ აცნობო |
|---|---|---|
| Google | საკუთარი ინდექსი | Search Console: sitemap + „Request indexing“ (IndexNow-ს არ იღებს) |
| Bing | საკუთარი ინდექსი | Bing Webmaster Tools ან **IndexNow** (Bing-ის რეკომენდაცია) |
| Yahoo | Bing-ის შედეგები | მხოლოდ Bing (Yahoo-ს საკუთარი ფორმა არ აქვს) |
| DuckDuckGo | ძირითადად Bing | მხოლოდ Bing (საკუთარი გაგზავნის ფორმა არ აქვს) |
| Yandex | საკუთარი ინდექსი | Yandex Webmaster ან IndexNow |
| Brave | საკუთარი ინდექსი | მხოლოდ `https://search.brave.com/submit-url` (ერთი URL) |
| Seznam.cz, Naver, Yep | საკუთარი ინდექსი | IndexNow |
| Mojeek | ბმულებით | გაგზავნის ფორმა არ აქვს |

წყაროები: indexnow.org (FAQ, `searchengines.json`), Bing Webmaster Tools „URL Submission“
და „IndexNow“, Yandex Webmaster „IndexNow“, Brave-ის ოფიციალური გვერდი.

**მთავარი დასკვნა:** ერთი IndexNow შეტყობინება მიდის Bing-ზე, Yandex-ზე, Seznam-ზე,
Naver-სა და Yep-ზე, და იმავდროულად ფარავს Yahoo-ს და DuckDuckGo-ს (Bing-ის ინდექსით).
Google IndexNow-ში არ მონაწილეობს — მისთვის მხოლოდ sitemap და Search Console მუშაობს.

## 12.2 რა დაემატა

1. **IndexNow (ახალი, უფასო)**
   - `e84b9fe63436472b6665c35de58d6a94.txt` — საჯარო გასაღების ფაილი საიტის ძირში
     (ბილდის დროს `dist`-ში კოპირდება).
   - `studio-prisma-web/api/indexnow.js` — ხელმოწერილი endpoint.
     იგივე HMAC სქემა, რაც `/api/rebuild`-ს (ახალი სეკრეტი არ დასჭირდა).
     იღებს მხოლოდ `https://www.docstream.live`-ის URL-ებს query-ს გარეშე;
     დედუპლიკაცია მოთხოვნაში (Set) + 6 საათის კულდაუნი;
     მაქსიმუმ 200 URL ერთ მოთხოვნაში; 401 ხელმოწერის გარეშე; `no-store` და `noindex`.
   - `scripts/submit-indexnow.mjs` — ხელით გაშვება:
     `REBUILD_SECRET=... node scripts/submit-indexnow.mjs --sitemap studio-prisma-web/dist/sitemap.xml`
     (`--dry-run` მხოლოდ ითვლის).
   - `studio-prisma-web/seo/test-indexnow.mjs` — 14 ოფლაინ ტესტი, ჩართულია `npm run seo:test`-ში.

2. **robots.txt** — დაემატა Yandex-ის `Clean-param` სამი ძველი გვერდისთვის
   (`?play`, `?section`, `?type` დუბლიკატებს არ ქმნის). დანარჩენი წესები უცვლელი.

3. **HTTP headers (`vercel.json`)**
   - `Content-Language: ka` — ენის სწორი მეტამონაცემი პასუხზე.
   - `/api/(.*)` → `Cache-Control: no-store` + `X-Robots-Tag: noindex, nofollow`.
   - `api/indexnow.js` → `maxDuration: 15`.

4. **`seo/verify.mjs`** — ახალი შემოწმებები: IndexNow გასაღების ფაილი, robots.txt-ის
   აუცილებელი წესები, sitemap URL-ების კანონიკურობა (https + www), hreflang-ის არარსებობა,
   `Content-Language`, API-ს `noindex`/`no-store`, indexnow ფუნქციის რეგისტრაცია.

## 12.3 ვალიდაცია

| შემოწმება | შედეგი |
|---|---|
| `npm run build` | 0 |
| `npm run seo:verify` | 0 — ყველა შემოწმება გავიდა |
| `npm run seo:test` | 0 — მათ შორის IndexNow 14/14 |
| XML სიტემაპები (`xmllint`) | 3/3 ვალიდური |
| გასაღების ფაილი ლოკალურად | 200, შიგთავსი = ფაილის სახელი |
| `submit-indexnow.mjs --dry-run` | 172 კანონიკური URL |
| Googlebot / bingbot / YandexBot / BraveBot / DuckDuckBot / Yahoo Slurp | 200, ერთი H1, ქართული ტექსტი HTML-ში |

## 12.4 რაც შეგნებულად არ გაკეთდა

- **hreflang** არ დაემატა — ინგლისური ეკვივალენტური გვერდები არ არსებობს;
  ცრუ hreflang ზიანს აყენებს. ინგლისური სათაურები `alternateName`-შია.
- **სურათების ფაილების სახელები** Supabase-ში `cover_1789...webp` ფორმატშია.
  მათი გადარქმევა ბაზაში არსებულ URL-ებს გატეხავს — ამიტომ აღწერა `alt`-ით,
  `image:title`-ით და მიმდებარე ტექსტით მოდის (Phase 1-2).
- **Google Indexing API** არ გამოყენებულა (ოფიციალურად მხოლოდ ვაკანსიების/ტრანსლაციისთვისაა).
- **ავტომატური გაგზავნა deploy-ის შემდეგ** ჯერ არ არის ჩართული: Vercel-ის ბილდი
  მთავრდება იქამდე, სანამ URL ცოცხალი გახდება. საჭიროა post-deploy trigger
  (ცალკე ნაბიჯი, დამტკიცებით). ახლა გაგზავნა ხდება ხელით სკრიპტით.

## 12.5 სახელმძღვანელო ნაბიჯები (მხოლოდ თქვენ — ანგარიშები არ შემიცვლია)

1. **Google Search Console** — https://search.google.com/search-console
   - დაამატეთ property (`https://www.docstream.live/`), დაადასტურეთ DNS TXT ან HTML ფაილით.
   - Sitemaps: `sitemap.xml`, `video-sitemap.xml`, `image-sitemap.xml`.
   - მნიშვნელოვანი გვერდები: URL Inspection → „Request indexing“ (მხოლოდ ერთეულები).
2. **Bing Webmaster Tools** — https://www.bing.com/webmasters
   - ყველაზე სწრაფი: „Import from Google Search Console“.
   - Sitemaps: იგივე სამი URL.
   - IndexNow: გახსენით „IndexNow“ და შეამოწმეთ, რომ
     `https://www.docstream.live/e84b9fe63436472b6665c35de58d6a94.txt` 200-ს აბრუნებს.
3. **Yandex Webmaster** — https://webmaster.yandex.ru
   - დაამატეთ საიტი, დაადასტურეთ, sitemap + IndexNow (მხარდაჭერილია).
4. **Brave Search** — https://search.brave.com/submit-url (მხოლოდ მთავარი გვერდი/ერთეული URL).
5. **DuckDuckGo / Yahoo** — არაფერი საჭიროა: Bing-ის ინდექსი ფარავს.
6. **Seznam / Naver / Yep** — IndexNow ფარავს, ცალკე რეგისტრაცია არ სჭირდება.
7. **IndexNow გაშვება deploy-ის შემდეგ:**
   ```bash
   REBUILD_SECRET=<სეკრეტი> node scripts/submit-indexnow.mjs --sitemap studio-prisma-web/dist/sitemap.xml
   ```
   პასუხი `202` ნიშნავს, რომ ბატჩი მიღებულა.

## 12.6 შეზღუდვები

- ინდექსაციის შედეგი (რამდენი გვერდი გამოჩნდება Google/Bing-ში) გარანტია არ არის;
  IndexNow მხოლოდ აცნობებს ცვლილებას.
- Google-ის 4 ინდექსირებული გვერდი ჯერ არ შეცვლილა — საჭიროა ცოცხალი deploy და
  Search Console-ის მონაცემები.
- Phase 2-ის `VideoObject` ბლოკერი ისევ ღიაა (`published_at` ველი).

---

# Phase 4 — სტრუქტურირებული მონაცემები და ერთეულები

- **ბრენჩი:** `audit/phase-1-baseline`; deploy არ გაკეთებულა; ხარჯი $0

## 13.1 რა შემოწმდა

ახალი ლოკალური ვალიდატორი `studio-prisma-web/seo/validate-schema.mjs`
შეამოწმა **171 გვერდი, 795 კვანძი**. წესები: სავალდებულო ველები ტიპის მიხედვით,
`@id`-ის უნიკალურობა და გადაწყვეტადობა, breadcrumb-ის ნუმერაცია, თარიღისა და
ხანგრძლივობის ფორმატი, და აკრძალვა, რომ ვებსაიტის ოპერატორი ფილმის `publisher` იყოს.

**საწყისი შედეგი: 207 შეცდომა. საბოლოო: 0.**

## 13.2 გამოსწორებული ხარვეზები

| ხარვეზი | რაოდენობა | გამოსწორება |
|---|---|---|
| `publisher` = DocStream `Movie`/`TVSeries`/`TVEpisode`-ზე | 106 | წაშლილია — DocStream საიტის ოპერატორია, არა ფილმის გამომცემელი; პროდიუსერები რჩება `productionCompany`-ში |
| ცარიელი `#video` მითითება `WebPage.about`-ში | 84 (42 ვიდეო გვერდი) | `about`/`mainEntity` ემატება მხოლოდ მაშინ, როცა `VideoObject` ნამდვილად არსებობს |
| `documents.html` BreadcrumbList `@id`-ის გარეშე | 1 | დაემატა `#breadcrumb` |
| სეზონის გვერდზე ეპიზოდებს აკლდა ბმულები | ~89 | დაემატა `partOfSeason` და `partOfSeries` |

## 13.3 დამატებული ერთეულური ინფორმაცია

- `Movie`/`TVSeries` → `inLanguage` მხოლოდ მაშინ, როცა `original_language` რეალურად
  შევსებულია (8/16 ფილმი, მაგ. `en`). ეს არის **ორიგინალის** ენა; გვერდი თავად
  აცხადებს ქართულ ვერსიას (`WebPage.inLanguage: ka`).
- `Organization` → `slogan` („სხვა კუთხით დანახული სამყარო.“) და `description` — ორივე
  საიტის საკუთარი ტექსტია, არა გამოგონილი.
- ყველა `@id` ერთ სქემას მიჰქვის: `#organization`, `#website`, `#webpage`, `#movie`,
  `#series`, `#season`, `#episode`, `#video`, `#breadcrumb`, `#primaryimage`.

## 13.4 რაც შეგნებულად არ დაემატა

- **`VideoObject`** — ბაზაში ატვირთვის თარიღი არ არსებობს; ცარიელი ან გამოგონილი
  `uploadDate` უარესია, ვიდრე არარსებობა. (იგივე ბლოკერი, რაც Phase 2-ში.)
- **`workTranslation` / `translationOfWork`** — დუბლირება ტექსტის თარგმანი არ არის;
  ამის გამოცხადება მცდარი იქნებოდა.
- **ქართული დუბლირების მიკუთვნება DocStream-ს** — თითო სათაურზე დადასტურებული არ არის.
- **`copyrightHolder`, მიმოხილვები, რეიტინგები, პარტნიორები** — მონაცემები არ არსებობს.
- **`Product`** schema — ფილმი/ვიდეო პროდუქტი არ არის.

## 13.5 ვალიდაცია

| შემოწმება | შედეგი |
|---|---|
| `npm run build` | 0 |
| `npm run seo:verify` (ახლა მოიცავს schema-ს) | 0 |
| `seo/validate-schema.mjs` | 171 გვერდი, 795 კვანძი, **0 შეცდომა** (იყო 207) |
| `npm run seo:test` | 0 |
| ტიპების დაფარვა | Organization, WebSite, WebPage, CollectionPage, Movie, TVSeries, TVSeason, TVEpisode, Article, BreadcrumbList, ImageObject, ListItem |

## 13.6 Machine Readability

- გამოსწორდა ის, რაც მანქანურად მცდარი იყო: ოპერატორის არასწორი მიკუთვნება,
  ცარიელი `@id` მითითებები, არასრული ბმულები სეზონსა და სერიალს შორის.
- 69/100 ქულა გარე ინსტრუმენტის შეფასებაა; მისი კრიტერიუმები უცნობია, ამიტომ
  კონკრეტულ ქულას ვერ დავპირდებით. დადასტურებულია მხოლოდ ის, რომ ვალიდაციის
  შეცდომები აღარ არსებობს.

---

# Phase 5 — ვიდეო SEO და ინდექსაცია

- **ბრენჩი:** `audit/phase-1-baseline`; deploy არ გაკეთებულა; ხარჯი $0
- **აწყისი მონაცემი (GSC):** ინდექსირებული ვიდეო — 0; აღმოჩენილი, მაგრამ არა
  ინდექსირებული — 4; მიზეზი: „Video not processed yet“.

## 14.1 მიზეზის დადგენა

მიზეზი ორ ნაწილად გაიყო.

**საიტის მხარე (გამოსწორდა):**

1. **VideoObject საერთოდ არ იყო** არც ერთ გვერდზე. Google-ისთვის `VideoObject`-
   სავალდებულოა `uploadDate`; ბაზაში ატვირთვის თარიღი არ ინახებოდა, ამიტომ
   გენერატორი მარქაფს არ ქმნიდა. „Video not processed yet“ — სწორედ ეს ნიშნავს:
   Google-მა ვიდეო ვერ იპოვა, არა ის, რომ ტექნიკური შეცდომაა.
2. **video-sitemap-ში არ იყო** `publication_date` და 60/67 ჩანაწერს აკლდა `duration`.
3. **ხანგრძლივობის ფორმატი** `12:30` (წუთი:წამი) არ იკითხებოდა; არასწორი
   მნიშვნელობა (`54.59`) აბრკოლებდა სწორ მონაცემს.
4. **5 ფილმის გვერდზე** პლეერი საერთოდ არ იყო HTML-ში (მხოლოდ JS-ით იხსნებოდა).

**პროვაიდერის მხარე (არ იცვლება, დოკუმენტირებულია):**

- Rumble მხოლოდ iframe-ს აძლევს; პირდაპირი ფაილის URL არ არსებობს → `contentUrl`
  არ ივსება, მხოლოდ `embedUrl`.
- Rumble-ის embed გვერდი კერძო ქეშს აბრუნებს (`cache-control: private, max-age=1`).
- Supabase Storage სურათებს აბრუნებს `cache-control: private, no-cache` — ეს
  პროვაიდერის პარამეტრია, საიტის კოდით არ იცვლება.
- **ერთი ჩაშენება მკვდარია:** `v7ecof0` („დინოზავრები — თავი 1“) აბრუნებს
  **HTTP 410 Gone**. ეს კონტენტის მოქმედებაა: ვიდეო უნდა შეიცვალოს ან მოიხსნას.

## 14.2 რა შეიცვალა

| ცვლილება | შედეგი |
|---|---|
| `scripts/sync-rumble-metadata.mjs` + `seo/rumble-metadata.json` | 67 ჩაშენების რეალური `pubDate` და `duration` (67/67). ბილდი ოფლაინ რჩება |
| გენერატორი: პროვაიდერის მონაცემი როგორც fallback | `VideoObject` **0 → 67** გვერდზე |
| ხანგრძლივობის პარსერი `mm:ss` / `hh:mm:ss` | `duration` sitemap-ში **7 → 67** |
| `publication_date` sitemap-ში | **0 → 67** |
| `<noscript>` პლეერი ფილმის გვერდზე | 5 გვერდი გახდა crawlable |
| ადმინი: ეპიზოდის „ატვირთვის თარიღი“ | ოპერატორი თავად წერს რეალურ თარიღს (JSON, მიგრაცია არ სჭირდება) |
| `supabase/migrations/20261211000000_add_video_publish_date.sql` | მომზადებულია, **არ გაშვებულა** |

VideoObject ახლა შეიცავს: `name`, `description`, `thumbnailUrl`, `uploadDate`,
`embedUrl`, `duration`, `url`, `mainEntityOfPage`. `contentUrl` არ არსებობს —
პირდაპირი ფაილი არ არსებობს და არ გამოიგონება.

## 14.3 ტესტები

| შემოწმება | შედეგი |
|---|---|
| `npm run build` | 0 |
| `npm run seo:verify` | 0 — 67 ვიდეო ჩანაწერი, 0 პრობლემა |
| `seo/validate-schema.mjs` | 171 გვერდი, 862 კვანძი, 0 შეცდომა |
| `npm run seo:test` | 0 — მათ შორის ახალი `seo/test-video-seo.mjs` (1313 შემოწმება) |

ახალი ტესტები ამოწმებს: პლეერი თავდაპირველ HTML-ში; `VideoObject` vs sitemap
(embedUrl, duration, uploadDate თანხვედრა); sitemap-ის ველების ზომები; thumbnail-ის
https და გაფართოება; `?play=1` პირდაპირი გაშვება; Smart TV-ის `allowfullscreen`;
რომ არც ერთი URL არ არის `.mp4`/`.webm` (გამოგონილი).

არ შემოწმდა: ბრაუზერში რეალური დაკვრა (deploy არ მომხდარა).

## 14.4 GSC — URL Inspection checklist

თითო URL-ზე: **URL Inspection → Test Live URL → View Tested Page**:

| URL | რას ვამოწმებთ |
|---|---|
| `https://www.docstream.live/` | ჰომ გვერდი ინდექსირდება |
| `https://www.docstream.live/films/` | ჰაბი → ფილმები |
| `https://www.docstream.live/film/kiss-the-ground/` | Movie + VideoObject ერთად |
| `https://www.docstream.live/film/hobiti-the-hobbit/` | Movie ვიდეოს გარეშე |
| `https://www.docstream.live/series/primal/` | TVSeries + containsSeason |
| `https://www.docstream.live/series/primal/season-1/episode-1/` | TVEpisode + VideoObject |
| `https://www.docstream.live/series/love-death-robots/season-1/episode-2/` | იდენტური შემოწმება მეორე სერიალზე |
| `https://www.docstream.live/video/biocharis-dzala/` | watch გვერდი, iframe + VideoObject |
| `https://www.docstream.live/video-sitemap.xml` | 67 ჩანაწერი, ვალიდური XML |
| `https://www.docstream.live/documents.html` | Breadcrumb + ტექსტი |

თითოეულზე შესამოწმებელი: „Page is available to Google“, „User-declared canonical“
= გვერდის საკუთარი URL, „Google-selected canonical“ იგივე, `VideoObject`-ის
`uploadDate`/`embedUrl` ჩანს rendered HTML-ში, ჩაშენებული iframe ჩანს.

## 14.5 რაც ღია რჩება

- **პროვაიდერის ვიდეოს დამუშავება** Google-ის მხრიდან დრო სჭირდება (კვირები).
  `Video not processed yet` ავტომატურად გასწორდება, თუ markup ვალიდურია.
- **ეპიზოდის პლეერი** იხსნება კლიკზე (დიზაინი შენარჩუნებულია); crawlable გზაა
  `VideoObject` + `<noscript>` iframe + `?play=1`. თუ GSC მაინც არ დაამუშავებს,
  შემდეგი ნაბიჯია iframe-ის პირდაპირ HTML-ში ჩასმა (ცალკე დამტკიცება სჭირდება —
  ცვლის დიზაინს და ზრდის გვერდის წონას).
- **მკვდარი ჩაშენება `v7ecof0`** — კონტენტის გამოსწორება სჭირდება.
- ბაზაში ხანგრძლივობა აქვს მხოლოდ 3 ვიდეოს (42-დან) და არც ერთ ეპიზოდს (90-დან).
  ახლა გამოიყენება პროვაიდერის მნიშვნელობა, ამიტომ sitemap მაინც სრულია.

---

# Phase 6 — AI აღმოჩენადობა და აგენტური დათვალიერება

- **ბრენჩი:** `audit/phase-1-baseline`; deploy არ გაკეთებულა; ხარჯი $0
- **აწყისი მონაცემი (Ahrefs):** AI Discoverability 91/100, Bot Access 100/100,
  Machine Readability 69/100, Freshness 100/100. Lighthouse Agentic Browsing: **1/2**.
- **გაზომვა:** Lighthouse 13.8.0 ლოკალურად, `--only-categories=agentic-browsing`.

## 15.1 ზუსტი მიზეზი — რომელი აუდიტი ჩავარდა

Lighthouse-ის „Agentic Browsing“ კატეგორიაში 7 აუდიტია, მაგრამ ქულა მხოლოდ
**გამოსაყენებელ** აუდიტებზე ითვლება. ჩვენს გვერდზე ჩავარდა ორი:

| აუდიტი | შედეგი | მიზეზი |
|---|---|---|
| `llms-txt` | 0 | `/llms.txt`-ის ნაცვლად სერვერი აბრუნებდა **HTML გვერდს** (SPA fallback), არა ტექსტურ ფაილს |
| `ard-schema` | 0 | `/.well-known/ard.json`-ის ნაცვლად მოდიოდა HTML → „Malformed JSON in manifest“ |

`agent-accessibility-tree` და `cumulative-layout-shift` **თავიდანვე გადიოდა**.
ესე იგი, 1/2 არ ნიშნავს ხელმისაწვდომობის პრობლემას — ეს იყო ორი არასწორი
პასუხი ორ მანქანურ მისამართზე.

## 15.2 გამოსწორება

| ცვლილება | შედეგი |
|---|---|
| `seo/generate.ts` ახლა ქმნის `llms.txt`-ს | H1, აბსოლუტური Markdown ბმულები, ფაქტები მხოლოდ დადასტურებული მონაცემებიდან |
| `/.well-known/ard.json` | ფაილი არ იქმნება → production-ში **404** → აუდიტი N/A (ემთხვევა „no manifest“-ს, არა შეცდომას) |
| `robots.txt` — ცალკე ჯგუფები | AI **პასუხის** crawler-ები დაშვებულია, **ტრენინგის** crawler-ები დაბლოკილია |

**რწმენის საკითხი:** `llms.txt` არ არის რანჟირების ფაქტორი და არც ერთი ძრავა არ
გვპირდება, რომ წაიკითხავს. ის დამატებითი, ადამიანისთვის წასაკითხი ფაილია.
მისი დაზიანებული ვერსია უარესია, ვიდრე არარსებობა — ამიტომ ფორმატს ტესტი ამოწმებს.

## 15.3 Crawler-ების პოლიტიკა

**დაშვებულია** (იგივე შეზღუდვებით, რაც საძიებო სისტემებს): `OAI-SearchBot`,
`ChatGPT-User`, `PerplexityBot`, `Perplexity-User`, `Claude-SearchBot`,
`Claude-User`, `DuckAssistBot`, `Google-Extended`, `Applebot`.

**დაბლოკილია** (მთელი საიტი): `GPTBot`, `ClaudeBot`, `anthropic-ai`, `CCBot`,
`Bytespider`, `Meta-ExternalAgent`, `Amazonbot`, `cohere-ai`,
`Applebot-Extended`, `Diffbot`.

ორივე შემთხვევაში ძალაში რჩება: `/admin.html`, `/admin_articles.html`, `/api/`,
`/rebuild-version.json` — ეს არის კერძო რესურსები და ისინი არ იხსნება.

## 15.4 სემანტიკა და ენა

- ყველა გვერდზე **ზუსტად ერთი `<main>`** (იყო 2 ფილმის/ეპიზოდის გვერდზე:
  `main.watch-shell`). პლეერის კონტეინერი გახდა
  `<div id="watch-shell" role="region" aria-label="ვიდეოს პლეერი">`.
- ქართული სათაური → `<span lang="ka">`, ინგლისური ორიგინალი → `<span lang="en">`,
  ეკრანის მკითხველისთვის ეტიკეტი „ორიგინალური სახელწოდება:“. გვერდის ენა `ka`.
- ტექსტი JavaScript-ის გარეშე: მთავარი — 608 სიტყვა, ვიდეო გვერდი — 563,
  ჰაბები — 106–163, დეტალური გვერდი — 141. ყველა სათაური, აღწერა და ბმული
  თავდაპირველ HTML-შია.
- შიდა ბმულები: breadcrumb + ეპიზოდების სია + „მსგავსი ვიდეოები“ / „დაკავშირებული
  ფილმები“ — ყველა აღწერითი ტექსტით, არა „ვრცლად“.

## 15.5 ატრიბუცია

- ორიგინალი ნამუშევარი: `productionCompany` (მხოლოდ დადასტურებული სტუდიები).
- ქართული ვერსიის გამოქვეყნება: DocStream-ის `VideoObject.publisher` და `llms.txt`-ის
  ფაქტი — „DocStream აქვეყნებს ქართულ ვერსიას საკუთარ Rumble არხზე“.
- დუბლირების ან სუბტიტრების ავტორი **არ არის** მითითებული: ეს არ არის დადასტურებული.
  `llms.txt`-ში ეს ცალკე წერია, რომ ასისტენტმა არ მიიწეროს.

## 15.6 შედეგი (ლოკალური, იგივე build)

| გვერდი | Agentic Browsing |
|---|---|
| `/` | **3/3** (იყო 1/2) |
| `/film/kiss-the-ground/` | 3/3 |
| `/series/primal/season-1/episode-1/` | 3/3 |
| `/videos/` | 3/3 |

`agent-accessibility-tree` = 1, `cumulative-layout-shift` = 1, `llms-txt` = 1,
`ard-schema` = N/A, WebMCP = N/A (საიტს არ აქვს WebMCP).

## 15.7 სხვა შემოწმებები

| შემოწმება | შედეგი |
|---|---|
| `npm run build` | 0 |
| `npm run seo:verify` | 0 (ახლა ამოწმებს `llms.txt`-ს და robots-ის AI ჯგუფებს) |
| `seo/validate-schema.mjs` | 171 გვერდი, 862 კვანძი, 0 შეცდომა |
| `npm run seo:test` | 0 (1313 ვიდეო შემოწმება მათ შორის) |

**რაც ვერ შემოწმდა:** production-ის რეალური Lighthouse ქულა deploy-მდე.
production-ზე ახლა `/llms.txt` = 404 და `/.well-known/ard.json` = 404; deploy-ის
შემდეგ პირველი გახდება 200, მეორე დარჩება 404.

## 15.8 Ahrefs-ის ქულები

Machine Readability 69/100 გარე ინსტრუმენტის შეფასებაა; მისი კრიტერიუმები
უცნობია. ამ ეტაპზე გაკეთდა ის, რაც გაზომვადია: ვალიდური HTML, ერთი `<main>`,
ენის მარკირება, JavaScript-ის გარეშე წაკითხვადი ტექსტი, ვალიდური `llms.txt`,
სუფთა robots პოლიტიკა. ქულის ზრდას არ ვპირდებით.

---

# Phase 7 — კინემატოგრაფიული გახმოვანება და ბრენდის პოზიციონირება

- **ბრენჩი:** `audit/phase-1-baseline`; deploy არ გაკეთებულა; ხარჯი $0

## 16.1 პოზიციონირება

- პოზიციონირება: „კინემატოგრაფიული ხარისხის ქართული გახმოვანება“
- სლოგანი: „იგრძენი კინო ქართულად.“
- მხარდამჭერი აღწერა: მრავალხმიანი გახმოვანება, ინდივიდუალური ხმები, ემოციური
  შესრულება და სცენის შესაბამისი ხმოვანი ეფექტები.

სამივე ტექსტი `studio-prisma-web/brand.ts`-შია — ერთი წყარო ყველა გვერდისთვის.

## 16.2 სად შევიდა

| ადგილი | რა შეიცვალა |
|---|---|
| მთავარი გვერდი | `<title>`, meta description, OG/Twitter, JSON-LD `WebPage.about` + `Service` |
| ჩვენ შესახებ | სრულად გადაწერილი: პოზიციონირება, 12 პუნქტი, „რას არ ვამბობთ“ |
| ფილმის/ეპიზოდის/ვიდეოს footer | ერთი დისკრეტული ხაზი: პოზიციონირება · სლოგანი |
| კატალოგის ჰაბები | სათაურები და აღწერები გახმოვანებით |
| `Organization` | `slogan`, `description`, `knowsAbout` |
| `llms.txt` | ცალკე სექცია: რას მოიცავს გახმოვანება და რას არ აცხადებს |

## 16.3 ბეჯები — მხოლოდ შემოწმებულ სათაურებზე

ბეჯები (`კინემატოგრაფიული გახმოვანება`, `მრავალხმიანი გახმოვანება`,
`ქართული აუდიო`) არსებობს კოდში, მაგრამ ჩნდება მხოლოდ მაშინ, როცა სათაურის
id არის `studio-prisma-web/seo/dubbing-verified.json`-ის სიაში.

**ახლა სია ცარიელია — არც ერთი ბეჯი არ ჩანს.** მიზეზი: ბაზაში არ არის ველი,
რომელიც ამტკიცებს კონკრეტული სათაურის გახმოვანების ხარისხს. ტესტი ამოწმებს,
რომ ცარიელი სიის დროს ბეჯი არ გამოჩნდეს.

## 16.4 შოუქეისი

აუდიო სემპლები არ მომწოდებია, ამიტომ დემონსტრაცია არ დაემატა. მომზადებულია
`release/PHASE7_DUBBING_SHOWCASE_PROPOSAL.md`: კომპონენტის აღწერა, 6 საჭირო
სემპლი, ფორმატი, უფლებების დადასტურება და ტექნიკური ნაბიჯები. ავტომატური
დაკვრა გამორიცხულია.

## 16.5 ტესტები

| შემოწმება | შედეგი |
|---|---|
| `npm run build` | 0 |
| `npm run seo:verify` | 0 — ახალი წესები: `llms.txt`-ში პოზიციონირება, აკრძალული მტკიცებების სკანირება, ბეჯის კონტროლი |
| `seo/validate-schema.mjs` | 172 გვერდი, 867 კვანძი, 0 შეცდომა |
| `npm run seo:test` | 0 |

აკრძალული მტკიცებების სკანერი ეძებს Dolby/DTS/Atmos/„სერტიფიცირებ“/„ოფიციალური
პარტნიორ“ და უგულებელყოფს უარყოფის წინადადებებს („არ ვამბობთ“, „არ აცხადებს“).

---

# Phase 8 — წარმადობა და ხელმისაწვდომობა

- **ბრენჩი:** `audit/phase-1-baseline`; deploy არ გაკეთებულა; ხარჯი $0
- **გაზომვა:** Lighthouse 13.8.0, headless Chrome, იგივე build, იგივე კომპიუტერი.

## 17.1 საწყისი მდგომარეობა

| გვერდი | Perf | LCP | CLS | TBT | A11y | BP | SEO |
|---|---|---|---|---|---|---|---|
| მთავარი, მობილური (არაკომპრესირებული სერვერი) | **69** | 5.8 s | 0 | 10 ms | 100 | 96 | 100 |
| მთავარი, დესკტოპი | 96 | 1.2 s | 0 | 0 ms | 100 | 96 | 100 |

## 17.2 რაც შეიცვალა

| ცვლილება | ეფექტი |
|---|---|
| 10 სურათის preload → **1** (მხოლოდ hero, `fetchpriority="high"`) | LCP სურათი აღარ კონკურირებს სხვა 9 სურათთან |
| Supabase-ის `preconnect` მთავარ გვერდზე | ადრე მხოლოდ generated გვერდებზე იყო |
| Google Fonts stylesheet → `preload as=style` + `noscript` fallback | render-blocking მოთხოვნა გაქრა (index, film, video, article, documents, about) |
| `/images/*` cache: 7 დღე → **30 დღე** + `stale-while-revalidate` | ნელა ცვალებადი არტვორკი |
| `/assets/*` — უცვლელად `immutable` (Vite hash) | versioned რესურსი |
| HTML და JSON — უცვლელად | დროული განახლება შენარჩუნებულია |

**არ შეიცვალა:** დიზაინი, ანიმაციები, გადასვლები, ვიდეოს დაკვრა, Smart TV (`tv.js`),
ანალიტიკა და Speed Insights (sempling 10% / privacy guard).

## 17.3 შედეგი — ლაბორატორია

| გვერდი | Perf | LCP | CLS | TBT | A11y | BP | SEO |
|---|---|---|---|---|---|---|---|
| მთავარი, მობილური (იგივე არაკომპრესირებული სერვერი) | **83** | 4.5 s | 0 | 10 ms | 100 | 96 | 100 |
| მთავარი, მობილური (gzip, როგორც Vercel) | **97** | 2.6 s | 0 | 10 ms | 100 | 96 | 100 |
| მთავარი, დესკტოპი (gzip) | **99** | 1.0 s | 0 | 0 ms | 100 | 96 | 100 |
| ფილმის გვერდი, მობილური (gzip) | **97** | 2.5 s | 0.002 | — | 100 | 96 | 100 |

მიზნები: დესკტოპი 95+ — ✅ 99; მობილური 90+ — ✅ 97; A11y 100 — ✅;
SEO 100 — ✅; LCP ≤2.5 s — ⚠️ 2.5–2.6 s (ზღვარზე); CLS ≤0.1 — ✅ 0–0.002.

**BP 96 — მხოლოდ ლოკალურად.** ერთადერთი ჩავარდნილი აუდიტია `errors-in-console`:
Cloudflare-ის beacon-ს 127.0.0.1-დან CORS ბლოკავს. production დომენზე ეს შეცდომა
არ არსებობს; ეს ვერ დავადასტურე deploy-ის გარეშე.

## 17.4 PSI-ის პუნქტები

| PSI შენიშვნა | სტატუსი |
|---|---|
| Cache lifetimes (5,686 KiB) | **პროვაიდერის მხარე.** Supabase Storage აბრუნებს `cache-control: private, no-cache`; საიტი თავის ფაილებს სწორად კეშავს |
| Image delivery (296 KiB) | **პროვაიდერის მხარე.** Supabase transform endpoint = HTTP 403 (ფასიანი დანამატი). build არ ცვლის storage-ს |
| Render-blocking (160 ms) | ✅ გამოსწორდა (ფონტები ასინქრონულია) |
| LCP request discovery | ✅ ერთი preload + `fetchpriority="high"` |
| LCP breakdown | TTFB 1.5 ms, load delay 12 ms, load 45 ms, render 79 ms |
| Legacy JavaScript | არ გენერირდება — Vite გამოსცემს მხოლოდ ESM-ს |
| DOM size | 1,025 ელემენტი — ნორმაში |
| Third-party | მხოლოდ Google Fonts (არაავტორიტეტულია ბლოკირებისთვის) |
| Layout shift | 0 (მთავარი), 0.002 (ფილმი) |

## 17.5 კონტენტის ქმედება — მძიმე სურათები

`node scripts/report-heavy-images.mjs 300` (მხოლოდ კითხულობს):

- 109 სურათი, **22,750 KiB** ჯამში.
- 12 ფაილი ≥300 KiB — ყველა `title_image` PNG (1.0–1.95 MiB).
- ყველაზე მძიმე: `video_title_1789976811875.png` (1,950 KiB),
  `movie_title_1789636933013.png` (1,863 KiB), `movie_title_1791390040312.png` (1,835 KiB).

ეს ფაილები ბაზაშია და არა კოდში. საჭიროა მფლობელის ნებართვა გადაექსპორტებისთვის
(WebP, quality 70–80). სკრიპტი მხოლოდ სიას ბეჭდავს; არაფერს ტვირთავს.

## 17.6 ველის მეტრიკა

რეალური მომხმარებლის მონაცემები (INP, ველის LCP) ამ ეტაპზე არ არის საკმარისი.
ამიტომ INP-ის მიზანს (≤200 ms) ვერ ვადასტურებ; ლაბორატორიაში TBT არის 0–40 ms.

## 17.7 ტესტები

| შემოწმება | შედეგი |
|---|---|
| `npm run build` | 0 |
| `npm run seo:verify` | 0 — ახალი წესები: ≤1 სურათის preload, `fetchpriority="high"`, ფონტი არ ბლოკავს, LCP სურათი არ არის lazy, cache-ის წესები |
| `seo/validate-schema.mjs` | 172 გვერდი, 867 კვანძი, 0 შეცდომა |
| `npm run seo:test` | 0 |

---

# Phase 9 — ავტომატური SEO და რეგრესიის ტესტები

- **ბრენჩი:** `audit/phase-1-baseline`; deploy არ გაკეთებულა; production კონტენტი არ შეცვლილა.
- ყველა ტესტი მუშაობს იზოლირებულ fixture-ზე (`/tmp`, in-memory ან docker კონტეინერი).

## 18.1 ერთი ბრძანება

`npm test` = `build` → `seo:verify` → 9 იზოლირებული ტესტი.
შედეგი: **0** (126 PASS ხაზი, 172 გვერდი, 67 ვიდეო URL).

| ტესტი | რას ამტკიცებს | შედეგი |
|---|---|---|
| `seo:verify` + `validate-schema` | canonical, სათაური, აღწერა, `lang`, `h1`, alt, შიდა ბმულები, sitemap ↔ გვერდი, VideoObject | 0 |
| `test-automation` | ახალი კონტენტი, რედაქტირება, unpublish, წაშლა, live marker | 0 |
| `test-publishing-coverage` (ახალი) | ყველა კონტენტის ტიპი + დუბლიკატი + URL სტაბილურობა | 0 |
| `test-rebuild` | HMAC, replay, cooldown, lease, Preview იზოლაცია | 0 |
| `test-speed-insights` | privacy (DNT/GPC), sempling, bot | 0 |
| `test-indexnow` | ხელმოწერა, URL ფილტრი, cooldown, ერთი მოთხოვნა | 0 |
| `test-video-seo` | VideoObject/საჯარო HTML/კერძო გამორიცხვა | 0 |
| `test-catalog-status` | 8 იზოლირებული admin შენახვა, ეპიზოდების შენარჩუნება | 0 |
| `test-social` | OG/Twitter სურათები, 1200×630, SSRF დაცვა, legacy redirect | 0 |
| `test-top10-db` | top-10 მიგრაცია, 16 კონკურენტი, უფლებები (PGlite) | 0 |
| `publishing:test:hmac` (docker) | durable outbox, Vault, pg_net, RLS, scheduler | 0 |

## 18.2 ახალი ტესტი — `seo/test-publishing-coverage.mjs`

ამოწმებს, რომ ახალი ან შეცვლილი კონტენტი **ავტომატურად** იღებს ყველაფერს:

- ფილმი, დოკუმენტური, ანიმაცია, სერიალი + 2 სეზონი/ეპიზოდი, მოკლე ვიდეო, სტატია.
- უნიკალური URL, canonical, სათაური, აღწერა, `lang="ka"`, `og:locale`, OG სურათი.
- XML-ის escaping (`&`, `<` სათაურში) და დუბლიკატი `<loc>`-ის არარსებობა.
- `lastmod` = ჩანაწერის რეალური თარიღი (არა build-ის დრო).
- სახელის შეცვლა → **იგივე URL**; წაშლა/unpublish → გვერდი, sitemap და legacy route ქრება.

## 18.3 გამოსწორებული ხარვეზები

| ხარვეზი | ადრე | ახლა |
|---|---|---|
| sitemap `lastmod` | 7 / 172 | **163 / 172** (დანარჩენი 9 სტატიკური გვერდია) |
| `llms.txt` მოკლე ვიდეოები | `[undefined](...)` | რეალური სათაურები |
| ერთი ბრძანება მთლიანი სუიტისთვის | არ არსებობდა | `npm test` |
| `lastmod` დაცვის წესი | არ არსებობდა | არავალიდური/მომავლის თარიღი = ჩავარდნა |

## 18.4 რაც ვერ შემოწმდა — ღია შეზღუდვები

1. **ბრაუზერის UI ტესტები ავტომატურად არ მუშაობს.** `playwright` პაკეტი არ არის
   დაინსტალირებული (`MODULE_NOT_FOUND`). ამიტომ არ არის ავტომატურად დადასტურებული:
   desktop/mobile ნავიგაცია, Smart TV პულტის ნავიგაცია, ვიდეოს დაკვრა, ეპიზოდის არჩევა,
   admin UI, სურათის ატვირთვა. ეს ფუნქციები კოდში არ შეცვლილა Phase 9-ში.
2. **ავტორიზაცია** ნაწილობრივ დადასტურებულია: DB fixture ამტკიცებს, რომ anon და
   არა-admin როლი უარყოფილია; HMAC/Preview წესები — `test-rebuild`. მაგრამ admin
   გვერდის რეალური login ნაკადი ბრაუზერის ტესტის გარეშე არ დადასტურდა.
3. **`npm run lint` = 2** — 9 უკვე არსებული შეცდომა React კომპონენტებში (Top5Coverflow,
   TopRankRail, CatalogApp, GenreRail, StudioRail). Phase 9-ის შეცვლილ ფაილებში
   ტიპის შეცდომა აღარ არის.
4. **ველის მეტრიკა** (INP, ველის LCP) — საკმარისი რეალური მონაცემი არ არის.

## 18.5 შენარჩუნებული გარანტიები

- HMAC ხელმოწერა, replay დაცვა, durable outbox, 3600 წმ cooldown, lease — უცვლელი;
  ერთი publication notification → მაქსიმუმ ერთი deploy hook (`PASS` ტესტებში).
- IndexNow: ერთი ჩაწერა → ერთი მოთხოვნა, cooldown და URL allowlist უცვლელი.
- კერძო/მონახაზი კონტენტი არასდროს ხვდება HTML-ში, sitemap-ში ან llms.txt-ში.
