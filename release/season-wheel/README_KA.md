# სეზონის ეპიზოდების Wheel Carousel

Branch: `codex/season-episode-wheel`; საწყისი commit: `0fad220`.

მომხმარებლის მოცემული React wheel-ის პრინციპი ინტეგრირებულია ნამდვილ Vite პროექტში, `src/components/ui/wheel-carousel.tsx`-ში. გამოყენებულია არსებული React/TypeScript და `motion/react`; დამატებითი პაკეტები, shadcn CLI ან ახალი theme provider საჭირო არ გახდა. კომპონენტის ფერები DocStream-ის არსებულ მუქ/მინის დიზაინს ემთხვევა. ფოტოები მხოლოდ არსებული episode/series მონაცემებიდან მოდის; Unsplash-ის demo მონაცემები არ გამოიყენება.

სერიალის მთავარ გვერდზე, player-ის episode panel-ში და სტატიკურ season/episode გვერდებზე არის ფოტო + ბორბლისებრი სია. გადახვევა/drag/კლავიატურა მხოლოდ არჩევანს ცვლის. დაკვრა იწყება „ყურება“ ღილაკით ან Enter-ით. იგივე მიმდინარე ეპიზოდის დადასტურება player-ს ხელახლა არ ტვირთავს. სეზონის ღილაკები მონაცემებიდან ივსება.

ადმინში: სერიალი → სეზონი → „ამ სეზონის ეპიზოდების ფოტოს ფორმატი“ → 16:9 ჰორიზონტალური ან 9:16 ვერტიკალური. ველი ერთხელაა თითო სეზონზე და იმავე სეზონის ყველა ეპიზოდს გადაეცემა. Episode upload preview-ც შესაბამის ჩარჩოში ჩანს. სურათი contain-ით რჩება სრულად ხილული, არ იჭრება/იწელება. სოციალური კომპოზიციების არსებული 1200×630 ფორმატი უცვლელია.

შენახვა: `movies.seasons[].artwork_aspect` მნიშვნელობით `16:9` ან `9:16`. ახალი SQL migration არ სჭირდება; ძველი მონაცემები 16:9-ს იყენებს. სეზონების/ეპიზოდების სხვა უცნობი ველები, ID-ები და video URL-ები ინახება. ახალი episode ავტომატურად სეზონის პარამეტრს იღებს.

React wheel იტვირთება მოთხოვნისას მხოლოდ იქ, სადაც ეპიზოდების სია არსებობს. სტატიკური SEO ტექსტი/canonical ბმულები რჩება საწყის HTML-ში. Module-load-ის წარუმატებლობისას fallback ბარათები მუშაობს. არ იცვლება publishing/HMAC კოდი ან Production მიგრაციები.

## შემოწმება

- `npm --prefix studio-prisma-web run lint` და fixture build — PASS.
- `npm --prefix studio-prisma-web run seo:test`, `seo:verify`, `node studio-prisma-web/seo/test-social.mjs` — PASS.
- Desktop/mobile/TV browser: სეზონების ფილტრაცია; ორივე aspect; wheel/keyboard; autoplay-ის არარსებობა; იგივე ეპიზოდის player node-ის შენარჩუნება; panel focus restoration; overflow/page error-ის არარსებობა.
- იზოლირებული editor: ფორმატი ერთხელ თითო სეზონზე, არცერთ episode-ში დამატებითი format ველი, უცნობი JSON ველებისა და video URL-ის შენარჩუნება. Production-ში არაფერი შენახულა/ატვირთულა.
- Mobile Chrome CDP touch gesture: swipe არჩევს შემდეგ ეპიზოდს; URL/დაკვრა არ იცვლება. Static season enhancement და module-ის ერთჯერადი ჩატვირთვა მუშაობს; unrelated article გვერდი wheel-ს არ ტვირთავს.
- ფიზიკურ Smart TV-ზე შემოწმება არ ჩატარებულა; TV კლავიშები სიმულირებულია. Rumble iframe browser test-ში mock-ია; ახალი playback API შემოწმება ამ ცვლილებაში არ ჩატარებულა.

Browser ტესტების გასამეორებლად გამოიყენეთ public catalogue JSON snapshot (`movies`, `short_videos`, `articles`, `article_categories`) გარემოს ცვლადით `WHEEL_FIXTURE` და ადგილობრივი build/preview, default `http://127.0.0.1:4183`. Test snapshot-ში მხოლოდ memory-ში ენიშნება ორ სეზონს 9:16/16:9; live ჩანაწერების ცვლილება არ ხდება.

```sh
SEO_FIXTURE_FILE=/absolute/path/snapshot.json npm --prefix studio-prisma-web run build
npm --prefix studio-prisma-web run preview -- --host 127.0.0.1 --port 4183
WHEEL_FIXTURE=/absolute/path/snapshot.json node release/season-wheel/test-browser.mjs
node release/season-wheel/test-touch.mjs
```

`results.json`, `touch-results.json` და PNG სურათები ასახავს ლოკალურ იზოლირებულ ტესტს. ადრინდელი Admin RLS release ბლოკერები ამ UI ცვლილებაში არ შესწორებულა; Production deploy/მიგრაციები/main merge/automation არ შესრულებულა. დამატებითი ხარჯი $0.
