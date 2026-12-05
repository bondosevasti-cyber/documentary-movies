> ისტორიული დოკუმენტი: ძველი deployment/security ინსტრუქციები არ გამოიყენოთ. მოქმედია [DEPLOYMENT_ORDER_KA.md](DEPLOYMENT_ORDER_KA.md) და საბოლოო ფაქტობრივი verification.

# HMAC უსაფრთხოების და ავტომატური გამოქვეყნების დაყენება

## ⚠️ მნიშვნელოვანი გაფრთხილება

**ეს ინსტრუქცია არის Production-ის მეორე ეტაპი და მოითხოვს ცალკე დამტკიცებას.**

HMAC ავტომატიზაცია:
- ✅ გაზრდის უსაფრთხოებას (შეუძლებელია replay attacks)
- ✅ ავტომატურად გამოაქვეყნებს SEO landing pages
- ⚠️ **არ გაააქტიუროთ ჩემი ცალკე თანხმობის გარეშე**

ამ ეტაპის გამოქვეყნებამდე:
1. დაეკითხეთ ტექნიკურ ხელმძღვანელს
2. გადაამოწმეთ არსებული webhook-ების სტატუსი
3. შეასრულეთ read-only ტესტები

---

## 📋 რას აკეთებს HMAC სისტემა?

### უსაფრთხოება

1. **HMAC-SHA256 ხელმოწერა** — თითოეული rebuild request ხელმოწერილია საიდუმლო გასაღებით
2. **Timestamp + Nonce** — თავს არიდებს replay attacks-ს
3. **Durable Replay Protection** — თითოეული nonce მხოლოდ ერთხელ გამოიყენება
4. **Constant-time Comparison** — თავს არიდებს timing attacks-ს

### ავტომატიზაცია

1. **Scheduler** — cron job ამოწმებს ყოველ საათში არის თუ არა ახალი გამოსაქვეყნებელი კონტენტი
2. **Webhook** — Scheduler აღძრავს Vercel serverless ფუნქციას
3. **Durable Outbox** — თითოეული გამოქვეყნების მცდელობა რეგისტრირდება
4. **Cooldown** — 3600 წამიანი ინტერვალი თავიდან აიცილებს დუბლირებას

---

## 🔐 ეტაპი 1: Supabase Vault-ის დაყენება

### 1.1. HMAC საიდუმლო გასაღების გენერაცია

**ლოკალურად გააგენერირეთ გასაღები:**

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

**მაგალითი:**
```
qX7vZ9kR3mL8nT5pW2hF6yJ4sD1gA0cV8bN3xM7wQ2e=
```

**⚠️ არ გაუზიაროთ ეს გასაღები არავის და არ ჩასვათ Git-ში!**

### 1.2. Supabase Dashboard-ში Vault-ის შექმნა

1. გახსენით: https://supabase.com/dashboard
2. შედით თქვენი DocStream პროექტში
3. მარცხენა მენიუში აირჩიეთ **Project Settings**
4. აირჩიეთ **Vault** ან **Secrets** (ზუსტი სახელი დამოკიდებულია Supabase ვერსიაზე)

### 1.3. ახალი Secret-ის დამატება

**თუ გაქვთ Vault UI:**

1. დააჭირეთ **New Secret**
2. **Name:** `rebuild_hmac_key`
3. **Value:** ჩასვით ზემოთ გენერირებული გასაღები
4. **Description:** "HMAC key for authenticated rebuild webhook"
5. დააჭირეთ **Save**

**თუ არ გაქვთ Vault UI (ძველი Supabase ვერსია):**

გაუშვით SQL Editor-ში:

```sql
-- WARNING: Replace 'YOUR_GENERATED_KEY_HERE' with your actual key
INSERT INTO vault.secrets (name, secret)
VALUES ('rebuild_hmac_key', 'YOUR_GENERATED_KEY_HERE')
ON CONFLICT (name) DO UPDATE SET secret = EXCLUDED.secret;
```

### 1.4. Vault-ის შემოწმება

```sql
SELECT name, created_at 
FROM vault.secrets 
WHERE name = 'rebuild_hmac_key';
```

