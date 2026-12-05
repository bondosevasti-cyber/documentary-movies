# დადასტურებული ადმინისტრატორის მინიჭება

არსებული Auth მომხმარებლის UUID უნდა დაადასტუროს მფლობელმა. Deployment-ის URL, GitHub/Vercel username ან პირველი ნაპოვნი Auth მომხმარებელი იდენტობის მტკიცებულება არ არის.

Owner-side ტრანზაქციაში გადაამოწმეთ მომხმარებლის არსებობა, დადასტურებული email, არაანონიმური და აქტიური სტატუსი. შემდეგ `admin_users`-ში INSERT SELECT-ით გადაიტანეთ id/email უშუალოდ `auth.users`-იდან. Email არ გამოიცნოთ. პირველ grant-ს Storage/Admin Roles მიგრაციებთან ერთი ტრანზაქცია აქვს. მომხმარებლის session/password/token არ გამოაქვეყნოთ.

`SELECT public.is_admin()` SQL Editor-ში თავისით application მომხმარებლის context არ არის. ნამდვილი შემოწმება კეთდება მისი authenticated session-ის RPC-ით; SQL-ში role/claims simulation მხოლოდ backend security test-ია და არა app login.

Role table-ის INSERT/UPDATE/DELETE აპლიკაციის კლიენტებს არ აქვთ, თვით ადმინისტრატორსაც. ახალი admin-ის დამატება owner-side, დადასტურებული მოთხოვნით ხდება. არსებულ grant-ს მოხსნის გარეშე არ გადაუწეროთ სხვა UUID. Public SELECT და ჩვეულებრივი მომხმარებლის ფუნქციები ცალკეა; content/Storage DML admin-ითაა შეზღუდული.
