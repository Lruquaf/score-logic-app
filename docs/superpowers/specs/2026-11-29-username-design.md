# Kullanıcı adı — tasarım

> Tarih: 2026-11-29 · Dal: `feat/mobile-ui-polish` · Durum: onay bekliyor

## Amaç

Hesap sahibi oyuncular e-posta yerine benzersiz bir kullanıcı adıyla görünsün. Ad ileride lider tablosu, paylaşım ve arkadaş daveti gibi yerlerde başkalarına gösterilecek; bu yüzden oyuncuları birbirinden ayırmalı.

## Kararlaştırılanlar (kullanıcıyla)

**Biçim**
- 3–20 karakter; harf, rakam ve `_`.
- Büyük/küçük harf duyarsız benzersiz: `Yavuz` ile `yavuz` aynı ad sayılır. Ad girildiği gibi gösterilir.
- Ayrılmış adlar (`admin`, `scorelogic`, `support`…) ve küçük bir küfür listesi engellenir.

**Kayıt ve mevcut hesaplar**
- Kayıt formunda zorunlu alan. Yazarken "alınmış" kontrolü yapılır.
- Adı olmayan mevcut hesaplar uygulamayı açınca ad seçme ekranına yönlendirilir.

**Değiştirme ve gösterim**
- Hesap ekranından değiştirilebilir. Eski ad hemen serbest kalır. Geçmiş kayıtlar oyuncuyu `userId` ile tuttuğu için bozulmaz.
- Mevcut bir adı başka bir adla değiştirmek 7 günde bir yapılabilir (kullanıcı kararı, 2026-11-30). İlk seçim ve yalnız büyük/küçük harf değişikliği serbesttir; kayıttan sonraki ilk değişiklik de serbesttir, böylece yazım hatası hemen düzeltilebilir.
- Hesap kartında e-posta yerine `@ad` görünür; avatar adın ilk harfini gösterir. E-posta yalnızca giriş için kalır.
- Misafirler ad seçmez.

## Hedef dışı

- Web istemcisinde kullanıcı adı. Web kaydı aynen kalır; web'den kayıt olanlara ad mobilde sorulur.
- Başka oyuncuların adını gösteren herhangi bir ekran (lider tablosu vb.).
- Ad geçmişi ya da ad değiştirme sıklığı sınırı.

## Anti-hedefler

Şunlar olursa iş, teknik olarak çalışsa bile başarısız sayılır:
- Yüklü eski uygulamalar (contract 1.3) giriş/kayıt yanıtını parse edemiyor.
- İki hesap aynı adı (büyük/küçük harf farkıyla) alabiliyor.
- Adı olmayan bir hesap uygulamayı kullanamıyor.

## Yaklaşımlar

1. **Ayrı kolonlar + 1.4 kapısı (seçilen).**
   - `User.username` girildiği gibi tutulur; `User.usernameKey` küçük harfli kopyadır ve benzersizlik onun üzerinden sağlanır.
   - Yeni alan kullanıcı nesnesinde yalnızca 1.4 istemcilere gönderilir.
2. **Mevcut `User.name` kolonunu kullanmak.**
   - Migration gerekmez.
   - Ancak `name` bugün e-posta önekiyle dolduruluyor, benzersiz değil ve NextAuth da kullanıyor. Yeniden anlam yüklemek mevcut veriyi bozar; elendi.
3. **Postgres `citext` ile tek kolon.**
   - Kod daha az.
   - Yeni bir extension gerektirir ve Prisma desteği sınırlı; elendi.

## Kurallar ve doğrulama

**Biçim kontrolü (`packages/contracts`)**
- `usernameSchema = z.string().trim().regex(/^[A-Za-z0-9_]{3,20}$/)`.
- İstemci de sunucu da bunu kullanır.

**Ayrılmış ve engelli adlar (`lib/auth/username.ts`, yalnız sunucu)**
- Liste sunucuda tutulur, böylece uygulama güncellemeden değiştirilebilir.
- Ayrılmış adlar küçük harfli tam eşleşmeyle engellenir.
- Engelli kelimeler (TR + EN, kısa liste) küçük harfli anahtarda alt dize olarak aranır.
- `checkUsername(name)` sonucu: `{ ok: true, key } | { ok: false, reason: 'INVALID' | 'RESERVED' | 'TAKEN' }`. `TAKEN` sorgu sonrası eklenir.

## Veri modeli (yeni migration `20261130000000_user_username`)

- `User.username String?`
- `User.usernameKey String? @unique`
- Additive; mevcut satırlar `null` kalır, backfill yok.
- Hesap silme mevcut cascade ile satırı siler; ad serbest kalır.

## API (contract 1.4, yıldızlarla aynı sürüm)

1.4 henüz hiçbir yüklü uygulamada yok. Bu yüzden kullanıcı adı ayrı bir 1.5 açmadan aynı sürüme eklenir.

**Yanıt**
- `nativeUserSchema.username: string | null` (opsiyonel).
- `shapeForClientContract`, kullanıcı nesnesinden (`id`, `email` ve `isAnonymous` taşıyan nesne) `username` alanını minor < 4 iken çıkarır.
- `nativeAuthAction` artık `withClientContract` içinde çalışır; bugün çalışmıyor, bu yüzden kapı orada hep "1.2" sayılıyordu.

**Kayıt (`POST /auth/register`)**
- `nativeRegisterRequestSchema.username` opsiyonel olur. 1.3 uygulamaları göndermez; 1.4 uygulaması her zaman gönderir.
- Ad, hesap oluşturma transaction'ında `checkUsername` ve benzersiz index ile alınır. Çakışmada `409 USERNAME_TAKEN` döner; geçersiz adda `400 BAD_REQUEST` ve `details.reason`.
- `authRequestHash` adı da içerir. Aynı komut UUID'si farklı adla tekrar edilirse mevcut "different input" çakışması döner.