**მოსალოდნელი შედეგი:**
```
name:               rebuild_hmac_key
created_at:         2024-12-05 15:30:00+00
```

**⚠️ არასოდეს გაუშვათ:** `SELECT secret FROM vault.secrets` — ეს გამოაჩენს საიდუმლო გასაღებს!

---

## 🗄️ ეტაპი 2: Database Migration (HMAC Tables)

### 2.1. მიგრაციამდე შემოწმება

```sql
-- Check if hmac_replay_guard table already exists
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name = 'hmac_replay_guard';
```

**მოსალოდნელი:** `0 rows` (ჯერ არ არსებობს)

### 2.2. HMAC Migration-ის გაშვება

**ფაილის მისამართი:**
```
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/supabase/migrations/20261205010000_rebuild_hmac.sql
```

1. გახსენით ფაილი ტექსტურ რედაქტორში
2. დააკოპირეთ მთელი SQL კოდი
3. Supabase SQL Editor-ში ჩასვით
4. გაუშვით

**მოსალოდნელი შედეგი:**
```
Success. No rows returned
```

### 2.3. Migration-ის შემდგომი შემოწმება

```sql
-- Verify hmac_replay_guard table
SELECT 
  table_name,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_name = 'hmac_replay_guard'
ORDER BY ordinal_position;
```

**მოსალოდნელი სტრუქტურა:**
```
nonce           | text                     | PRIMARY KEY
seen_at         | timestamp with time zone | NOT NULL
consumed_at     | timestamp with time zone |
lease_until     | timestamp with time zone |
lease_holder    | text                     |
```

```sql
-- Verify rebuild_outbox table
SELECT 
  table_name,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_name = 'rebuild_outbox'
ORDER BY ordinal_position;
```

**მოსალოდნელი სტრუქტურა:**
```
id              | uuid                     | PRIMARY KEY
content_id      | uuid                     | NOT NULL
revision        | text                     | NOT NULL
queued_at       | timestamp with time zone | NOT NULL
claimed_at      | timestamp with time zone |
completed_at    | timestamp with time zone |
lease_until     | timestamp with time zone |
lease_holder    | text                     |
result          | text                     |
```

```sql
-- Verify stored functions exist
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'check_hmac_signature',
    'acquire_rebuild_lease'
  );
```

**მოსალოდნელი:**
```
check_hmac_signature  | FUNCTION
acquire_rebuild_lease | FUNCTION
```

---

## ⏰ ეტაპი 3: Supabase Scheduler-ის დაყენება

### 3.1. Scheduler-ის შემოწმება (Pre-Activation)

```sql
-- Check if cron extension is available
SELECT * FROM pg_extension WHERE extname = 'pg_cron';
```

**თუ 0 rows:**

Supabase-ის Free Tier-ში `pg_cron` ხელმისაწვდომია, მაგრამ გააქტიურება იზრდება Pro გეგმაზე. 

**ალტერნატივა (Free Tier):**
- გამოიყენეთ Vercel Cron Jobs
- ან GitHub Actions workflow

### 3.2. Scheduler SQL-ის გაშვება (Pro Tier Only)

**ფაილის მისამართი:**
```
/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/studio-prisma-web/seo/scheduler-setup.sql
```

```sql
-- Enable pg_cron extension (Pro/Team plan required)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule hourly rebuild check
SELECT cron.schedule(
  'rebuild-watcher',
  '0 * * * *',  -- Every hour at :00
  $$
  SELECT net.http_post(
    url := 'https://www.docstream.live/api/rebuild',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Supabase-Cron', 'true'
    ),
    body := jsonb_build_object(
      'source', 'scheduler',
      'timestamp', extract(epoch from now())
    )
  )
  $$
);
```

### 3.3. Scheduler-ის შემოწმება

```sql
-- View scheduled jobs
SELECT jobid, schedule, command, nodename, nodeport, active
FROM cron.job
WHERE jobname = 'rebuild-watcher';
```

---

## 🔗 ეტაპი 4: Vercel Environment Variables

### 4.1. Vercel Dashboard-ში შესვლა

1. გახსენით: https://vercel.com/dashboard
2. შედით **documentary-movies** პროექტში
3. გადადით **Settings** > **Environment Variables**

