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
