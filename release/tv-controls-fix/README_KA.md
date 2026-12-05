# TV მართვის მიზნობრივი შესწორება

Branch: codex/fix-tv-episode-controls. Production ჯერ არ შეცვლილა.

გამოვლინდა: async wheel mount-ის შემდეგ დაკარგული modal focus; სეზონიდან სიაზე მიუწვდომელი მიმართულება; TV startup-ის დაგვიანებული focus reset; player toolbar-ის ისრებისა და seek-ის კონფლიქტი; paused embed-ის პირველი Play ხელმისაწვდომობა და წყაროს მიერ მისი უარყოფა.

კოდი ასწორებს modal/season/hydration ფოკუსს, remote alias-ებსა და toolbar arrows-ს. ვიდეოს არჩევა მხოლოდ არჩევაა; ახალი source იტვირთება Watch/OK-ის შემდეგ. არასრული ეპიზოდისთვის URL არ გამოიგონება. TV რეჟიმში ready bridge-ს Play აქვს; რეალური უარყოფისას native controls და გასაგები შეტყობინება ბრუნდება. Native დაკვრის დაწყების შემდეგ focus parent player-ში ბრუნდება, რომ Back და episode selector ხელმისაწვდომი იყოს.

ტესტები: lint + fixture build PASS; existing desktop/mobile/TV wheel regression PASS; ახალი isolated remote controls regression PASS (10009/461/8, Escape, arrows, season, pointer, switch, unchanged iframe while selecting, provider-decline fallback). Mock native button tested with Enter; initial synthetic pointer-click assertion failed and was investigated separately with the actual provider.

ნამდვილი Rumble: ready=true, first API Play rejected; native Play click=true, time advances=true, wheel focus=true, Back closes=true. First remote-only Play ჯერ არ არის დადასტურებული. Actual provider public ui.r2.js rejects initial apiPlay when video autoplay=0. Chrome autoplay/security flags არ შეცვლილა; source content/media არც ჩამოტვირთულა და არც სხვა player-ზე გადატანილა.

User-მა დაადასტურა, რომ ვიდეოების მფლობელია და Rumble settings-ზე წვდომა აქვს. საჭიროა owner-side embed configuration-ის უსაფრთხო შემოწმება. დაუდასტურებელი autoplay პარამეტრი Production-ში არ გადაგვაქვს.

Supabase readonly check: Love Death Robots season1 18 episodes / 6 video URLs; seasons2/3/4 0 video URLs. Missing-source episodes remain მალე. No DB/Storage mutations, migrations, paid features or secret changes. Physical Smart TV testing not claimed.
