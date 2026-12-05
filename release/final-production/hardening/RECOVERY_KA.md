# $0 backup და აღდგენა

Vercel rollback კოდს/არტეფაქტს აღადგენს, არა Supabase მონაცემებს. Free Supabase-ზე dashboard daily-backup/PITR-ის ხელმისაწვდომობას არ ვვარაუდობთ და ფასიან ფუნქციას არ ვრთავთ. [ოფიციალური backup guide](https://supabase.com/docs/guides/platform/backups) Free გეგმაზე რეგულარულ CLI ექსპორტს ურჩევს; DB backup Storage ფაილების ბაიტებს არ მოიცავს.

1. უსაფრთხო კომპიუტერზე, repository-ს გარეთ შექმენით წვდომით 0700 დირექტორია, ჩართეთ `umask 077`. DB connection შეინახეთ მხოლოდ password manager/PGPASSFILE-ში (0600), სერვისი მიუთითეთ PG service file-ში. არ ჩაწეროთ პაროლი command line, Git, logs ან ჩატში.
2. `pg_dump --dbname=service=docstream-backup --format=custom --file=database.dump --exclude-table-data=vault.secrets --exclude-table-data=docstream_private.rebuild_nonces --exclude-table-data=net.http_request_queue --exclude-table-data=net._http_response --exclude-table-data=auth.sessions --exclude-table-data=auth.refresh_tokens` — წაიკითხავს DB-ს; არ ასრულებს Production DML-ს. Auth users/password hashes და private user records პირადი მონაცემებია; არტეფაქტი თავიდანვე მხოლოდ encrypted disk-ზე შეინახეთ. Vault-ის გასაღებები და deploy-hook დაცული secret manager-ის recovery ჩანაწერებში ცალკე შეინარჩუნეთ; backup-ში plaintext მნიშვნელობები არ მოათავსოთ.
3. შეინახეთ public.movies სრული JSONB seasons/episodes-ით, short_videos, articles, admin_users და storage.buckets/objects metadata; DB dump ამ ჩანაწერებს მოიცავს. Auth-ის ექსპორტის/აღდგენის supported პროცედურა კონკრეტული Supabase ვერსიის დოკუმენტაციასთან გადაამოწმეთ; session tokens არ აღადგინოთ.
4. Storage API-დან authenticated owner/admin-ის ჩვეულებრივი წვდომით, paginated list-ის მიხედვით გადმოწერეთ bucket objects ზუსტად არსებული path-ებით. Public bucket-ების public GET საკმარისია ცნობილი object URL-ებისთვის; private bucket-ებისთვის გამოიყენეთ მხოლოდ შესაბამისი owner-ის უფლება. შეინახეთ SHA256/byte size/path manifest. DB dump-ში Storage metadata არის, თავად ფაილები ცალკე აუცილებელია. მასობრივი download შეიძლება Free egress-ს შეეხოს — ჯერ Dashboard-ის დარჩენილი ლიმიტი ნახეთ; ამ სამუშაოში სრული Storage ექსპორტი არ გაშვებულა.
5. `git bundle create docstream.bundle --all` დაატოვეთ encrypted backup-სთან; კოდში secrets არ უნდა იყოს. `.env*`, Vault values, tokens backup bundle-ში არ დაამატოთ. დაამატეთ release SHA, applied migration history და bucket manifest. შეამოწმეთ `pg_restore --list database.dump`, `git bundle verify docstream.bundle` და hashes.
6. აღდგენა ჯერ network-isolated local Supabase/Postgres-ში შეამოწმეთ. cron scheduler გამორთული უნდა იყოს; არ უნდა ჰქონდეს pg_net-ს ქსელი ან Production Deploy Hook. აღადგინეთ schema → records → RLS/functions/grants; შემოწმდეს nested episode counts და admin/self-escalation boundaries. ახალი პროექტისთვის secrets ხელით, server-side secret manager-იდან მიაწოდეთ.
7. Production restore ცალკე incident-ოპერაციაა: maintenance/backup შემდეგ, მხოლოდ ზუსტად განსაზღვრული დაზიანებული records/files აღადგინეთ reviewed transaction-ით. არ გამოიყენოთ blanket `--clean`, DROP ან მთლიანი dump-ის უპირობო გადატარება ცოცხალ ბაზაზე. Storage files აღადგინეთ unchanged owner paths-ით და შეადარეთ hashes. შემდეგ შეამოწმეთ საჯარო/არასაჯარო წვდომა და signed queue; queue revisions ხელით published-ად არ მონიშნოთ.

ამ გამოშვებაში destructive restore ან პირადი backup-ის შექმნა არ ჩატარებულა. სრული restore drill-ის სტატუსი NOT TESTABLE — უსაფრთხო მიზნობრივი backup გარემო/კონფიდენციალური export არ გამოყენებულა; schema/security isolated fixtures PASS.

## ორი ძველი test artwork

Bucket `episode-images`, confirmed owner prefix `a2db70f1-cae2-4410-a472-bb48601ce734/`:

- `1140f7f8-a031-4ce8-9349-219cc6d4d426.webp` — 8440 bytes, 2026-12-05 16:02:37 UTC.
- `c155a353-7589-4644-a819-4fe62e76c3b1.webp` — 4124 bytes, იგივე upload test-ის thumbnail.

Read-only შემოწმებით movies/seasons JSONB, short_videos და articles-ში ორივე path-ის references=0; owner ემთხვევა დადასტურებულ admin-ს. ფაილები შენარჩუნებულია: შესაძლო browser draft/external references ბაზის შემოწმებით ვერ გამოირიცხება. საჭიროების შემთხვევაში owner-მა ჩამოტვირთოს backup და მხოლოდ ამ ორ ზუსტ path-ზე გადაწყვიტოს ხელით cleanup. სხვა Storage object არ წაშლილა.
