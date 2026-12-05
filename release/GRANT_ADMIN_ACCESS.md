# ადმინისტრატორის უფლებების მინიჭება

## ⚠️ მნიშვნელოვანი

ეს ინსტრუქცია გამოიყენება **მხოლოდ ერთხელ** - პირველი ადმინისტრატორის დასამატებლად.

შემდეგი ადმინისტრატორების დამატება უკვე შესაძლებელია ადმინ პანელიდან (როცა ეს ფუნქცია განვითარდება) ან SQL-ით.

---

## 📋 ნაბიჯები

### 1. იპოვეთ თქვენი User ID

**Supabase Dashboard:**
1. გახსენით: https://supabase.com/dashboard
2. შედით თქვენს DocStream პროექტში
3. მარცხენა მენიუში: **Authentication** → **Users**
4. იპოვეთ თქვენი email
5. დააჭირეთ user-ზე → დააკოპირეთ **User UID** (UUID ფორმატში)

**მაგალითი:**
```
abc12345-6789-4def-g012-hijklm345678
```

---

### 2. მიანიჭეთ Admin უფლებები

**Supabase SQL Editor:**

```sql
-- შეცვალეთ 'YOUR_USER_ID' და 'YOUR_EMAIL' თქვენი რეალური მონაცემებით

INSERT INTO public.admin_users (user_id, email, notes)
VALUES (
  'YOUR_USER_ID',           -- თქვენი User UID აქ ჩასვით
  'YOUR_EMAIL',              -- თქვენი email
  'Initial admin user - granted on YYYY-MM-DD'
);
```

**მაგალითი:**
```sql
INSERT INTO public.admin_users (user_id, email, notes)
VALUES (
  'abc12345-6789-4def-g012-hijklm345678',
  'admin@docstream.live',
  'Initial admin user - granted on 2024-12-05'
);
```

**გაუშვით** ეს SQL Supabase SQL Editor-ში.

**მოსალოდნელი შედეგი:**
```
INSERT 0 1
```

---

### 3. შეამოწმეთ Admin სტატუსი

**გაუშვით:**

```sql
-- ნახეთ ყველა admin
SELECT 
  user_id,
  email,
  granted_at,
  notes
FROM public.admin_users;
```

**მოსალოდნელი შედეგი:**
```
user_id                                | email               | granted_at | notes
---------------------------------------|---------------------|------------|-------------------
abc12345-6789-4def-g012-hijklm345678   | admin@docstream.live| 2024-12-05 | Initial admin user
```

---

### 4. შეამოწმეთ Admin ფუნქცია

**ჯერ გამოდით** Supabase Dashboard-იდან და **შედით ხელახლა** admin email-ით.

**შემდეგ გაუშვით:**

```sql
SELECT public.is_admin();
```

**მოსალოდნელი შედეგი:**
```
is_admin
--------
true
```

თუ `false`-ს გიჩვენებთ, დარწმუნდით რომ:
- შესული ხართ იმავე email-ით რომლითაც `admin_users` table-ში დაამატეთ
- session განახლებულია (logout + login)

---

### 5. შეამოწმეთ Admin Panel-ის წვდომა

**გახსენით:**
```
https://www.docstream.live/admin.html
```

**ან Preview URL:**
```
https://your-preview.vercel.app/admin.html
```

1. შედით თქვენი admin email-ით
2. ახლა უნდა იყოთ ავტორიზებული ადმინისტრატორი
3. შეგიძლიათ ფილმების, სერიალების, ეპიზოდების მართვა
4. შეგიძლიათ ფოტოების ატვირთვა

---

## 🔐 მომავალში სხვა ადმინისტრატორების დამატება

### SQL-ით (ადმინისტრატორის მიერ)

ადმინისტრატორებს შეუძლიათ სხვა ადმინისტრატორების დამატება SQL-ით:

```sql
-- New admin user
INSERT INTO public.admin_users (user_id, email, notes, granted_by)
VALUES (
  'NEW_USER_ID',
  'newadmin@docstream.live',
  'Added by admin@docstream.live',
  'YOUR_ADMIN_USER_ID'  -- თქვენი user_id
);
```

### Admin Panel-იდან (მომავლის ფუნქცია)

მომავალში შესაძლოა დაემატოს ადმინ პანელში სექცია "User Management":
- ნახოს ყველა user
- მოძებნოს user email-ით
- მიანიჭოს admin უფლებები
- გააუქმოს admin უფლებები

ეს ფუნქცია ამჟამად არ არის იმპლემენტირებული.

---

## ❌ Admin უფლებების გაუქმება

თუ რომელიმე ადმინისტრატორს გნებავთ უფლებები გამოერიცხოთ:

```sql
-- გაუქმება user_id-ით
DELETE FROM public.admin_users
WHERE user_id = 'USER_ID_TO_REMOVE';

-- ან email-ით
DELETE FROM public.admin_users
WHERE email = 'admin_to_remove@docstream.live';
```

**⚠️ გაფრთხილება:** 
- ბოლო ადმინისტრატორის წაშლის შემდეგ ვერავინ ვერ დაამატებს ახალს!
- ყოველთვის დარწმუნდით რომ მინიმუმ 1 ადმინისტრატორი რჩება

---

## 🔍 Troubleshooting

### "INSERT conflict - user_id already exists"

**პრობლემა:** ეს user უკვე ადმინია.

**გამოსწორება:** შეამოწმეთ:
```sql
SELECT * FROM public.admin_users WHERE email = 'your@email.com';
```

### "is_admin() returns false"

**პრობლემა:** Session არ განახლდა.

**გამოსწორება:**
1. Supabase Dashboard-იდან გამოდით (Log out)
2. შედით ხელახლა იმავე admin email-ით
3. გაუშვით `SELECT public.is_admin();` ხელახლა

### "Insufficient privilege to INSERT"

**პრობლემა:** თქვენ არ ხართ ადმინისტრატორი და ცდილობთ სხვისი დამატებას.

**გამოსწორება:** 
- მხოლოდ უკვე არსებულ ადმინისტრატორებს შეუძლიათ ახალი ადმინების დამატება
- პირველი ადმინისტრატორი უნდა დაამატოთ Supabase Dashboard-ის SQL Editor-იდან (service_role privilegeებით)

---

## 📋 Summary Checklist

გამოქვეყნების შემდეგ:

- [ ] თქვენი User ID გაარკვიეთ Authentication → Users-ში
- [ ] `INSERT INTO admin_users` გაუშვით თქვენი მონაცემებით
- [ ] `SELECT * FROM admin_users;` - დაადასტურეთ ჩანაწერი
- [ ] Logout + Login თქვენი admin email-ით
- [ ] `SELECT public.is_admin();` - უნდა დააბრუნოს `true`
- [ ] admin.html გახსენით და შეამოწმეთ წვდომა მუშაობს

**🎉 ახლა ხართ ავტორიზებული ადმინისტრატორი!**