### 4.2. HMAC Key-ის დამატება

**Variable Name:**
```
REBUILD_HMAC_KEY
```

**Value:**
```
(ჩასვით იგივე გასაღები, რაც Supabase Vault-ში შეინახეთ)
```

**Environments:**
- ✅ Production
- ✅ Preview
- ✅ Development

დააჭირეთ **Save**.

### 4.3. Supabase URL და Key-ის შემოწმება

დარწმუნდით, რომ Vercel-ში უკვე არსებობს:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

---

## 🌐 ეტაპი 5: Webhook-ის ტესტირება (ხელით)

### 5.1. HMAC Signature-ის გენერაცია (Test Script)

**Local Terminal:**

```bash
cd "/home/mate/Documents/ფილმების საიტი /ფილმების საიტი/studio-prisma-web/seo/fixtures"

# Edit hmac-start.sh and replace YOUR_KEY with the actual key
bash hmac-start.sh
```

ეს გენერირებს ვალიდურ HMAC signature-ს.

### 5.2. Manual Webhook Test

**cURL ტესტი:**

```bash
curl -X POST https://www.docstream.live/api/rebuild \
  -H "Content-Type: application/json" \
  -H "X-Signature: sha256=YOUR_GENERATED_SIGNATURE" \
  -H "X-Timestamp: 1234567890" \
  -H "X-Nonce: test-nonce-12345" \
  -d '{
    "content_id": "test",
    "revision": "manual-test",
    "source": "manual"
  }'
```

**მოსალოდნელი შედეგი:**
```json
{
  "status": "queued",
  "lease_id": "..."
}
```

ან:

```json
{
  "status": "cooldown",
  "next_available_at": "2024-12-05T16:30:00Z"
}
```

### 5.3. Outbox-ის შემოწმება

```sql
SELECT 
  id,
  content_id,
  revision,
  queued_at,
  claimed_at,
  completed_at,
  result
FROM rebuild_outbox
ORDER BY queued_at DESC
LIMIT 5;
```

---

## ✅ ეტაპი 6: სრული ინტეგრაციის ტესტი

### 6.1. ადმინ პანელში კონტენტის შეცვლა

1. გახსენით: https://www.docstream.live/admin.html
2. შეცვალეთ რომელიმე ფილმის სათაური
3. დააჭირეთ **Save Changes**

### 6.2. Scheduler-ის მოლოდინი

Scheduler გაეშვება შემდეგ საათზე (`:00` წუთზე).

**ან ხელით გააქტიურეთ:**

```bash
curl -X POST https://www.docstream.live/api/rebuild \
  -H "Content-Type: application/json" \
  -H "X-Supabase-Cron: true" \
  -d '{
    "source": "manual-trigger",
    "timestamp": 1234567890
  }'
```

### 6.3. Rebuild Logs-ის შემოწმება

```sql
SELECT 
  content_id,
  revision,
  queued_at,
  completed_at,
  result
FROM rebuild_outbox
WHERE completed_at IS NOT NULL
ORDER BY completed_at DESC
LIMIT 10;
```

### 6.4. Generated Page-ის შემოწმება

გახსენით:
```
https://www.docstream.live/movie/YOUR_MOVIE_SLUG.html
```

დარწმუნდით, რომ:
- [ ] გვერდი არსებობს
- [ ] სათაური განახლებულია
- [ ] Open Graph metadata სწორია

---

## 🛑 ეტაპი 7: გამორთვა (საჭიროების შემთხვევაში)

### Scheduler-ის გამორთვა

```sql
-- Disable cron job without deleting
UPDATE cron.job
SET active = false
WHERE jobname = 'rebuild-watcher';
```

### Scheduler-ის სრული წაშლა

```sql
SELECT cron.unschedule('rebuild-watcher');
```

### Webhook-ის დროებით გათიშვა

Vercel-ში:
1. Settings > Environment Variables
2. `REBUILD_HMAC_KEY`-ის წაშლა ან გამორთვა

ეს გახდის ყველა webhook request-ს არავალიდურს.

---

## 📊 მონიტორინგი და Troubleshooting

### ხშირი პრობლემები

#### 1. "Invalid signature"

**მიზეზი:** HMAC key Vercel-სა და Supabase-ში განსხვავებულია

