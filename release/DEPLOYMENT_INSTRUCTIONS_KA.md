> ისტორიული დოკუმენტი: ძველი deployment/security ინსტრუქციები არ გამოიყენოთ. მოქმედია [DEPLOYMENT_ORDER_KA.md](DEPLOYMENT_ORDER_KA.md) და საბოლოო ფაქტობრივი verification.

# DocStream.live — ეპიზოდების ფოტოების ფუნქციის გამოქვეყნება

## 📋 მიმოხილვა

ეს ინსტრუქცია აღწერს როგორ გამოვაქვეყნოთ ეპიზოდების ფოტოების ატვირთვის ფუნქცია Production-ზე.

**რა იცვლება:**
- ✅ ადმინისტრაციის პანელში გამოჩნდება ეპიზოდის ფოტოს ატვირთვის შესაძლებლობა
- ✅ Supabase-ში შეიქმნება `episode-images` Storage bucket
- ✅ ფოტოები ავტომატურად გარდაიქმნება WebP ფორმატში
- ✅ გაუმჯობესდება ეპიზოდების ვიზუალური დიზაინი
- ✅ Smart TV პულტით სრულად იმართება
- ✅ სოციალური გაზიარება თითოეული ეპიზოდისთვის ცალკე
- ✅ შენარჩუნებულია ყველა HMAC უსაფრთხოების გაუმჯობესება

**რა არ შეიცვლება:**
- ❌ არსებული ფილმები და სერიალები
- ❌ ძველი Storage buckets
- ❌ მომხმარებლის წინა მხრიდან საიტის გამოყენება

**დამატებითი ხარჯი:** $0 (Supabase-ის Free Tier-ის ფარგლებში)

---

## 🔐 წინაპირობები

- [ ] Supabase Dashboard-ზე წვდომა
- [ ] Vercel Dashboard-ზე წვდომა
- [ ] GitHub repository-ზე write წვდომა
- [ ] ადმინისტრატორის უფლებები DocStream.live პროექტზე

---

## 📦 ეტაპი 1: Git ცვლილებების გადამოწმება

### 1.1. მიმდინარე მდგომარეობის შემოწმება

```bash
cd "/home/mate/Documents/ფილმების საიტი /ფილმების საიტი"
git status
git log --oneline -5
```

**მოსალოდნელი შედეგი:**
```
On branch codex/episode-artwork-integration
```

### 1.2. ცვლილებების ნახვა

```bash
git diff codex/hmac-durable-publishing codex/episode-artwork-integration --name-only
```

**ძირითადი ფაილები:**
- `admin.html` — ადმინ პანელში ფოტოს ატვირთვის UI
- `episode-artwork.js` — ფოტოს ატვირთვის ლოგიკა
- `episode-artwork.css` — ფოტოს ატვირთვის სტილები
- `episode-ui.js`, `episode-ui.css` — ეპიზოდების გაუმჯობესებული UI
- `supabase/migrations/20261205020000_episode_artwork_storage.sql` — Storage bucket

### 1.3. Build-ის ტესტირება

```bash
cd studio-prisma-web
npm run lint
npm run build
```

**მოსალოდნელი შედეგი:**
```
✓ built in 3.25s
[seo] generated ... pages
dist/episode-artwork.css    0.90 kB
dist/episode-artwork.js     9.1 kB
```

---

## 🗄️ ეტაპი 2: Supabase Storage-ის მომზადება

### 2.1. Supabase Dashboard-ში შესვლა

1. გახსენით: https://supabase.com/dashboard
2. შედით თქვენი DocStream პროექტში
3. მარცხენა მენიუში აირჩიეთ **SQL Editor**

### 2.2. მიგრაციამდე შემოწმება (Read-Only)

ჩასვით და გაუშვით შემდეგი SQL:

