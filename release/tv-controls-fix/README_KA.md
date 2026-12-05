# TV მართვის მიზნობრივი შესწორება

Branch: codex/fix-tv-episode-controls. Production ჯერ არ შეცვლილა.

გამოვლინდა: async wheel mount-ის შემდეგ დაკარგული modal focus; სეზონიდან სიაზე მიუწვდომელი მიმართულება; TV startup-ის დაგვიანებული focus reset; player toolbar-ის ისრებისა და seek-ის კონფლიქტი; paused embed-ის პირველი Play ხელმისაწვდომობა და წყაროს მიერ მისი უარყოფა.

კოდი ასწორებს modal/season/hydration ფოკუსს, remote alias-ებსა და toolbar arrows-ს. ვიდეოს არჩევა მხოლოდ არჩევაა; ახალი source იტვირთება Watch/OK-ის შემდეგ. არასრული ეპიზოდისთვის URL არ გამოიგონება. TV რეჟიმში ready bridge-ს Play აქვს; რეალური უარყოფისას native controls და გასაგები შეტყობინება ბრუნდება. Native დაკვრის დაწყების შემდეგ focus parent player-ში ბრუნდება, რომ Back და episode selector ხელმისაწვდომი იყოს.

ტესტები: lint + fixture build PASS; existing desktop/mobile/TV wheel regression PASS; ახალი isolated remote controls regression PASS (10009/461/8, Escape, arrows, season, pointer, switch, unchanged iframe while selecting, provider-decline fallback). Mock native button tested with Enter; initial synthetic pointer-click assertion failed and was investigated separately with the actual provider.

ნამდვილი Rumble: ready=true, first API Play rejected; native Play click=true, time advances=true, wheel focus=true, Back closes=true. First remote-only Play ჯერ არ არის დადასტურებული. Actual provider public ui.r2.js rejects initial apiPlay when video autoplay=0. Chrome autoplay/security flags არ შეცვლილა; source content/media არც ჩამოტვირთულა და არც სხვა player-ზე გადატანილა.

User-მა დაადასტურა, რომ ვიდეოების მფლობელია და Rumble settings-ზე წვდომა აქვს. საჭიროა owner-side embed configuration-ის უსაფრთხო შემოწმება. დაუდასტურებელი autoplay პარამეტრი Production-ში არ გადაგვაქვს.

Supabase readonly check: Love Death Robots season1 18 episodes / 6 video URLs; seasons2/3/4 0 video URLs. Missing-source episodes remain მალე. No DB/Storage mutations, migrations, paid features or secret changes. Physical Smart TV testing not claimed.

## Owner-ის შემოწმება და დარჩენილი ბლოკერი

2026-12-05: მომხმარებელმა თავად გაიარა Rumble login. ვიდეოს owner menu → Embed-ში გამოჩნდა JavaScript და IFRAME ფორმატები; ოფიციალური iframe URL არის უკვე გამოყენებული `https://rumble.com/embed/v7fxfac/?pub=4p1avk`. Embed dialog-ში autoplay ჩამრთველი არ ჩანს. Edit → Settings შეიცავს channel/feature/visibility ველებს; autoplay control არ ჩანს. Edit გაუქმდა Cancel-ით, არაფერი შენახულა. Unlisted სტატუსი შენარჩუნებულია. ამით არ მტკიცდება, რომ Rumble-ის ყველა სხვა plan/account surface-ზეც მსგავსი შესაძლებლობა არ არსებობს.

დადასტურებული დაბრკოლება: ready bridge პირველ API play-ს პასუხობს false-ით; საჯარო provider UI კოდი initial apiPlay-ს video.autoplay=0-ზე აჩერებს. Native Play click-ის შემდეგ API controls მუშაობს და დრო რეალურად მოძრაობს. ეს owner-ის უბრალოდ არასწორად დაკოპირებული embed URL არ არის. Parameter trials არ გამოგვიყენებია საბოლოო კოდში, უსაფრთხოების ან browser autoplay flags არ შეცვლილა, Rumble media URL resolver/proxy ან სხვა player არ დაგვიმატებია. Owner UI-ში ავტომატურად გასასწორებელი setting ვერ დადასტურდა.

Protected Preview: dpl_G3qcZgkhpZZobYjjRPKVpMKVho27 READY, application commit 5150be03f80f9c51651f6d7c50d2a789e72c82d2. პირველი Preview regression-ში season-focus timeout დაფიქსირდა. დიაგნოსტიკური ხელახალი TV run და ზედიზედ 6 სწრაფი სეზონის გადართვა იგივე artifact-ზე წარმატებულია. ეს საწყისი ჩავარდნა არ დამალულა. Latest source changes after that commit affect test diagnostics/report only.

Production არ შეცვლილა ამ fix-ით. სრული remote-only first-play წარმატება არ ითქმის. საჭიროა Rumble-ის მხარდაჭერილი first-play configuration/API მეთოდის დადასტურება; paid service, visibility change ან media-access workaround არ გააქტიურდეს.

Rumble Support-ისთვის გასაგზავნი ტექსტის მონახაზი (არ გაგვიგზავნია):

> I own the unlisted video with embed ID v7fxfac. Its official iframe reports API ready, but play(1) returns false before the first native click; the served player data has autoplay: 0. Native click starts playback and later API controls work. Is there a supported free configuration or first-play API for a Smart TV remote OK action, preserving Unlisted visibility and the official player? Please identify the exact supported setting or method.
