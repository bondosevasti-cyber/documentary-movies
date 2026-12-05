# შესრულებული ლოკალური შემოწმებები

Production საწყისია `5569c81a9b952f9eda3b40aeb3575e88a0f1ee23`; ცვლილებები დამოუკიდებელ `codex/episode-video-tv-social` branch-ზეა. HMAC branch-ის კოდი და სამუშაო ფაილები ხელუხლებელია.

ადრე ეპიზოდების არჩევანი ტექსტური იყო, ადმინის save მხოლოდ ოთხ episode ველს ინახავდა, ხოლო TV-ის capture-handler მოთამაშის handler-მდე აჩერებდა კლავიშებს. Cross-origin iframe-ში ფოკუსირებული კლავიშები მშობელ დოკუმენტში ვერ გადადის. Play/Pause-ის კოდების არასწორი გაერთიანება და ვიდეოს დაწყებამდე UI კონტროლების ხელმიუწვდომლობაც ხელს უშლიდა მართვას.

ახლა საერთო episode card/season კომპონენტი გამოიყენება დეტალებში, მოთამაშეში და გენერირებულ საჯარო გვერდებზე. სურათის კონტეინერი ფიქსირებულია 16:9-ზე და თავად სურათი `contain`-ით რჩება სრულად ხილული. სეზონის სახელები/რაოდენობა მონაცემებიდან მოდის; ხელმისაწვდომობა ნამდვილი video URL-ით განისაზღვრება. პროგრესი მხოლოდ მიმდინარე მოთამაშის რეალური, ცნობილი დროიდან ჩანს; ანგარიშებს შორის პროგრესის ახალი შენახვის სერვისი არ დამატებულა.

ადმინის ეპიზოდში შესაძლებელია public HTTPS URL, JPEG/PNG/WebP ატვირთვა, preview, შეცვლა/ამოღება და ცალკე social image. 5 MB, MIME+magic/decode, 8192px/32MP საზღვრები; ბრაუზერში WebP-მდე კონვერტაცია, მაქს. 1600px და 480px ვერსია, crop-ის გარეშე. ახალი ფაილები UUID სახელით, user-ID საქაღალდეში, `upsert:false`; ძველი ფაილები ავტომატურად არ იშლება. შენახვის წარუმატებლობისას უკვე ატვირთული draft ხელახლა გამოიყენება; მიტოვებული ფაილების ავტომატური წაშლა განზრახ არ ხდება.

კატალოგის მოკლე ვიდეოს ყურება პირდაპირ მოთამაშეს ხსნის. Legacy-ის view counter არსებული public anon RPC-ითაა შენარჩუნებული; service-role გასაღები ამ მონაცემებში არასოდეს გადადის. SEO landing page რჩება; legacy ბმულები canonical გვერდებზე გადადის იმავე ID/სეზონი/ეპიზოდით. გაზიარებიდან token/query/private playback state იშლება; `play=1` და `tv=0/1` ნავიგაციისთვის ინახება.

Build დროს გენერირდება 1200×630 JPEG კომპოზიციები `sharp`-ით და OFL-ლიცენზირებული ქართული შრიფტით. fetch მხოლოდ კონკრეტული DocStream Supabase-ის public movie-images/episode-images ან საკუთარი `/images` წყაროა; redirect, credentials/query, private DNS, SVG და ზედმეტი ზომები იკრძალება. უცხო HTTPS სურათი შეიძლება card-ზე გამოჩნდეს, მაგრამ social generator უსაფრთხო fallback-ს გამოიყენებს; ასეთ შემთხვევაში უმჯობესია ხელით ატვირთვა. სურათის შიგთავსის ცვლილება ახალ hash URL-ს წარმოქმნის. არასაჯარო ჩანაწერები, მათ შორის nested episode/season flags, არ გენერირდება. დაუდასტურებელი აუდიო ენა/episode წელი/ხანგრძლივობა არ იგონება.

ტესტები:

- `npm run lint`, `npm run seo:test`, `node seo/test-social.mjs`, fixture build და `npm run seo:verify` — PASS.
- ლოკალური build-ის 175 საჯარო HTML გვერდის Analytics/Speed Insights; Vercel-ზე legacy HTML template-ების ნაცვლად 308 redirect ფუნქცია მუშაობს და 172 public HTML რჩება; 10% sampling; 3 private/noindex გამორიცხულია. 172 sitemap URL, 57 video-sitemap URL. არსებული SPA მთავარი გვერდის static h1 warning უცვლელია.
- Desktop 1440×1000, mobile 390×844, TV 1920×1080: სეზონები, Arrow/Home/End კონტროლები, contain, overflow-ის არარსებობა, მიმდინარე პანელი, focus დაბრუნება, იგივე ვიდეოს node/progress შენარჩუნება — PASS.
- ორიგინალური სინთეზური MP4: რეალური დაკვრა, ±10წმ seek, Play/Pause, fullscreen, next episode — PASS. TV remote კლავიშები სიმულირებულია; ფიზიკური TV არ შემოწმებულა.
- ნამდვილი Rumble embed Chrome-ში: HTTP 200, origin/source/player_id შემოწმებით ready/state API კავშირი; წყაროს თავდაპირველი ნამდვილი click-ის შემდეგ დაკვრა და დროის წინსვლა, შემდეგ TV ArrowRight seek და MediaPause დადასტურდა. მხოლოდ ready შეტყობინების მიღებისთანავე overlay-ის ჩართვა წყაროს საწყის gesture-ს ბლოკავდა; custom კონტროლები ახლა iframe-ის რეალურად დაწყებული playback-ის შემდეგ ირთვება. Remote-only პირველი გაშვება/ყველა Rumble embed/რეკლამის სცენარი/ფიზიკური TV ჯერ არ დადასტურებულა; native controls და წყაროს გახსნა რჩება. პირდაპირ HTTP კლიენტზე ნანახი 403 ბრაუზერში არ განმეორებულა.
- Mock admin/Storage: არასწორი ფაილი/5MB უარყოფა, Save-მდე upload-ის არარსებობა, portrait/thumbnail WebP, უცნობი JSON ველების შენარჩუნება, remove — PASS. Production-ში არ ჩაწერილა.
- Network-isolated PostgreSQL 16: ახალი bucket-ის idempotence, legacy ფართო policy-ს მიუხედავად owner-boundary, anonymous უარყოფა, ძველი bucket-ის უცვლელობა — PASS. nested artwork edit არსებული durable revision-ის ცვლილებას იწვევს.
- მთავარი hero/carousel-ის CLS: თითო viewport-ზე 3×35წმ, იგივე public fixture + 800ms API delay; მაქსიმალური session-window CLS. Desktop 0.01278 → 0.01278; mobile 0.01744 → 0.01744; TV 0.00847 → 0.00847. ეს ლაბორატორიული გაზომვაა, არა რეალური მომხმარებლების p75. არსებული hero დიზაინი უცვლელია.