```sql
-- Read-only verification query: Run BEFORE migration
-- This checks the current state of storage buckets and policies
-- Expected: episode-images bucket should NOT exist yet

-- Check if episode-images bucket already exists
SELECT 
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
WHERE id = 'episode-images';

-- Expected result: 0 rows (bucket does not exist yet)
```

**მოსალოდნელი შედეგი:** `0 rows` (bucket-ი ჯერ არ არსებობს)

**თუ bucket უკვე არსებობს:** 
- ⚠️ გააგრძელების წინ გადაამოწმეთ მისი კონფიგურაცია
- დარწმუნდით, რომ არ არის სხვა აგენტის მიერ შექმნილი

### 2.3. Storage Bucket-ის შექმნა

**ფაილის მისამართი:**
```
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/supabase/migrations/20261205020000_episode_artwork_storage.sql
```

**SQL Editor-ში:**

1. გახსენით ზემოთ მითითებული ფაილი თქვენი ტექსტურ რედაქტორში
2. დააკოპირეთ მთელი SQL კოდი
3. Supabase SQL Editor-ში ჩასვით კოდი
4. დააჭირეთ **Run** ღილაკს

**მოსალოდნელი შედეგი:**
```
Success. No rows returned
```

### 2.4. მიგრაციის შემდგომი შემოწმება

გაუშვით შემდეგი SQL:

```sql
-- Verify bucket configuration
SELECT 
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
WHERE id = 'episode-images';
```

**მოსალოდნელი შედეგი:**
```
id:                episode-images
name:              episode-images
public:            true
file_size_limit:   5242880
allowed_mime_types: {image/jpeg, image/png, image/webp}
```

### 2.5. Policies-ის შემოწმება

```sql
-- Verify episode-images policies exist
SELECT 
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE tablename = 'objects' 
  AND schemaname = 'storage'
  AND policyname LIKE 'episode_artwork%'
ORDER BY policyname;
```

**მოსალოდნელი შედეგი:** 5 policy უნდა არსებობდეს:
```
episode_artwork_delete       | permissive  | {authenticated} | DELETE
episode_artwork_isolation    | restrictive | {public}        | *
episode_artwork_public_read  | permissive  | {public}        | SELECT
episode_artwork_update       | permissive  | {authenticated} | UPDATE
episode_artwork_upload       | permissive  | {authenticated} | INSERT
```

### 2.6. Storage Bucket-ის ვიზუალური შემოწმება

1. Supabase Dashboard-ში გადადით **Storage** სექციაში
2. უნდა გამოჩნდეს `episode-images` bucket
3. დააჭირეთ bucket-ზე
4. შეამოწმეთ:
   - Public: ✅ Yes
   - File size limit: 5 MB
   - Allowed MIME types: image/jpeg, image/png, image/webp

**✅ Supabase Storage მზადაა!**

---

## 🚀 ეტაპი 3: Vercel Preview-ის შექმნა

### 3.1. Git Branch-ის Push

```bash
cd "/home/mate/Documents/ფილმების საიტი /ფილმების საიტი"
git push origin codex/episode-artwork-integration
```

### 3.2. Vercel Dashboard-ში Preview-ის შემოწმება

1. გახსენით: https://vercel.com/dashboard
2. შედით **documentary-movies** პროექტში
3. გადადით **Deployments** ტაბზე
4. მოძებნეთ `codex/episode-artwork-integration` branch-ის deployment
5. დაელოდეთ **READY** სტატუსს (1-3 წუთი)

### 3.3. Preview URL-ის გახსნა

1. დააჭირეთ deployment-ზე
2. დააჭირეთ **Visit** ღილაკს
3. გახსნით Preview URL (მაგ: `https://documentary-movies-xyz.vercel.app`)

### 3.4. Preview-ში ტესტირება

#### 3.4.1. ადმინ პანელში შესვლა

```
https://documentary-movies-xyz.vercel.app/admin.html
```