**გამოსწორება:**
1. Supabase Vault-ში შეამოწმეთ: `SELECT name FROM vault.secrets WHERE name = 'rebuild_hmac_key'`
2. Vercel Settings-ში შეამოწმეთ `REBUILD_HMAC_KEY`
3. დარწმუნდით, რომ ორივე იგივეა

#### 2. "Nonce already used"

**მიზეზი:** Replay attack protection დაბლოკა მოთხოვნას

**გამოსწორება:**
- ეს არის სასურველი ქცევა — თითოეული nonce მხოლოდ ერთხელ გამოიყენება
- ხელახლა გაგზავნისას გამოიყენეთ ახალი nonce

#### 3. Scheduler არ გააქტიურდა

**მიზეზი:** pg_cron მხოლოდ Pro Tier-ზე მუშაობს

**ალტერნატივა:**
- გამოიყენეთ Vercel Cron Jobs (vercel.json-ში)
- ან GitHub Actions workflow

```json
// vercel.json
{
  "crons": [{
    "path": "/api/rebuild",
    "schedule": "0 * * * *"
  }]
}
```

#### 4. Cooldown აბლოკავს გამოქვეყნებას

**მიზეზი:** ბოლო გამოქვეყნებიდან ჯერ არ გასულა 3600 წამი

**გამოსწორება:**
- მოიცადეთ 1 საათი
- ან SQL-ში ხელით გაასუფთავეთ cooldown:

```sql
-- CAUTION: Only for testing/debugging
UPDATE rebuild_outbox
SET completed_at = NOW() - INTERVAL '2 hours'
WHERE id = 'YOUR_LEASE_ID';
```

---

## 🔒 უსაფრთხოების Best Practices

1. **არასოდეს გაუზიაროთ HMAC key-ი** — არც Git-ში, არც screenshot-ში
2. **არ გამოიყენოთ იგივე key რამდენიმე გარემოში** — Production და Staging-ს უნდა ჰქონდეთ განსხვავებული keys
3. **Regular Key Rotation** — შეცვალეთ HMAC key-ი 90 დღეში ერთხელ
4. **Monitor Replay Attempts** — თვალყური ადევნეთ `hmac_replay_guard` table-ს

```sql
-- Check for suspicious replay attempts
SELECT 
  nonce,
  seen_at,
  consumed_at,
  COUNT(*) as attempts
FROM hmac_replay_guard
WHERE seen_at > NOW() - INTERVAL '24 hours'
GROUP BY nonce, seen_at, consumed_at
HAVING COUNT(*) > 1;
```

---

## ✅ საბოლოო Checklist

HMAC სისტემის სრული გააქტიურების შემდეგ:

- [ ] Supabase Vault-ში `rebuild_hmac_key` შექმნილია
- [ ] `hmac_replay_guard` table არსებობს
- [ ] `rebuild_outbox` table არსებობს
- [ ] `check_hmac_signature()` function მუშაობს
- [ ] Vercel-ში `REBUILD_HMAC_KEY` დაყენებულია
- [ ] Scheduler გააქტიურებულია (ან Vercel Cron)
- [ ] Manual webhook test გაიარა
- [ ] ადმინ პანელიდან კონტენტის შეცვლის შემდეგ ავტომატურად გამოქვეყნდა
- [ ] Cooldown (3600 წამი) მუშაობს
- [ ] არავითარი error Vercel Logs-ში

**🎉 HMAC უსაფრთხოების სისტემა სრულად გააქტიურებულია!**

---

## 📞 დახმარება

პრობლემის შემთხვევაში:

1. შეამოწმეთ Vercel Logs: Vercel Dashboard > documentary-movies > Logs
2. შეამოწმეთ Supabase Logs: Supabase Dashboard > Logs > API
3. გაუშვით: `SELECT * FROM rebuild_outbox ORDER BY queued_at DESC LIMIT 10`

დამატებითი რესურსები:
- Supabase Vault Documentation: https://supabase.com/docs/guides/database/vault
- Vercel Environment Variables: https://vercel.com/docs/concepts/projects/environment-variables
- pg_cron Documentation: https://github.com/citusdata/pg_cron

