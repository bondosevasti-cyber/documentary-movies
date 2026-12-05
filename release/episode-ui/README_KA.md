# Episode UI / TV / social preview — ტესტების გაშვება

იზოლირებული branch: `codex/episode-video-tv-social`; საწყისი Production: `5569c81a9b952f9eda3b40aeb3575e88a0f1ee23`. HMAC დამოუკიდებელ branch-ზეა.

ტესტებს სჭირდება არსებული Node/Chrome/Playwright და საჯარო კატალოგის მხოლოდ წაკითხვით მიღებული JSON snapshot (`movies`, `short_videos`, `articles`, `article_categories` მასივები). პირადი გასაღები საჭირო არ არის. Snapshot არ შედის Git-ში.

```bash
cd studio-prisma-web
npm run lint
npm run seo:test
node seo/test-social.mjs
SEO_FIXTURE_FILE=/absolute/path/catalogue.json npm run build
npm run seo:verify
npm run preview -- --host 127.0.0.1 --port 4180
```

სხვა ტერმინალში შექმენით ორიგინალური სინთეზური ვიდეო (არსებული `ffmpeg`, ფასიანი სერვისის გარეშე):

```bash
ffmpeg -f lavfi -i color=c=0x25212f:s=640x360:r=25 -f lavfi -i anullsrc=r=48000:cl=stereo -t 35 -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart /tmp/docstream-native-fixture.mp4
UI_FIXTURE=/absolute/path/catalogue.json PLAYWRIGHT_MODULE=/absolute/path/playwright node release/episode-ui/test-ui.mjs
```

Browser ტესტი fixture-ის Supabase/Storage ადაპტერს იყენებს; Production-ში არ წერს. ორი ფერადი სურათი landscape/portrait-ის ტექნიკური fixture-ებია და არა გამოქვეყნებული ეპიზოდის artwork. Rumble-ის iframe fixture არ ადასტურებს ნამდვილ Rumble playback-ს; ცალკე `test-rumble.cjs` ნამდვილ embed-ს, საწყის click-ს, API-ready/state-ს, დაკვრას, seek-სა და pause-ს ამოწმებს Production content-ის ცვლილების გარეშე. შედეგი `rumble-live-results.json`-შია.

Storage SQL fixture გაუშვით მხოლოდ ერთჯერად ლოკალურ PostgreSQL 16 კონტეინერში: დაამაუნტეთ `storage-fixture.sql` → `/fixture.sql`, ახალი draft migration → `/episode-migration.sql`, არსებული durable migration → `/durable-migration.sql`; გაუშვით `psql -v ON_ERROR_STOP=1 -f /fixture.sql`. Production-ზე ეს fixture არასოდეს გაუშვათ. `storage-test-results.txt` მოიცავს უფლებებისა და nested artwork → durable revision შემოწმებას.