1. შედით თქვენი Supabase ანგარიშით
2. აირჩიეთ რომელიმე სერიალი (მაგ: "დრაკონების ფრენა")
3. დააჭირეთ **Edit** ღილაკს

#### 3.4.2. ეპიზოდის ფოტოს ატვირთვის ტესტი

1. გახსენით სეზონი და ეპიზოდი
2. უნდა ჩანდეს ორი ახალი სექცია:
   - **ეპიზოდის სურათი / პოსტერი** (მთავარი ფოტო)
   - **გაზიარების ცალკე სურათი (არჩევითი)** (social media-სთვის)

3. **ფაილის ატვირთვის ტესტი:**
   - დააჭირეთ "ატვირთვა" ღილაკს
   - აირჩიეთ JPEG, PNG ან WebP სურათი (მაქს. 5 MB)
   - წინასწარი ნახვა უნდა გამოჩნდეს
   - სტატუსი: "მზადაა — აიტვირთება სერიალის შენახვისას"

4. **URL-ის მითითების ტესტი:**
   - ალტერნატიულად, ჩასვით HTTPS სურათის URL
   - წინასწარი ნახვა უნდა განახლდეს

5. **შენახვის ტესტი:**
   - დააჭირეთ **Save Changes**
   - თუ Supabase bucket სწორად არის დაყენებული, ფოტო აიტვირთება
   - თუ bucket არ არსებობს, ნახავთ: `HTTP 400 — Bucket not found`

**✅ თუ ფოტო წარმატებით აიტვირთა, Preview მუშაობს სწორად!**

---

## 📱 ეტაპი 4: სრული ტესტირების რეგრესია

### 4.1. Desktop ბრაუზერი

#### ფილმების გვერდი
```
https://documentary-movies-xyz.vercel.app/
```
- [ ] Hero carousel ჩაირთვება
- [ ] ფილმების კარდები გამოჩნდება
- [ ] "დამატებითი ინფორმაცია" ღილაკი მუშაობს

#### სერიალის გვერდი
```
https://documentary-movies-xyz.vercel.app/watch.html?id=YOUR_SERIES_ID
```
- [ ] სეზონების selector მუშაობს
- [ ] ეპიზოდების cards ლამაზად ჩანს
- [ ] თითოეულ ეპიზოდზე ჩანს ფოტო (თუ ატვირთეთ)
- [ ] ეპიზოდის არჩევისას ვიდეო ჩაირთვება

#### ვიდეო პლეიერი
```
https://documentary-movies-xyz.vercel.app/watch.html?id=YOUR_SERIES_ID&season=1&episode=1
```
- [ ] ვიდეო ჩაირთვება
- [ ] ვიდეოს ქვემოთ ჩანს ეპიზოდების პანელი
- [ ] მიმდინარე ეპიზოდი გამოყოფილია
- [ ] შეგიძლიათ სხვა ეპიზოდზე გადასვლა

#### მოკლე ვიდეო
```
https://documentary-movies-xyz.vercel.app/video.html?id=YOUR_SHORT_VIDEO_ID
```
- [ ] ვიდეო პირდაპირ ჩაირთვება
- [ ] არ არის ზედმეტი "მეტი ინფორმაცია" ღილაკი
- [ ] View counter მუშაობს

### 4.2. Mobile ბრაუზერი

Chrome-ში გახსენით DevTools (F12) და ჩართეთ Mobile Emulation:

- [ ] Hero carousel swipe მუშაობს
- [ ] ეპიზოდების cards touch-ით აირჩევა
- [ ] სეზონების selector ლამაზად ჩანს mobile-ზე
- [ ] ვიდეო პლეიერი სრულად ჩაირთვება

### 4.3. Smart TV სიმულაცია (Keyboard)

Chrome-ში გახსენით სერიალის გვერდი და გამოიყენეთ კლავიატურა:

