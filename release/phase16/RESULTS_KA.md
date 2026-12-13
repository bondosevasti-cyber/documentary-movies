# DocStream · Phase 16 აუდიტის ანგარიში

2026 წლის 11 დეკემბერი, თბილისის დროით. [ოპერაციული სახელმძღვანელო](OPERATIONS_KA.md) · [შემოწმების მონაცემები](verification.json) · [ბრაუზერის შემოწმება](playback.json)

## მიგრაციების ისტორია · შეჩერებული

Supabase CLI 3.6.0-მა Production სამიზნე დაადასტურა როგორც `documentary-movies` (`azrthnztbdenebqygcmp`). რეპოზიტორიის ძველი `[inbucket]` კონფიგურაცია ამ ვერსიასთან შეუთავსებელი აღმოჩნდა. მხოლოდ წაკითხვის ბრძანებები შესრულდა დროებითი სამუშაო დირექტორიიდან, სადაც გადავიტანეთ არსებული project ref და მიგრაციების ფაილები. რეპოზიტორიის კონფიგურაცია უცვლელია.

Production-ის ორივე IndexNow ცხრილის სვეტები, ტიპები, საწყისი მნიშვნელობები, შეზღუდვები, ინდექსები, RLS და უფლებები დაემთხვა [დამტკიცებული მიგრაციის](../../supabase/migrations/20261211010000_durable_indexnow.sql) ქსელისგან იზოლირებულ PostgreSQL ნიმუშს. ორივე RPC-ის სხეულის ჰეში, არგუმენტები, დაბრუნების ტიპი, `SECURITY DEFINER`, `search_path` და როლების უფლებები ასევე ზუსტად დაემთხვა.

`20261211010000` ორივე შემოწმებაზე აკლდა. CLI-მ ამასთან ერთად აჩვენა ექვსი მხოლოდ დისტანციური და 15 მხოლოდ ლოკალური ვერსია, სამიზნე IndexNow-ის ჩათვლით. მაგალითად, `separate_catalog_top10` Production-ში `20261207095103`-ითაა აღრიცხული, ხოლო რეპოზიტორიაში `20261207000000`-ია. `harden_legacy_function_search_paths` Production-ში `20261205170122`-ითაა აღრიცხული, ხოლო რეპოზიტორიაში `20261205165654`-ია. ეს არის ისტორიის შეუსაბამობა. მოთხოვნაში მითითებული შეჩერების პირობის შესაბამისად **repair ბრძანება არ შესრულდა**.

| Production ვერსია | მიგრაცია | პირველი შემოწმება | საბოლოო შემოწმება |
|---|---|---|---|
| `20261205154830` | `docstream_rebuild_hmac_primitives` | აღრიცხული | აღრიცხული |
| `20261205154916` | `docstream_episode_storage_and_admin_authorization` | აღრიცხული | აღრიცხული |
| `20261205160927` | `docstream_activate_signed_publishing` | აღრიცხული | აღრიცხული |
| `20261205170122` | `harden_legacy_function_search_paths` | აღრიცხული | აღრიცხული |
| `20261205171115` | `restrict_unpublished_article_reads` | აღრიცხული | აღრიცხული |
| `20261207095103` | `separate_catalog_top10` | აღრიცხული | აღრიცხული |
| `20261211010000` | `durable_indexnow` | ჟურნალში არ არის | ჟურნალში არ არის |

17:16-სა და 17:19-ზე აღებული სრული ჩანაწერები და SQL-ის ჰეშები ერთმანეთს ემთხვევა. შესრულებული CLI ბრძანებები მხოლოდ წაკითხვისთვის იყო.