სრული JSON შედეგები და before/after სურათები ამავე საქაღალდეშია. იისფერი portrait/ლურჯი landscape ტექნიკური fixtures-ია; ინდივიდუალური საავტორო artwork ავტომატურად არ ჩამოტვირთულა/არ ატვირთულა.

## Production-ისთვის საჭირო ცალკე თანხმობა

`supabase/migrations/20261205020000_episode_artwork_storage.sql` მხოლოდ draft-ია. ქმნის ახალ `episode-images` bucket-სა და მისთვის პირობით owner-boundary policy-ს; არსებული content/user/storage ფაილების წაშლა ან შეცვლა არ ხდება. Production-ზე არ შესრულებულა. Hosted `postgres`-ს `storage.objects` policy-ზე supautils grant წაკითხვით დაუდასტურდა. ლოკალური fixture არ არის რეალური hosted Storage HTTP upload-ის ტესტი; ეს დასამტკიცებელი იზოლირებული გარემოთი ან approved Production smoke test-ით დასასრულებელია.

ადმინში: გახსენით სერიალი → სეზონი → ეპიზოდი → აირჩიეთ სურათი ან public URL → შეამოწმეთ preview → შეავსეთ მხოლოდ რეალურად ცნობილი duration/audio_languages → შეინახეთ სერიალი. ატვირთვა ახალ bucket-ის დამტკიცებულ აქტივაციას მოითხოვს; fallback და URL ველები ძველ ჩანაწერებთან თავსებადია.

არსებული durable outbox artwork edit-ს ატყვევებს; 3600წმ cooldown/lease/revision confirmation არ შეცვლილა. Scheduler/webhook/HMAC აქ არ აქტიურდება. მათი გარეშე metadata ხელით შემდეგ სრულ build-ზე ახლდება.

უფასო Supabase storage-ის ლიმიტია 1GB, egress 5GB cached + 5GB uncached; read-only დათვლით არსებული ფაილები დაახლოებით 53.8MB-ია (ეს არ უდრის თვის egress-ის გამოყენებას). ახალი ფასიანი სერვისი, billing, trial ან image API არ აქტიურდება. წყაროები: https://supabase.com/docs/guides/storage/pricing და https://supabase.com/docs/guides/storage/serving/bandwidth .

## სოციალური პლატფორმების შემოწმების ზღვარი

ავტომატურად მოწმდება movie, series, season, ორი სხვადასხვა episode, სხვა სეზონი, short video და article; initial HTML-ის ყველა OG/Twitter tag, canonical, JPEG ზომა/MIME, replacement/fallback და unsafe URL rejection. დაცული Preview-ის crawler-ს საჯარო წვდომა არ ექნება. Facebook/Messenger/WhatsApp/Telegram/Discord/X/LinkedIn/iMessage-ში რეალური share preview ჯერ არ დადასტურებულა; იდენტური rendering გარანტირებული არ არის.

დამტკიცებული Production release-ის შემდეგ შეიძლება canonical URL-ის განახლება Meta Sharing Debugger-ში (`https://developers.facebook.com/tools/debug/` → Scrape Again) და LinkedIn Post Inspector-ში (`https://www.linkedin.com/post-inspector/`). სხვა პლატფორმებს საკუთარი cache აქვთ; თვითნებური token/query გაზიარების ნაცვლად canonical URL გამოიყენეთ. Artwork-ის ახალი hash URL image cache-ის გაჭედვას ამცირებს, მაგრამ პლატფორმის page cache-ს თავისით ვერ აუქმებს.

Vercel Preview-ზე HTTP ტესტმა გამოავლინა filesystem-ის პრიორიტეტი: სტატიკური legacy HTML rewrite-ს ფარავდა. Vercel build-ში სამი legacy HTML source/template აღარ გამოიცემა duplicate public asset-ად; იგივე URL-ებს არსებული `/api/legacy` rewrite ემსახურება. ლოკალური/dev fallback და გენერირებული canonical გვერდები რჩება. Production build-ის revision/სრული კატალოგის safeguards უცვლელია.