- [ ] Tab / Shift+Tab — ფოკუსის გადაადგილება
- [ ] Enter — ეპიზოდის არჩევა
- [ ] Space — Play/Pause
- [ ] Arrow Left / Right — 10 წამით გადახვევა
- [ ] Escape — Fullscreen-იდან გასვლა

### 4.4. სოციალური გაზიარების ტესტი

გახსენით Facebook/Twitter Sharing Debugger:

**Facebook Debugger:**
```
https://developers.facebook.com/tools/debug/
```

**Twitter Card Validator:**
```
https://cards-dev.twitter.com/validator
```

ტესტი გაუკეთეთ:
- [ ] მთავარ გვერდს
- [ ] კონკრეტულ ფილმს
- [ ] კონკრეტულ სერიალს
- [ ] კონკრეტულ ეპიზოდს (სეზონი + ეპიზოდის ნომრით)
- [ ] მოკლე ვიდეოს

**მოსალოდნელი Open Graph metadata:**
- `og:image` — სწორი ფოტო
- `og:title` — სათაური (სერიალის სახელი, სეზონი, ეპიზოდის ნომერი)
- `og:description` — ეპიზოდის აღწერა
- `og:url` — canonical URL

**✅ თუ ყველა ტესტი გაიარა, Production-ისთვის მზად ვართ!**

---

## 🌐 ეტაპი 5: Production-ზე გამოქვეყნება

### 5.1. Main Branch-ზე Merge

```bash
cd "/home/mate/Documents/ფილმების საიტი /ფილმების საიტი"
git checkout main
git pull origin main
git merge codex/episode-artwork-integration
```

### 5.2. Main-ის Push

```bash
git push origin main
```

### 5.3. Vercel Production Deployment

1. გახსენით Vercel Dashboard
2. გადადით **documentary-movies** > **Deployments**
3. `main` branch-ის deployment უნდა დაიწყოს ავტომატურად
4. დაელოდეთ **READY** სტატუსს (1-3 წუთი)

### 5.4. Production-ის შემოწმება

```
https://www.docstream.live/admin.html
```

1. შედით ადმინ პანელში
2. აირჩიეთ რომელიმე სერიალი
3. გახსენით ეპიზოდი
4. ახლა უნდა ჩანდეს:
   - **ეპიზოდის სურათი / პოსტერი**
   - **გაზიარების ცალკე სურათი (არჩევითი)**

5. ატვირთეთ რეალური ფოტო
6. შეინახეთ
7. გახსენით სერიალის საჯარო გვერდი:
```
https://www.docstream.live/watch.html?id=YOUR_SERIES_ID
```

**✅ თუ ეპიზოდის ფოტო ჩანს, გამოქვეყნება წარმატებულია!**

---

## 🔄 Rollback (პრობლემის შემთხვევაში)

### Vercel Rollback

1. Vercel Dashboard > documentary-movies > Deployments
2. მოძებნეთ წინა READY deployment (`5569c81` commit-ი)
3. დააჭირეთ **...** მენიუს > **Promote to Production**
4. დაადასტურეთ

### Supabase Storage Rollback

გაუშვით:
```sql
BEGIN;

DROP POLICY IF EXISTS episode_artwork_public_read ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_delete ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_update ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_upload ON storage.objects;
DROP POLICY IF EXISTS episode_artwork_isolation ON storage.objects;

COMMIT;
```

**შენიშვნა:** ეს არ შლის bucket-ს და ფაილებს, მხოლოდ policies-ს. თუ გნებავთ bucket-ის სრული წაშლა, გააკეთეთ ხელით Supabase Dashboard-ში: Storage > episode-images > Settings > Delete bucket.

### Git Rollback (უსაფრთხო მეთოდი)

**არ გამოიყენოთ** `git reset --hard` და `git push --force` - ეს წაშლის ისტორიას!

**სწორი მეთოდი - Revert:**