```bash
/home/mate/.npm/_npx/b96a6bd565c470ce/node_modules/.bin/supabase --workdir /tmp/docstream-phase16-cli.QbsdYs migration list --remote=azrthnztbdenebqygcmp
/home/mate/.npm/_npx/b96a6bd565c470ce/node_modules/.bin/supabase --workdir /tmp/docstream-phase16-cli.QbsdYs db query --remote=azrthnztbdenebqygcmp --read-only --file /tmp/docstream-phase16-schema.sql
/home/mate/.npm/_npx/b96a6bd565c470ce/node_modules/.bin/supabase --workdir /tmp/docstream-phase16-cli.QbsdYs db query --remote=azrthnztbdenebqygcmp --read-only --file /tmp/docstream-phase16-state.sql
```

სამიზნე ვერსიისთვის CLI 3.6.0-ის შემოწმებული, **გაუშვებელი** ბრძანებაა `supabase migration repair 20261211010000 --status applied --remote=azrthnztbdenebqygcmp`. ჯერ უნდა გადაწყდეს, ისტორიის არსებული სხვაობების პირობებში დასაშვებია თუ არა მხოლოდ ამ ჩანაწერის დამატება. SQL-ის განმეორებით გამოყენებასა და `db push`-ს ამ ანგარიშით ნუ დაიწყებთ. [Supabase CLI](https://supabase.com/docs/reference/cli/supabase-migration-repair)

## ავტომატიკა და SEO · დადასტურებული

- GitHub `main` და [READY Production deployment](https://vercel.com/bondosevasti-cybers-projects/documentary-movies/HaQwDCdCUtu1Yi3viWTreKk1f1WK) ემთხვევა კომიტს `80b5ffec700afe8ea063b5144c5261d0061b9fe8`. მოქმედი deployment ID არის `dpl_HaQwDCdCUtu1Yi3viWTreKk1f1WK`.
- ერთადერთი აქტიური `docstream-publish-drain` მუშაობს `*/5 * * * *`-ით. სამივე `articles`, `movies` და `short_videos` ცხრილზე აქტიურია თითო HTTP trigger და თითო ავტორიტეტული outbox trigger. 17:15-ის გაშვება წარმატებული იყო, ხელმოწერილმა worker-მა დააბრუნა HTTP 200 და `indexNow=idle`. Publishing `pending=false`, ორივე lease თავისუფალია. DB-ის დადასტურებული და ორივე საჯარო რევიზია ემთხვევა `4b3cc295-7843-4858-ab80-e85ce3b3fbf5`-ს.
- `INDEXNOW_AUTO=1` მხოლოდ Production-შია და DB-ში `enabled=true`. საწყისი snapshot შეიცავს 172 URL-ს. რიგში 0 მომლოდინე და 0 შენახული გაგზავნაა. პირველი ბუნებრივი შეტყობინება კვლავ მოლოდინშია. წინა და მიმდინარე ციკლებში უცვლელი კატალოგი არ დაიგზავნა. Phase 15-ის იზოლირებულ პარალელურ ტესტში 12 worker-იდან ერთი იღებდა პარტიას. ამ ეტაპზე გაიმეორა არსებული HMAC და IndexNow აპლიკაციის ტესტებიც, მათ შორის replay-ის უარყოფა, cooldown და retry. ანონიმური rebuild GET და IndexNow POST ორივე 401-ია.
- `robots.txt` და სამივე XML პასუხობს 200-ით. მასშია 172 canonical გვერდი, 67 ვიდეოს გვერდი და 65 სურათების sitemap გვერდი. სრული crawl და საძიებო ანგარიშების სტატუსები ამ ეტაპზე არ შემოწმებულა.

## ვიდეოს დაკვრა · დაუდასტურებელი

დესკტოპის და Pixel 7-ის ემულაციის ნიმუშები იყო **Kiss the Ground**, **Love, Death & Robots · სეზონი 1, ეპიზოდი 1** და **ახალი ჩიპი, რომელმაც ყველაფერი შეიძლება შეცვალოს**. ყველა შესაბამისი DocStream გვერდი HTTP 200-ით გაიხსნა. ეპიზოდისა და მოკლე ვიდეოს Rumble iframe-მა ორივე პროფილზე HTTP 200 დააბრუნა. ფილმის iframe დესკტოპზე დამატებით ტესტში ჩაიტვირთა, მობილურზე მისი ჩატვირთვა ტესტის დროში ვერ დადასტურდა. არცერთ ნიმუშში არ დაფიქსირებულა ვიდეოს დროის წინსვლა ან დეკოდირებული კადრი. დესკტოპზე ფილმისა და ეპიზოდის არსებული წყაროს კონტროლების ჩართვამაც ამ გარემოში დაკვრა ვერ დაადასტურა.

Smart TV-ის სიმულაციაში სეზონის გადართვა და შემდეგი/წინა ეპიზოდის არჩევა პულტის `OK`-ით მუშაობდა. ეპიზოდის iframe გაიხსნა, მაგრამ პირველი დაკვრა არ დადასტურდა. **ფიზიკური Smart TV-ის ტესტი მოლოდინშია.** ფიზიკურ მოწყობილობაზე გახსენით სერიალი, გადაამოწმეთ TV რეჟიმი, სეზონი, წინა/შემდეგი ეპიზოდის ღილაკები, წყაროს Play, დროის წინსვლა და ხმა, შემდეგ Back-ით დაბრუნება.

`v7ecof0`-ის ოფიციალურმა [Rumble embed-მა](https://rumble.com/embed/v7ecof0/) უშუალო GET-ზე ისევ **HTTP 410 Gone** დააბრუნა. ზუსტი მიზეზის სანახავად ვიდეოს მფლობელმა საკუთარ Rumble ანგარიშში უნდა შეამოწმოს კონკრეტული ვიდეოს მდგომარეობა და ოფიციალური embed. ვიდეოს ან ჩანაწერის ცვლილება არ განხორციელებულა. [Rumble-ის embed ინსტრუქცია](https://rumble.support/en/help/rumble-basics-how-to-embed-your-video) · [ვიდეოს ხილვადობა](https://rumble.support/en/help/set-video-visibility-public-unlisted-mode)

## კვოტები და პირობები

| რესურსი | მიმდინარე გამოყენება / უფასო კვოტა |
|---|---:|
| Supabase Cached Egress | **4.416 / 5 GB**, დარჩენილი **0.584 GB** |
| Supabase Egress | 0.238 / 5 GB |
| Supabase Storage | 0.815 / 1 GB |
| Supabase Database | 0.033 / 0.5 GB |
| Vercel Fast Data Transfer | 790.67 MB / 100 GB |
| Vercel Fast Origin Transfer | 8.03 MB / 10 GB |
| Vercel Function Invocations | 3.2 ათასი / 1 მილიონი |
| Vercel Active CPU | 4 წთ 43 წმ / 4 სთ |
| Vercel Provisioned Memory | 1.2 / 360 GB-სთ |

Supabase Free პერიოდი 26 დეკემბერს იცვლება. Vercel Hobby-ს მოძრავი 30-დღიანი ფანჯარა აქვს. აუდიტმა არ გამოიყენა სრული crawl, Lighthouse-ის სერია, ფასიანი სერვისი ან ახალი deployment. **დამატებითი ხარჯი $0.** [Supabase ბილინგი](https://supabase.com/docs/guides/platform/billing-on-supabase) · [Vercel Hobby კვოტები](https://vercel.com/docs/plans/hobby)

Vercel Hobby-ის პირობაა პირადი ან არაკომერციული გამოყენება. შემოწმებულ აპლიკაციაში ფასიანი წვდომის ან გადახდის მექანიზმი არ გამოვლინდა, ვიდეოები კი გარე embed-ებით იტვირთება. ბიზნესის მიზანი, Rumble ანგარიშის მონეტიზაცია და ყველა ვიდეოს გავრცელების უფლებები ტექნიკური შემოწმებით ვერ დასტურდება და მფლობელმა უნდა დაადასტუროს. არც ჰოსტინგის პარამეტრები და არც Production-ის მონაცემები შეცვლილა. [Vercel-ის გამოყენების პირობები](https://vercel.com/legal/terms) · [Supabase-ის გამოყენების პირობები](https://supabase.com/terms)