**Oturum yenileme ve giriş**
- `refresh` ve `login`, kullanıcı adını veritabanından okuyup döndürür. Böylece mevcut hesaplar uygulama güncellenince adlarını (ya da `null`) öğrenir.

**Yeni uçlar** (`app/api/v1/account/username/route.ts`)
- **`GET ?name=<ad>`**
  - Kontrol: `{ available: boolean, reason?: 'INVALID' | 'RESERVED' | 'TAKEN' }`.
  - Misafir dahil her geçerli native oturuma açık, çünkü kayıt formu misafir oturumundayken doldurulur.
  - Auth rate limit kuralıyla sınırlanır. Kendi mevcut adı "available" sayılır.
- **`POST { username }`**
  - Hesabın adını koyar ya da değiştirir. Misafir için `403`.
  - Aynı değerle tekrar idempotenttir (aynı ad zaten bu hesaptaysa 200).
  - Yanıt: `{ user }`.
  - Çakışma `409 USERNAME_TAKEN`, geçersiz ad `400` ve `details.reason`.
- Body strict ve en fazla 1 KB.

**Doküman:** `docs/mobile/api-v1.md` güncellenir.

## Mobil

**Kayıt ekranı**
- Email ile Password arasına "Username" alanı eklenir.
- Yazdıktan 400 ms sonra availability sorgusu gider. Alanın altında "Available", "Taken", "3–20 letters, numbers or _" ya da "Not allowed" yazar.
- Ad geçersizken ya da alınmışken "Create account" hata verir.
- Sunucudan gelen 409 aynı alanın altında gösterilir.

**Hesap ekranı**
- Hesap kartında `@username` gösterilir.
- Ad yoksa "Choose a username" satırı çıkar. Ad varsa "Change username" satırı yeni `UsernameScreen` ekranını açar.

**`UsernameScreen`**
- Tek alan, aynı canlı kontrol, "Save" butonu.
- Ad seçme amacıyla açılmışsa ayrıca "Not now" seçeneği olur.

**Adı olmayan hesap**
- Oturum hazır olduğunda (hesap, misafir değil, `username === null`) uygulama her açılışta bir kez `UsernameScreen`'i seçme modunda açar.
- "Not now" o açılış için kapatır. Uygulama kullanılamaz hale gelmez; anti-hedef budur.

**Oturum verisi**
- `SessionData.user.username` saklanır.
- Mevcut kayıtlı oturumlarda alan yoksa `null` sayılır.
- İlk `refresh` ile güncellenir.

**Doğrulama:** Studio fixture'larına "adı olan hesap" ve "adı olmayan hesap" durumları eklenir. 360 ve 768 genişlikte görsel kontrol yapılır.

## Güvenlik ve gizlilik

- Ad kullanıcı girdisidir. Yalnız biçim regex'iyle kabul edilir; HTML veya boşluk içeremez.
- Availability ucu ad sayımına (enumeration) izin verir. Adlar zaten herkese açık olacağı için bu kabul edilir; rate limit uygulanır.
- Ad ve e-posta loglanmaz. Mevcut gözlemlenebilirlik kuralları (HMAC) geçerlidir.
- `security-reviewer` ve `contract-parity-checker` incelemesi yapılır.

## Test

**Root**
- `checkUsername` unit testleri: sınır uzunluklar, büyük/küçük harf, ayrılmış ad, engelli alt dize.
- Kontrat gating unit testi: 1.3 yanıtında `username` yok, 1.4'te var.
- Integration testleri:
  - Adla kayıt.
  - Aynı adın farklı büyük/küçük harfle ikinci kaydı → 409.
  - Değiştirince eski adın serbest kalması.
  - Misafirin POST denemesi → 403.
  - Availability yanıtları.
  - `refresh` adı döndürüyor.
  - Hesap silinince ad serbest kalıyor.
  - Aynı komut UUID'si farklı adla → çakışma.

**Mobil**
- Kayıt formunda alan ve hata durumları.
- Hesap kartında `@ad`.
- Adı olmayan hesap için seçme ekranı ve "Not now".
- UsernameScreen'de kaydetme ve 409 gösterimi.

## Kısıtlar

- Uygulanmış migration'lar düzenlenmez.
- Uzak veritabanı komutları çalıştırılmaz. Integration testleri yerel `scorelogic_stars_test` veritabanında çalışır (kullanıcı onayı mevcut).
- `packages/contracts` yalnızca Zod içerir. Engelli kelime listesi istemci paketine girmez.

## Benim verdiğim kararlar (kontrol et)

- Kullanıcı adı yıldızlarla aynı contract sürümüne (1.4) eklenir.
- Ayrılmış ve engelli liste yalnız sunucuda tutulur. İstemci yalnızca biçimi kontrol eder, gerisini sunucudan sorar.
- Adı olmayan hesapta seçme ekranı "Not now" ile atlanabilir ve her açılışta bir kez gelir.
- Availability ucu misafir oturumlara açık ve rate limitli.
- Ad değiştirme sıklığı: başta sınırsızdı; incelemeden sonra kullanıcı 7 günlük bekleme seçti (`User.usernameChangedAt`, `409 USERNAME_CHANGE_TOO_SOON`).
- Engelli parça kontrolünden önce `scunthorpe` gibi masum kelimeler anahtardan çıkarılır.

## Builder'a bırakılanlar

- Engelli kelime listesinin tam içeriği; kısa, açık küfürlerle sınırlı.
- UsernameScreen'in kopya metinleri; İngilizce, mevcut ton.
