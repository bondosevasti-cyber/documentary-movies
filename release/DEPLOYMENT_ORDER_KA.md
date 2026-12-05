# გამოქვეყნების თანმიმდევრობა - სავალდებულო წესრიგი

## ⚠️ მნიშვნელოვანი გაფრთხილება

**ეს თანმიმდევრობა სავალდებულოა!** თუ ნაბიჯები არასწორი თანმიმდევრობით შეასრულეთ, შეიძლება:
- Storage-ის წვდომის პრობლემები
- HMAC Replay Protection-ის გაუმართაობა
- Production downtime

---

## 📋 სავალდებულო თანმიმდევრობა

### ეტაპი 1: Production მდგომარეობის შემოწმება (READ-ONLY)

**ფაილი:** `release/production-precheck.sql`

**სად:** Supabase Dashboard → SQL Editor

**რატომ:** უნდა ვიცოდეთ რა არსებობს Production-ზე, სანამ რამეს შევცვლით.

**მოსალოდნელი:** 
- ✅ `episode-images` bucket არ არსებობს
- ✅ HMAC tables არ არსებობს
- ✅ `admin_users` table არ არსებობს

თუ რომელიმე უკვე არსებობს, **გაჩერდით** და გადაამოწმეთ რატომ.

---

### ეტაპი 2: Episode Artwork Storage Migration

**ფაილი:** `supabase/migrations/20261205020000_episode_artwork_storage.sql`

**სად:** Supabase Dashboard → SQL Editor

**რა ქმნის:**
- `episode-images` Storage bucket
- 5 Storage policy (isolation, upload, update, delete, public_read)

**შემოწმება:** `release/episode-storage-verify-after.sql`

**მოსალოდნელი შედეგი:**
```
episode-images | public=true | file_size_limit=5242880
5 policies: episode_artwork_*
```

**⚠️ არ გააგრძელოთ შემდეგ ეტაპზე, სანამ ეს არ იმუშავებს!**

---

### ეტაპი 3: Vercel Preview Deployment

**სად:** Terminal

```bash
git push origin codex/episode-artwork-integration
```

**შემდეგ:** Vercel Dashboard → Deployments → დაელოდეთ **READY**

**რატომ:** უნდა ვნახოთ მუშაობს თუ არა admin.html ფოტოს ატვირთვა Supabase bucket-თან.

**ტესტი:** Preview URL → `/admin.html` → ფოტოს ატვირთვის სცდა

თუ წარმატებული, გააგრძელეთ. თუ არა - Rollback (იხ. ქვემოთ).

---

### ეტაპი 4: Production Deployment

**Git Merge:**

```bash
git checkout main
git pull origin main
git merge codex/episode-artwork-integration
git push origin main
```

**Vercel:** ავტომატურად დაიწყებს deployment-ს

**დაელოდეთ:** Vercel Dashboard → READY სტატუსი

**ტესტი:** https://www.docstream.live/admin.html → ფოტოს ატვირთვა

---

### ეტაპი 5: HMAC Migration (არჩევითი - ცალკე დამტკიცება)

**⚠️ ეს ეტაპი საჭიროებს ცალკე ტექნიკურ დამტკიცებას!**

**არ გააქტიუროთ** ჩემი ცალკე თანხმობის გარეშე.

**თანმიმდევრობა:**

1. **Vault Secret:** შექმენით `rebuild_hmac_key`
2. **HMAC Migration:** `supabase/migrations/20261205010000_rebuild_hmac.sql`
3. **Vercel Env Var:** `REBUILD_HMAC_KEY` დაყენება
4. **Manual Test:** webhook ხელით გაშვება
5. **Scheduler:** pg_cron ან Vercel Cron (Pro Tier)

**დეტალური ინსტრუქცია:** `release/HMAC_AUTOMATION_SETUP_KA.md`

---

### ეტაპი 6: Admin Roles Migration (არჩევითი)

**ფაილი:** `supabase/migrations/20261205025000_admin_roles.sql`

**რას ამატებს:**
- `admin_users` table
- `is_admin()` function
- RLS policies admin_users-ზე

