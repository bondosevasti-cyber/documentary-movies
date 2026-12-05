# DocStream — Production გამოშვების შედეგი

თარიღი: 2026-12-05. შედეგი: **გამოშვება შეჩერდა; ახალი deployment ERROR მდგომარეობაშია.** დამატებითი ხარჯი: **$0**, არსებული აქტიური Hobby გეგმა; Plus/trial/billing ცვლილება არ შესრულებულა.

## შესრულებული Git ოპერაცია

მომხმარებლის მიერ დამტკიცებული commit: `62bb0fcce13b7c052f209f427f8022d9073d50f3`. GitHub-ის `main` გადაიწია `3ddf96cc3d881816d2c2a7313578d792abed0d91`-დან ამ ზუსტ commit-მდე fast-forward push-ით. Force push და merge commit არ გამოყენებულა. Remote `main`-ის SHA შემოწმდა და ემთხვევა დამტკიცებულ commit-ს.

## გამოშვებამდე დადასტურებული წინაპირობები

- Vercel პროექტი: `documentary-movies`, ID `prj_OYUudY4IVLTJDyzlm55p7JiRbLhj`; production branch `main`.
- React/Vite, Root Directory `studio prisma web`, Build `npm run build`, Install `npm install`, Output `dist`, Node `24.x`; მშობელი დირექტორიის source files ხელმისაწვდომია.
- ხუთივე საჭირო env არსებობს მხოლოდ Production-ზე, Sensitive ტიპით: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `REBUILD_SECRET`, `REBUILD_SITE_URL`, `DEPLOY_HOOK_URL`. Secret მნიშვნელობები არ გამოჩენილა.
- Supabase durable publishing მიგრაცია დადასტურდა read-only რეჟიმში: queue/revision, სამი ტრიგერი, RPC-ები, RLS და კლიენტის როლებისთვის აკრძალული წვდომა. Build RPC service_role კონტექსტში მუშაობს.
- საწყისი რაოდენობები: 16 movie ჩანაწერი, მათ შორის 4 სერიალი; 90 ჩაშენებული ეპიზოდი; 42 short video; 7 article; 2 user account. შენახულია შინაარსის საკონტროლო fingerprint-ები, row-ების ან secrets-ის გამოტანის გარეშე.

## Rollback-ისთვის წინასწარ შენახული READY deployment

- ID: `dpl_EnryaFhQej8vvTbPhEGJmV2UJ2wj`.
- Commit: `3ddf96cc3d881816d2c2a7313578d792abed0d91`.
- Artifact: `documentary-movies-qjd1axp2f-bondosevasti-cybers-projects.vercel.app`.

## ავტომატური Production deployment და ზუსტი შეცდომა

[Deployment-ის ჩანაწერი](https://vercel.com/bondosevasti-cybers-projects/documentary-movies/7Pd12o8LYvAy2zPWxeFG6Bbm1LNo)

- ID: `dpl_7Pd12o8LYvAy2zPWxeFG6Bbm1LNo`.
- Source: Git, `main`, ზუსტად `62bb0fcce13b7c052f209f427f8022d9073d50f3`.
- Target: Production. მდგომარეობა: **ERROR**.
- Error code: `invalid_function_name`; ეტაპი: `patchBuild`.
- Vercel-ის შეტყობინება: Serverless Function-ის სახელი `studio prisma web/api/rebuild.js` შეიცავს ჰარეებს; ფუნქციის სახელში ჰარეები დაუშვებელია.

Build log-მა დაადასტურა, რომ Vite compilation დასრულდა წარმატებით (4.25 წამი), SEO-მ შექმნა 16 title, 89 indexable episode, 42 video და 7 article გვერდი; Speed Insights დაემატა 165 საჯარო HTML-ს და გამორიცხა 2 private/noindex გვერდი. დაფიქსირდა `Build Completed in /vercel/output [12s]`. შემდეგ Vercel-მა deployment-ის შეფუთვა უარყო ფუნქციის სახელის გამო. ეს განსხვავდება app build-ის, missing credential-ის ან RPC-ის შეცდომისგან. არსებული safeguard-ები არ გამორთულა.

DB-ში 90 ეპიზოდი და build-ში 89 indexable episode არსებული გენერატორის განსხვავებული დათვლებია: ყველა შენახული ეპიზოდი ავტომატურად ცალკე indexable გვერდი არ არის. მონაცემი მიგრაციით არ წაშლილა.

## საჯარო საიტის მდგომარეობა შეცდომის შემდეგ

Vercel API-ით დადასტურდა, რომ `www.docstream.live` კვლავ წინა READY deployment-ს `dpl_EnryaFhQej8vvTbPhEGJmV2UJ2wj` და ძველ `3ddf96c` commit-ს ემსახურება. მთავარი გვერდი HTTP 200-ს აბრუნებს. ახალი artifact საჯარო production ვერსიად არ ქცეულა. Rollback-ის შესრულება საჭირო არ გახდა და არ შესრულებულა.

## მოთხოვნილი post-deploy შემოწმებების სტატუსი

| შემოწმება | შედეგი |
|---|---|
| GitHub main ემთხვევა დამტკიცებულ SHA-ს | PASS |
| ახალი Production deployment READY და custom domain-ზე გამოქვეყნებულია | FAIL — ERROR, ძველი ვერსია რჩება |
| Smart TV `?tv=1` / normal `?tv=0` ახალი ვერსიის live შემოწმება | არ შესრულებულა — ახალი ვერსია live არ არის |
| ახალი SEO გვერდები, robots.txt და XML sitemap-ები production-ზე | live შემოწმება არ შესრულებულა; build-ში გენერაცია PASS |
| Speed Insights/Analytics script loading და duplicate init ახალი production ვერსიით | არ შესრულებულა — ახალი ვერსია live არ არის |
| ახალი UI/player/search/save/episode navigation production smoke test | არ შესრულებულა — ახალი ვერსია live არ არის |
| ახალი rebuild endpoint-ის unauthorized rejection production-ზე | არ შესრულებულა — ახალი ფუნქცია ვერ გამოქვეყნდა |
| არსებული საჯარო მთავარი გვერდის ხელმისაწვდომობა | PASS — HTTP 200, წინა READY deployment |

ERROR-ის დადასტურებისთანავე გამოშვების მოქმედებები შეჩერდა, მომხმარებლის მითითების შესაბამისად. სრული post-deploy ტესტირება ძველ ვერსიაზე არ ჩატარებულა, რათა ის ახალი გამოშვების დადასტურებად არ წარმოჩენილიყო.

## დარჩენილი ქმედება

საჭიროა Serverless Function-ის deployment path/name-ის ცალკე შეთანხმებული შესწორება ისე, რომ სახელი ჰარეებს აღარ შეიცავდეს, შემდეგ დაცულ Preview-ზე გადამოწმება და ახალი production მცდელობის დამტკიცება. ამ სესიაში ფაილების გადარქმევა, deployment პარამეტრების შეცვლა, ახალი code commit ან ხელახალი deploy არ შესრულებულა. `main` რჩება მომხმარებლის მიერ დამტკიცებულ `62bb0fc`-ზე.

Scheduler და HTTP webhooks **არ გააქტიურებულა**. Deploy Hook არ გამოძახებულა. დამატებითი მიგრაცია, destructive ოპერაცია ან build safeguard-ის bypass არ შესრულებულა.
