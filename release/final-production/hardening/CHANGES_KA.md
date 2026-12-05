# Reviewed release changes

Branch `codex/final-discoverability-hardening` ეფუძნება `e059a4d`-ს; აპლიკაციის TV fix `5150be0` სრულად შენარჩუნებულია, main `74f542d` მისი წინაპარია. Rumble initial API Play-ის შეზღუდვა არ გამოცხადებულა გამოსწორებულად და autoplay ექსპერიმენტი არ დამატებულა.

- იმავე React CatalogApp-ის build-time rendering, public normalized bootstrap და canonical card anchors; Vite არქიტექტურა/დიზაინი უცვლელია. Initial fetch-ის ჩავარდნისას აშენებული public snapshot რჩება.
- მთავარი აღწერა/manifest/about ყველა რეალურ კატეგორიას მოიცავს. Series HTML-ში სეზონებისა და ეპიზოდების crawlable ბმულებია JS-ის გარეშეც. Georgian/original titles ჩანს; source-less episodes არ აღწერილა watchable/dubbed-ად.
- TVSeason/TVEpisode IDs/relationships და breadcrumbs გასწორდა; dedicated episode thumbnails გამოიყენება video sitemap-ში. VideoObject/საიტზე ატვირთვის თარიღი არ იგონება row-created_at-დან. Unsupported lastmod გამოტოვებულია. Existing empty Common Side Effects S2/placeholder episode noindex რჩება; thin season sitemap-იდან ამოღებულია, URL შენარჩუნებულია.
- Parser-based `sanitize-html@2.18.2` build-only sanitizer ცვლის regex-ს: entity-obfuscated javascript URLs, SVG/events/unsafe protocols იბლოკება; არსებული სტატიების ყველა გამოყენებული semantic tag/image შენარჩუნებულია. ეს library public JS bundle-ში არ ხვდება.
- Vercel Analytics ერთი privacy-protected init-ით ყველა public HTML-ზე: DNT/GPC, private route exclusion და URL redaction. Speed Insights 10%, existing Cloudflare site retained with privacy guard and supported spa:false. No alternate collectors/blocker bypass.
- Security headers nosniff, strict-origin referrer, admin no-store/noindex/frame-denial; Preview robots disallow. Production valid/invalid routing თავდაპირველადაც სწორი იყო — catch-all rewrite არ დამატებულა.
- Vite და compatible transitive security patches, sharp0.35.6; deployed app audit 0. Local supported Node22.23.4, hosted project Node24; package Node>=22.12.

ორი validated Production migration, content DML=0: search paths ოთხ legacy function-ზე (ACL/owner/definer unchanged); restrictive article SELECT boundary (published public, verified admin sees drafts). ძველი durable/HMAC/Storage/Admin migrations არ გამეორებულა.

გავლილია lint, SEO/HMAC/telemetry tests, isolated DB replay/16-way concurrency/failure recovery, parser malicious HTML fixtures, actual all-sitemap HTTP audit, desktop/mobile/TV isolated UI და no-JS/private signals. Preview/Production identifiers და საბოლოო statuses გამოშვების შემდეგ მთავარ ანგარიშში დაემატება.