**რატომ არჩევითია:**
- Base migration უკვე იზოლირებს ფაილებს user ID-ით
- ეს ამატებს დამატებით შეზღუდვას "მხოლოდ ადმინისტრატორებს შეუძლიათ ატვირთვა"
- საჭიროებს first admin user-ის ხელით დამატებას

**გამოიყენეთ მხოლოდ თუ:**
- გნებავთ database-level admin enforcement
- მზად ხართ admin_users table-ის მენეჯმენტისთვის

---

## 🔄 Rollback თანმიმდევრობა

### თუ პრობლემა წარმოიშვა ეტაპ 3-ზე (Preview):

```bash
# უბრალოდ არ გააკეთოთ Production deployment
# Preview branch წაშლა არ არის საჭირო
```

### თუ პრობლემა წარმოიშვა ეტაპ 4-ზე (Production):

**1. Vercel Rollback (დაუყოვნებლივ):**
- Dashboard → Deployments → წინა READY → Promote to Production

**2. Git Revert (შემდეგ):**
```bash
git checkout main
git revert -m 1 HEAD
git push origin main
```

**3. Supabase Storage Rollback (საჭიროების შემთხვევაში):**
```sql
-- გაუშვით release/episode-storage-rollback.sql
-- ეს შლის policies-ს მაგრამ არა bucket-ს და ფაილებს
```

### თუ პრობლემა წარმოიშვა ეტაპ 5-ზე (HMAC):

**1. Scheduler გამორთვა:**
```sql
UPDATE cron.job SET active = false WHERE jobname = 'rebuild-watcher';
```

**2. Vercel Env Var წაშლა:**
- Dashboard → Settings → Environment Variables → `REBUILD_HMAC_KEY` → Delete

**3. HMAC Tables წაშლა (საჭიროების შემთხვევაში):**
```sql
DROP TABLE IF EXISTS public.hmac_replay_guard CASCADE;
DROP TABLE IF EXISTS public.rebuild_outbox CASCADE;
```

---

## ✅ Verification Checklist

### ეტაპ 2-ის შემდეგ:
- [ ] `episode-images` bucket არსებობს
- [ ] 5 storage policy არსებობს
- [ ] ძველი buckets უცვლელია

### ეტაპ 3-ის შემდეგ:
- [ ] Preview deployment READY
- [ ] Admin panel ხსნის
- [ ] ფოტოს ატვირთვა მუშაობს Preview-ზე
- [ ] არავითარი error Vercel Logs-ში

### ეტაპ 4-ის შემდეგ:
- [ ] Production deployment READY
- [ ] https://www.docstream.live/admin.html ხსნის
- [ ] ფოტოს ატვირთვა მუშაობს Production-ზე
- [ ] საჯარო გვერდებზე ფოტოები ჩანს
- [ ] ძველი ფუნქციები მუშაობს (ფილმები, ვიდეოები, სტატიები)

### ეტაპ 5-ის შემდეგ (თუ გააქტიურეთ):
- [ ] Vault secret არსებობს
- [ ] HMAC tables არსებობს
- [ ] Webhook manual test გავიდა
- [ ] Scheduler მუშაობს (თუ გააქტიურეთ)
- [ ] Cooldown (3600 sec) მუშაობს

---

## 📞 დახმარება

თუ რომელიმე ნაბიჯზე პრობლემა წარმოიშვა:

1. **გაჩერდით** და არ გააგრძელოთ შემდეგ ეტაპზე
2. წაიკითხეთ: `release/DEPLOYMENT_INSTRUCTIONS_KA.md`
3. გაუშვით შესაბამისი verification SQL
4. შეამოწმეთ Vercel Logs: Dashboard → Logs
5. შეამოწმეთ Supabase Logs: Dashboard → Logs → API

**კრიტიკული პრობლემის შემთხვევაში:**
- Vercel Rollback (წინა deployment-ის Promote)
- Supabase Rollback (policies-ის წაშლა)
- არ წაშალოთ ატვირთული ფაილები Storage-იდან

**არასოდეს გამოიყენოთ:**
- `git reset --hard`
- `git push --force`
- Production SQL-ში `DROP TABLE` ან `TRUNCATE` პირდაპირ

---

**გმადლობთ რომ მიჰყვებით ამ თანმიმდევრობას!** ❤️