```bash
cd "/home/mate/Documents/ფილმების საიტი /ფილმების საიტი"
git checkout main

# Revert integration merge (შექმნის ახალ commit-ს რომელიც აუქმებს ცვლილებებს)
git revert -m 1 HEAD

# Push უსაფრთხოდ (ისტორია ინახება)
git push origin main
```

ან უფრო მარტივად - უბრალოდ დააბრუნეთ წინა Vercel deployment და მოიცადეთ. შემდეგ განიხილეთ რა გააკეთოთ Git-ში.

**⚠️ მნიშვნელოვანი:** არასოდეს გამოიყენოთ `--force` push Production-ზე. ეს წაშლის commit history-ს და შეუძლებელს ხდის წინა ვერსიაზე დაბრუნებას.

---

## 📊 დამატებითი რესურსები

### SQL ფაილების მისამართები

```
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/supabase/migrations/20261205020000_episode_artwork_storage.sql
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/release/episode-storage-verify-before.sql
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/release/episode-storage-verify-after.sql
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/release/episode-storage-rollback.sql
```

### Git ინფორმაცია

- **Integration Branch:** `codex/episode-artwork-integration`
- **Source Branches:**
  - `codex/hmac-durable-publishing` (HMAC უსაფრთხოება)
  - `codex/episode-video-tv-social` (ეპიზოდების UI)

### შეკითხვები და პრობლემები

თუ რაიმე პრობლემა გაქვთ, შეამოწმეთ:

1. **Supabase bucket არ არსებობს:**
   - SQL Editor-ში გაუშვით `episode-storage-verify-after.sql`
   - თუ 0 rows, მაშინ bucket-ი არ შექმნილა — თავიდან გაუშვით migration

2. **ფოტო არ აიტვირთება:**
   - შეამოწმეთ ფაილის ზომა (მაქს. 5 MB)
   - შეამოწმეთ ფორმატი (JPEG, PNG, WebP)
   - შეამოწმეთ ხართ თუ არა authenticated Supabase-ში

3. **Preview-ში მუშაობს, Production-ზე არა:**
   - შეამოწმეთ Vercel deployment წარმატებული იყო თუ არა
   - შეამოწმეთ main branch სწორად განახლდა თუ არა
   - გაასუფთავეთ ბრაუზერის cache (Ctrl+Shift+R)

4. **ძველი ფუნქციები აღარ მუშაობს:**
   - Vercel-ში დააბრუნეთ წინა deployment
   - Git-ში გააკეთეთ rollback
   - დამიკავშირდით დეველოპერთან

---

## ✅ საბოლოო Checklist

მთლიანი გამოქვეყნების დასრულების შემდეგ:

- [ ] Supabase-ში `episode-images` bucket არსებობს
- [ ] 5 storage policy სწორად არის დაყენებული
- [ ] Vercel Production deployment **READY** სტატუსშია
- [ ] `https://www.docstream.live/admin.html` გახსნილია
- [ ] ადმინ პანელში ჩანს ეპიზოდის ფოტოს ატვირთვის ფორმა
- [ ] რეალური ფოტოს ატვირთვა მუშაობს
- [ ] საჯარო გვერდზე ჩანს ატვირთული ფოტო
- [ ] სოციალური გაზიარება ჩვენებს სწორ ფოტოს
- [ ] Mobile და Desktop ვერსიები მუშაობენ
- [ ] Smart TV კონტროლი მუშაობს (keyboard test)
- [ ] არცერთი რეგრესია არ აღმოჩენილა

**🎉 გილოცავთ! DocStream.live-ს ახლა აქვს სრული ეპიზოდების ფოტოების მენეჯმენტი!**

---

## 📞 მხარდაჭერა

პრობლემის შემთხვევაში მიმართეთ პროექტის ტექნიკურ ხელმძღვანელს ან შეამოწმეთ:

- GitHub Issues: https://github.com/bondosevasti-cyber/documentary-movies/issues
- Supabase Status: https://status.supabase.com/
- Vercel Status: https://www.vercel-status.com/

