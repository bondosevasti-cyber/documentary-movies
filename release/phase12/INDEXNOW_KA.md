# IndexNow-ის ჩართვა, შემოწმება და შეჩერება

ისტორიული ინსტრუქცია IndexNow-ის მიგრაციისა და ჩართვისთვის. 2026-12-11-ს Production აქტივაცია შესრულდა მფლობელის თანხმობით. მიმდინარე მდგომარეობა, გამოყენებული მიგრაცია და შემოწმებები მოცემულია [Phase 15-ის ანგარიშში](../phase15/RESULTS_KA.md).

## როგორ მუშაობს

Production build ქმნის `indexnow-snapshot.json`-ს გამოქვეყნების იმავე revision-ით, რომელსაც rebuild იყენებს. snapshot შეიცავს sitemap-ის საჯარო, ინდექსირებად მისამართებსა და მათი შინაარსის ჰეშებს. ნახვების მრიცხველი და პოპულარობის მიხედვით რეკომენდაციების გადაადგილება შეტყობინებას არ ქმნის. პირველი snapshot მხოლოდ საწყის მდგომარეობას აფიქსირებს. მომდევნო ცვლის რიგს URL-ის დამატების, შინაარსის ცვლილების ან გაქრობისას. თითო URL-ის უახლესი მდგომარეობა რიგში ერთ ჩანაწერად რჩება.

არსებული ხელმოწერილი `docstream-publish-drain` ყოველ 5 წუთში ამოწმებს გამოქვეყნებულ revision-ს. IndexNow-ის ცალკე lease, nonce და შედეგი rebuild-ის რიგში არაფერს ცვლის. `/api/indexnow` იღებს HMAC-ით დამოწმებულ URL ფილტრს უკვე რიგში მყოფი ცვლილებებისთვის. scheduler-ს მეორე cron ან webhook არ ემატება.

ერთდროულად მხოლოდ ერთი worker იღებს პარტიას, მაქსიმუმ 50 URL-ს. საერთო შეზღუდვაა ერთი პარტია წუთში და მიღებული URL-ის ექვსსაათიანი cooldown. შეცდომის შემდეგ დაყოვნება 5 წუთიდან ორმაგდება და მაქსიმუმ 6 საათს აღწევს. შეწყვეტილი worker-ის lease 90 წამში იწურება. გაუქმებული ხელსაწყოს შედეგი სხვა lease-ს ვერ დაასრულებს. upstream timeout-ის ან upstream-მიღებასა და DB დადასტურებას შორის ჩავარდნისას შესაძლებელია ხელახალი გაგზავნა, რადგან IndexNow გარედან შესრულებულ მოთხოვნებს idempotency key-ით არ ადასტურებს.

რიგიდან გაქრობილი URL იგზავნება მხოლოდ დადასტურებულ HTTP 410-ზე, თუ მისამართი ადრე საჯარო snapshot-ში იყო. ჩვეულებრივი 404 შესაძლოა ახლად გასაიდუმლოებულ მისამართსაც ეკუთვნოდეს, ამიტომ ასეთი URL არ იგზავნება. 200/noindex, private, admin, Preview და უცხო დომენიც გამორიცხულია. [Bing-ის ინსტრუქცია](https://www.bing.com/webmasters/help/bing-content-removal-tool-cb6c294d)

## დამტკიცების შემდეგ

1. Supabase-ში გადაამოწმეთ არსებული cron-ის სახელი, ინტერვალი და ბოლო წარმატებული გაშვება. ასევე გადაამოწმეთ, რომ Production-ზე მოქმედი Vercel Deploy Hook შეთანხმებულ Git ბრენჩს აშენებს. ჩაიწერეთ `www.docstream.live`-ის მიმდინარე READY deployment ID, რათა საჭიროებისას ზუსტად ამ ვერსიაზე დაბრუნდეთ. არც nonce და არც webhook ბრძანებები/ლოგები საიდუმლო მნიშვნელობებით არ გამოიტანოთ.
2. გამოიყენეთ მხოლოდ `supabase/migrations/20261211010000_durable_indexnow.sql`. მიგრაცია იწყება გამორთული მდგომარეობით. გადაამოწმეთ ცხრილები და RPC ქვემოთ მოცემული მხოლოდ წაკითხვის მოთხოვნებით.
3. გამოსცადეთ შეთანხმებული SHA დაცულ Preview-ზე, შემდეგ გააშვებინეთ ახალი Production build. `indexnow-snapshot.json`-ის revision `rebuild-version.json`-ს უნდა დაემთხვეს, ხოლო `robots.txt` და sitemap წესები შემოწმდეს.
4. მხოლოდ დამტკიცებულ Production გარემოში დაამატეთ `INDEXNOW_AUTO=1` და საჭირო build გააკეთეთ. დააყენეთ `enabled=true` ქვემოთ. გამოიყენება არსებული Production HMAC და სერვერული Supabase გასაღები. Preview-ში ეს პარამეტრები არ გადაიტანოთ.
5. ერთი არსებული cron ციკლის შემდეგ შეამოწმეთ baseline-ის შექმნა და თავდაპირველად ცარიელი რიგი. პირველი უფლებამოსილი, ბუნებრივი კონტენტ ცვლილების შემდეგ შეამოწმეთ ვებგვერდის revision, რიგის მიღება და კლება. ხელოვნური ცვლილება ან მთელი sitemap-ის წინასწარ გაგზავნა საჭირო არ არის.

```sql
select enabled, generation, (select count(*) from jsonb_object_keys(snapshot)) as paths, next_batch_at,
       lease_until > now() as active_lease
from docstream_private.indexnow_control;

select pending, count(*), min(next_at), max(attempts)
from docstream_private.indexnow_queue group by pending;

select has_function_privilege('anon', 'public.docstream_claim_indexnow(bigint,jsonb,text,bigint,text[])', 'execute') as anon,
       has_function_privilege('authenticated', 'public.docstream_claim_indexnow(bigint,jsonb,text,bigint,text[])', 'execute') as authenticated,
       has_function_privilege('service_role', 'public.docstream_claim_indexnow(bigint,jsonb,text,bigint,text[])', 'execute') as service_role;

-- მხოლოდ ჩართვის ცალკე დამტკიცების შემდეგ.
update docstream_private.indexnow_control set enabled=true where id;
```

## Rollback

`update docstream_private.indexnow_control set enabled=false where id;` აჩერებს ახალ პარტიებს და ინახავს რიგს. დაელოდეთ მიმდინარე პარტიის lease-ის დასრულებას. თუ აპლიკაციის დაბრუნებაც საჭიროა, გამოიყენეთ ჩართვამდე დაფიქსირებული READY deployment ID. მუშაობის განახლებისას შექმენით ახალი build მიმდინარე კოდიდან, რათა მის snapshot-ს ახალი generation ჰქონდეს. დამატებითი DDL rollback მხოლოდ ცალკე თანხმობით გამოიყენეთ.
