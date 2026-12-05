# Vercel Serverless Function-ის ბილიკის შესწორება

საწყისი commit: `62bb0fcce13b7c052f209f427f8022d9073d50f3`.

Vercel-ის Git build ფუნქციის შიდა სახელში აპლიკაციის Root Directory-საც იყენებს. ძველი `studio prisma web/api/rebuild.js` შეიცავდა ჰარებს, რის გამოც build-ის შემდეგ packaging წყდებოდა `invalid_function_name` შეცდომით.

აპლიკაციის საქაღალდე გადარქმეულია `studio-prisma-web`-ად. root `package.json`-ის dev ბრძანება და მიმდინარე release ინსტრუქციების ბილიკები განახლებულია. აპლიკაციის ფაილები უცვლელია; ფარდობითი import-ები, legacy აქტივების მშობელი საქაღალდე, API handler, Vite/SEO build, TV, CLS, Analytics და 10% Speed Insights ინტეგრაცია შენარჩუნებულია. საჯარო endpoint კვლავ `/api/rebuild`-ია.

## დაცული Preview

ოფიციალური `vercel build --environment preview` შესრულდა სუფთა, მხოლოდ tracked წყაროს იზოლირებულ snapshot-ზე. მხოლოდ ლოკალურ, ignored `.vercel/project.json`-ში Root Directory იყო `studio-prisma-web`. Production საიდუმლოებები არ ჩამოტვირთულა და არ მიეწოდა build-ს ან ფუნქციას. საერთო პროექტის პარამეტრი უცვლელია. Production build-ის დამცავი შემოწმებები კოდში უცვლელია.

რეალური Build Output: `functions/api/rebuild.func/.vc-config.json`, handler `studio-prisma-web/api/rebuild.js`, runtime `nodejs24.x`, `maxDuration: 30`, ცარიელი ფუნქციის environment. `/api/rebuild` filesystem route შენარჩუნებულია; crons ცარიელია. Vite, SEO, rebuild handler-ის და Speed Insights რეგრესიული შემოწმებები წარმატებულია; გენერირებულია 16 სათაური, 89 ეპიზოდი, 42 მოკლე ვიდეო და 7 სტატია. Speed Insights ფარავს 165 საჯარო HTML გვერდს, 2 შიდა გვერდი გამორიცხულია, sampling 10%-ია.

Preview deployment ჯერ არ შექმნილა: `deploy --prebuilt --environment preview --dry` იყენებს საერთო პროექტის ძველ Root Directory-ს და უსაფრთხოდ ჩერდება მის არარსებობაზე. არ შექმნილა ცრუ ძველი საქაღალდე და არ შეცვლილა საერთო პარამეტრი. დაცული Preview-ს READY სტატუსი და დისტანციური `/api/rebuild` შემოწმება ელოდება Root Directory-ის ცვლილებაზე თანხმობას. შემდგომ Preview უნდა იყოს Vercel Authentication-ით დაცული და Production-only ხუთივე ცვლადის გარეშე.

## Production-მდე აუცილებელი თანხმობა

საერთო Vercel პროექტში Root Directory უნდა შეიცვალოს `studio prisma web` → `studio-prisma-web`. ეს ნაბიჯი საჭიროებს მომხმარებლის ცალკე თანხმობას. დანარჩენი პარამეტრები დარჩება: Framework Vite, Build `npm run build`, Install `npm install`, Output `dist`, Node `24.x`, მშობელი საქაღალდის ფაილებზე წვდომა ჩართული.

მხოლოდ ამის შემდეგ, ცალკე ნებართვით, შეიძლება ამ branch-ის main-ში fast-forward და Production build. ხუთივე Sensitive Production ცვლადი, Supabase და migration უცვლელი რჩება. scheduler და HTTP webhook-ები არ აქტიურდება.

უკან დასაბრუნებლად: Production-ზე ძველი READY deployment `dpl_EnryaFhQej8vvTbPhEGJmV2UJ2wj` შენარჩუნებულია. თუ მომავალში Root Directory შეიცვლება და საჭიროა ძველი source-ის ხელახლა build, Root Directory-ც ძველ მნიშვნელობას უნდა დაუბრუნდეს. მზა deployment-ის rollback წყაროს ხელახლა build-ს არ საჭიროებს. Production მოქმედებები კვლავ ცალკე ნებართვას მოითხოვს.
