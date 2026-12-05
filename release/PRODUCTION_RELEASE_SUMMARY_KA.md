# DocStream — საბოლოო release-ის ტექნიკური შეჯამება

მოქმედი პროცედურა: [DEPLOYMENT_ORDER_KA.md](DEPLOYMENT_ORDER_KA.md). ძველი „ყველა ტესტი გავლილია/Production მზადაა“ დასკვნები გაუქმებულია რეალური ბოლო verification-ის სასარგებლოდ.

შესწორებული ბლოკერები:

- არარსებული `published` სვეტის გამოყენება ამოღებულია. Existing public-read policy-ები შენარჩუნებულია.
- `admin_users` policy აღარ კითხულობს საკუთარ ცხრილს პირდაპირ; გამოიყენება არარეკურსიული definer helper.
- INSERT/UPDATE/DELETE-ის RESTRICTIVE boundaries ძველ ფართო permissive policies-საც ზღუდავს; იგივე პრინციპი გამოიყენება movie-images/episode-images Storage-ზე. სხვა buckets არ შეცვლილა.
- Client-ს role assignment არ შეუძლია. Owner-მა დაადასტურა არსებული Auth UUID და grant ტრანზაქციულად შესრულდა.
- HMAC აუცილებელია endpoint-ის release-მდე; raw secret არასოდეს არის pg_net header/body/log-ში. Scheduler/webhook აქტივაცია ხდება მხოლოდ დამოწმებული Production-ის შემდეგ.

ინტეგრაცია მოიცავს დასრულებულ episode artwork/player/SEO/social/TV ფუნქციებსა და ბოლო season-wide 9:16/16:9 wheel UI-ს. Public pages-ზე Analytics/Speed Insights 10%-იანი sampling და privacy guards შენარჩუნებულია. Admin გვერდებზე telemetry არ ემატება.

მიგრაციების ფაქტობრივი შესრულება, ბოლო SHA/deployment, ნამდვილი hosted upload და automation E2E შედეგები ჩაიწერება `final-production/RESULTS_KA.md`-ში მხოლოდ წარმატებული რეალური შემოწმების შემდეგ. ფიზიკური TV, field telemetry და სოციალური პლატფორმების rendering ავტომატურად დადასტურებულად არ ითვლება.
