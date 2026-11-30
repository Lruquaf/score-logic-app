# ScoreLogic mobil API v1

> 14 Kasım 2026 · Uygulanan kaynak sözleşmesi. Canlıya alındığı veya mağaza/native cihaz kabulünün tamamlandığı anlamına gelmez.

Kanonik runtime şemaları [@scorelogic/contracts](../../packages/contracts/src/index.ts) paketindedir. Paket yalnız Zod ve kendi public dosyalarını import eder; Prisma/Next/engine veya `@/` alias'ına bağımlı değildir. Zod sürümü kök ve native projede aynı güvenli sürüme sabitlenmelidir; mevcut paket `4.6.6` kullanır. Mevcut web `/api/*` yolları korunur; native `/api/v1/*` ortak gameplay servislerine bağlanır.

## Envelope ve saat

Her v1 başarı `{ data, meta }`, hata `{ error: { code, message, details? }, meta }` döndürür. `meta`:

```json
{
  "apiVersion": "1",
  "serverTime": "2026-11-13T11:00:00.000Z",
  "businessDate": "2026-11-13",
  "timeZone": "Europe/Istanbul",
  "nextDailyAt": "2026-11-13T21:00:00.000Z"
}
```

Bu örnek bir sunucu ölçümü değildir. Daily kimliği cihaz tarihinden türetilmez. İstemci gelen veriyi uygun `*ResponseSchema` ile doğrular; başarı statüsü tek başına geçerli payload kanıtı değildir. Bilinmeyen hata kodu güvenli genel mesaj ve gerektiğinde retry/back ile sunulur. Public puzzle okumalarında `solution`/`allSolutions` kabul edilmez; yalnız başlangıç givens ve açık yetkili Reveal yanıtı skor taşır.

## Kimlik ve session

Native, `Authorization: Bearer <accessToken>` kullanır. Kullanıcı id'si, installation id veya header eklemek tek başına sahiplik değildir. Credential'lar güvenli native credential deposunda tutulur; URL, genel log, analytics, draft veya public env'e yazılmaz.

| POST yolu | JSON body | Başarı `data` |
|---|---|---|
| `/api/v1/auth/guest` | `{commandId, installationSecret, installationId?}` | `{user, session}` |
| `/api/v1/auth/login` | `{commandId,email,password,guestRefreshToken?,guestBarrier?}` | `{user,session,merge?}` |
| `/api/v1/auth/register` | Login ile aynı; şifre 8–128 karakter | `{user,session,merge?}` |
| `/api/v1/auth/refresh` | `{commandId,refreshToken}` | `{user,session}` |
| `/api/v1/auth/logout` | Geçerli Bearer ile `{}` veya mevcut/önceden tüketilmiş refresh capability ile `{refreshToken}` | `{revoked:true}` |
| `/api/v1/auth/revoke` | Logout ile aynı | `{revoked:true}` |

`commandId` UUID'dir; eylem gönderilmeden önce kalıcılaştırılır. `installationSecret`, kriptografik rastgele 32 baytın base64url biçimidir (43 karakter). `installationId` opsiyonel UUID metadata'sıdır, credential değildir. Secret tahmin edilemez üretilir; schema'nın uzunluk kontrolü entropi kanıtı değildir.

`user = {id,email:null|string,isAnonymous}`. `session = {id,accessToken,refreshToken,accessTokenExpiresAt,refreshTokenExpiresAt}`. Session kimliği UUID, zamanlar ISO-8601'dir. Access token kısa ömürlüdür; refresh rotate edilir. Eşzamanlı 401'ler tek refresh işlemini bekler. Kayıp refresh/login/guest yanıtında **aynı commandId ve aynı özgün payload** kullanılır; farklı commandId üretmek tekrar değildir. Sunucu erişim/refresh süreleri auth servisinin politikasıdır; public schema belirli bir dakikayı dayatmaz.

Guest'i hesaba merge etmek login/register içindeki atomik akıştır; ayrı açık bir `merge` route'u şu anda yoktur. `guestRefreshToken` varsa `{commandsSettled:true,draftsSynced:true}` biçiminde `guestBarrier` zorunludur. İstemci bu bayrakları gerçekten bekleyen işlemleri çözmeden ve draft sync bitmeden üretmez. Başarısız merge'de guest credential'ı silinmez. Web cookie guest'i native'e otomatik aktarılmaz. Native guest kalıcı `nativeGuest` işareti taşır; public id'sini web guest cookie'sine yazmak session veya merge yetkisi vermez.

Opsiyonel `merge` özeti: `status: merged|already_merged|skipped`, `sourceUserId`, `targetUserId`, `affectedPuzzleCount`, `movedAttemptCount`, `movedSubmissionCount`. Bunlar aggregate toplaması değildir; canonical geçmiş transaction içinde birleştirilir.

## Public okumalar

Aşağıdaki native yollar geçerli guest veya account Bearer session ister:

| GET yolu | `data` | Runtime şeması |
|---|---|---|
| `/api/v1/puzzles/daily` | `{puzzle,progress:null|canonicalProgress}` | `puzzleResponseSchema` |
| `/api/v1/puzzles/{id}` | Aynı; erişim kilidi kontrol edilir | `puzzleResponseSchema` |
| `/api/v1/puzzles/campaign` | `{puzzles,progress}` | `campaignResponseSchema` |
| `/api/v1/user/stats` | `{user,stats}` | `userStatsResponseSchema` |
| `/api/v1/user/progress?limit=6&cursor=...` | `{user,progress}` | `userProgressResponseSchema` |

`/user/progress` sorgusunda `limit` 1–50 arasıdır (varsayılan 20); 50'den büyük değer `400 BAD_REQUEST` döner. Response şemasındaki `pageInfo.limit` üst sınırı (100) yalnız ileri uyumluluk toleransıdır, istemci 50'den büyük istemez. Sonraki sayfa için `pageInfo.nextCursor` aynen `cursor` olarak gönderilir; `hasMore=false` iken `nextCursor` `null`'dır.

Progress `revision` içerir; legacy DTO/fixture'da eksikse runtime şeması `0` verir. Bu fallback, mevcut daha yeni server revision'ını `0` kabul ederek yazma izni vermez. Native public DTO yalnız doğrulanmış ve sunucunun izin verdiği aktif içeriktir. Eksik, kilitli veya retired fiziksel id'de kontrollü hata beklenir.

`POST /api/v1/puzzles/{id}/analyze`, `{inputs}` kabul eder ve `analyzeBoardResponseSchema` biçiminde guided/assisted snapshot döndürür. `SAT`, `UNSAT`, `UNKNOWN` birbirinden ayrıdır; UNKNOWN yanlış cevap olarak yorumlanmaz. Analiz input değişiminde eskir. Mobil istemci, Analyze modu açıkken analizi otomatik yeniler ve yalnızca tablo sayılarını gösterir; SAT/UNSAT ve `issues` yalnız "Check board" ile, kontrol edilen tahta için gösterilir (bkz. `ui-ux-yeniden-tasarim-2026-11-22.md` §8.6, §11).

## Kalıcı puzzle command ve CAS

`POST /api/v1/puzzles/{id}/commands`:

```json
{
  "type": "attempt",
  "commandId": "00000000-0000-4000-8000-000000000001",
  "baseRevision": 0,
  "payload": { "kind": "STANDARD", "forceNew": false }
}
```

`type`: `attempt|progress|hint|submit|reveal|resume|pause`. `puzzleCommandSchema` işlem tipine göre payload'ı doğrular. Payload'lar mevcut web request sözleşmesine karşılık gelir:

- `attempt`: `{kind:STANDARD|REPLAY,forceNew?}`.
- `progress`: `{attemptId,progress}`; progress puzzle kimliği, skor/not snapshot'ı ve süre alanlarını taşır.
- `hint`: `{attemptId,hintType:reveal,expectedHintCount,currentInputs,...}`. `requestId` verilirse commandId ile aynı olmalıdır; route aynı kimliği hint motoruna bağlar.
- `submit`: `{attemptId,inputs,timeTakenSec,...}`. Idempotency anahtarı commandId'dir.
- `reveal`: `{attemptId,currentInputs?,elapsedTimeSec?,...}`.
- `resume`: `{attemptId}`. Oyun ekranı açıldığında ve açık kaldıkça yaklaşık 60 saniyede bir (heartbeat) gönderilir. `WALL` attempt'i `ACTIVE` moda geçirir ve o ana kadarki duvar saati süresini `elapsedTimeSec`'e aktarır; duraklatılmış `ACTIVE` attempt'i sunucu saatiyle yeniden başlatır; çalışan attempt'te çalışan bölümü (5 dakikalık sınırla) aktarıp yeniden başlatır.
- `pause`: `{attemptId}`. Oyun ekranından çıkınca/arka plana geçince gönderilir. Çalışan bölümü aktarır ve `activeSince=null` yapar. Duraklatılmış veya `WALL` attempt'te hiçbir alan yazmaz (`lastEventAt` dahil); yine de receipt'li ve idempotent'tir.

Client sıralaması: `pause` göndermeden önce outbox'taki bekleyen hamleleri (progress/hint/submit/reveal) gönderip boşaltın; ön plana dönüşte kuyruktaki hamlelerden **önce** `resume` gönderin. Duraklatılmış attempt'e geç ulaşan veya çevrimdışı kuyruktan sonradan gelen bir hamle, son etkinlikten bu yana geçen süreyi en çok 300 saniye ekleyebilir. Bilinen sınır (native 1.3): outbox puzzle başına tek slot olduğundan, ön plana dönüşte outbox'ta takılı kalmış bir board komutu (kesilmiş gönderim) `resume`'dan önce yeniden denenir ve bu en çok 300 saniye ekleyebilir; kirli taslağın normal autosave'i ise `resume`'dan sonra gider.

`resume`/`pause` yalnız `X-ScoreLogic-Contract: 1.3` (veya daha yeni) header'ı ile kabul edilir; header yoksa veya daha eskiyse `400 BAD_REQUEST`, `details = {reason:"CONTRACT_VERSION_REQUIRED", requiredContract:"1.3"}` döner ve attempt değişmez. Bu komutlar hiçbir süre değeri kabul etmez (strict payload); resmi süre yalnız sunucu saatidir. Bitmiş attempt'te `409 CONFLICT`, `details.reason = ATTEMPT_TERMINAL` döner. Bu iki komut board'u değiştirmediği için `baseRevision` zorunlu alan olarak gönderilir ama **kontrol edilmez ve revision'ı tüketmez**; `data.revision` mevcut revision'dır. Böylece uçuştaki autosave veya başka cihazın heartbeat'i sonraki board kaydını `409 REVISION_CONFLICT`'e düşürmez. Command UUID idempotency'si diğer komutlarla aynıdır: aynı UUID aynı receipt'i döner ve süre iki kez aktarılmaz. Rate limit attempt kuralıyla paylaşılır (native kullanıcı başına dakikada 60). Diğer komutlar (`progress`, `hint`, `submit`, `reveal`) `ACTIVE` attempt'te etkinlik sayılır; çözüm/Reveal çalışan bölümü aktarıp süreyi sabitler. Duraklatılmış attempt'i yalnız `resume` başlatır; duraklatılmış attempt'teki her hamle son etkinlikten bu yana geçen süreyi en çok 5 dakika ekler. Kesirli saniyeler çalışan bölümde taşınır.

Attempt özeti (`attempt`, `progress.currentAttempt|firstAttempt|bestAttempt`) `ACTIVE` modundaki attempt'lerde ek olarak `timingMode:"ACTIVE"` ve `activeSince` (ISO veya `null`) taşır; `WALL` attempt'lerde bu alanlar yoktur. `elapsedTimeSec`, yanıtın `meta.serverTime` anındaki sunucu değeridir; `activeSince` doluysa bölüm çalışıyordur ve client yalnız gösterim için yerel olarak ilerletebilir. 5 dakikalık sınır dolmuş bölüm `activeSince:null` olarak raporlanır. Alanlar public şemada optional'dır.

**Contract capability header.** Kurulu 1.2 native sürümler attempt özetini strict parse eder. Aynı hesapta başka bir (yeni) cihaz attempt'i `ACTIVE` yapmış olabileceği için sunucu, istek `X-ScoreLogic-Contract: 1.3` veya daha yeni bir değer taşımadıkça bütün v1 yanıtlarından (`GET` puzzle/daily/campaign/user okumaları, command sonucu, aynı UUID replay'i, `GET .../commands/{commandId}` receipt'i ve 409 conflict `details.progress`) `timingMode`/`activeSince` alanlarını çıkarır. Bu ayıklama okuma/serileştirme anında yapılır; saklanan receipt tam biçimini korur. Eski client yine doğru sunucu `elapsedTimeSec` değerini alır (WALL biçimli attempt). Header'ı yalnız `ACTIVE` attempt'leri parse edebilen client gönderir.

**Contract 1.4: yıldızlar.** Attempt özetine `stars` (`1–3`, çözülmemiş denemede `null`), progress envelope'a ve user progress öğesine (`GET /user/progress` girdileri ve `GET /puzzles/campaign` yanıtındaki `progress[]`) `bestStars` (`0–3`) eklenir. İkisi de opsiyoneldir ve yalnız `X-ScoreLogic-Contract: 1.4` veya daha yeni bir değer taşıyan isteklerde gönderilir; 1.3 ve daha eski client'lar için yukarıdaki ayıklamanın aynısıyla çıkarılır (receipt ve 409 `details.progress` dahil). Ayıklama sürüm sırasına göredir: 1.3 client timing alanlarını alır, yıldız alanlarını almaz. Kural ve anlamı için `docs/product-rules.md` §3 "Yıldızlar" bölümüne bakın.

**Contract 1.4: kullanıcı adı.** Native kullanıcı nesnesine (`guest`, `login`, `register`, `refresh` yanıtları ve auth receipt replay'leri) opsiyonel `username` (`string | null`) eklenir; 1.4 öncesi client'lar için çıkarılır. Auth action'ları artık diğer v1 yanıtları gibi `X-ScoreLogic-Contract` değerine göre şekillenir.

- `POST /auth/register` opsiyonel `username` kabul eder (`^[A-Za-z0-9_]{3,20}$`, baştaki/sondaki boşluk kırpılır). Ad hesapla aynı transaction'da alınır; büyük/küçük harf duyarsız çakışmada `409 USERNAME_TAKEN`, geçersiz ya da ayrılmış adda `400 BAD_REQUEST` ve `details.reason = INVALID | RESERVED` döner. Ad, komut UUID idempotency hash'ine dahildir.
- `GET /account/username?name=<ad>`: `{ available, reason? }` (`INVALID | RESERVED | TAKEN`). Misafir dahil her native oturuma açıktır (kayıt formu misafir oturumunda doldurulur); çağıranın kendi adı `available: true` sayılır. Auth rate limit kuralı kullanılır.
- `POST /account/username` body `{ username }` (strict, en çok 1 KB): hesabın adını koyar veya değiştirir, `{ user }` döner. Eski ad hemen serbest kalır; aynı adı farklı büyük/küçük harfle kaydetmek yalnız görünen biçimi değiştirir. Misafirde `403 FORBIDDEN`, çakışmada `409 USERNAME_TAKEN`. Mevcut bir adı başka bir adla değiştirmek 7 günde bir yapılabilir: süre dolmadan `409 USERNAME_CHANGE_TOO_SOON` ve `details = { reason: 'COOLDOWN', retryAt }` döner. Adı olmayan hesabın ilk seçimi ve yalnız büyük/küçük harf değişikliği her zaman serbesttir ve süre başlatmaz; böylece kayıtta yapılan yazım hatası bir kez hemen düzeltilebilir.
- Ayrılmış ve engelli ad listeleri yalnız sunucudadır; client yalnız biçimi kontrol eder.
- Yayın sırası: 1.4 native client kayıtta `username` gönderir; 1.4 öncesi sunucunun strict register şeması bu alanı reddeder. Bu yüzden `20261130000000_user_username` migration'ı ve 1.4 sunucusu, 1.4 native build'i mağazaya çıkmadan önce yayına alınmalıdır. 1.4 adı henüz hiçbir dağıtılmış build'de kullanılmadığı için yıldızlar ve kullanıcı adı aynı sürümde birlikte çıkar.
- Rate limit: ad kontrolü istemci (IP) başına sayılır, böylece yeni misafir oturumları yeni kota yaratmaz; ad değiştirme hesap başına ayrı kotadadır. Anahtarlar kullanıcı kimliğini hash'lenmiş tutar.

Rollout notu: 1.3 client'ın `ACTIVE` yaptığı bir attempt'i aynı hesaptaki 1.2 client okuduğunda WALL biçimli bir attempt görür ve kendi yerel sayacını duvar saatine göre ilerletebilir; bu yüzden ekranda resmi sunucu süresinden farklı bir değer gösterebilir. Bu yalnız gösterimdir: resmi süre her zaman sunucudaki `elapsedTimeSec` değeridir ve 1.2 client'ın hamleleri bunu değiştirmez.

Tam alanlar ve varsayılanlar [commands.ts](../../packages/contracts/src/commands.ts) içinde tanımlıdır. Wire skor aralığı legacy uyumu için 0–20, mevcut oyuncu editörü 0–19'dur. Boş skor `null` ile taşınır; sıfırla aynı değildir. Maç notu en çok 180, home/away notu en çok 120 karakterdir. Sürede 120 dakika sınırı yoktur; kapasite üst sınırı 2.147.483.647 saniyedir, resmi süre sunucuda hesaplanır.

Başarı `data = {commandId,revision,result}`. Her `result` **canonical `progress`** içerir; işlemine göre `attempt`, `hint`, `progressPatch`, `feedback`, `isCorrect`, `answer` gibi alanlar eklenir. Yalnız hint patch'i outbox işlemini tamamlamaya yetmez. Ayrı final çözüm veya completion istemci hesabıyla yaratılmaz.

Sunucu aynı owner+puzzle+command için aynı request hash'ini tekrar oynatır. Aynı commandId ile farklı payload/baseRevision kullanımı conflict'tir. Retry için immutable command'ın tamamı saklanır; sonraki kullanıcı girdisi farklı draft revision'ıdır. Receipt yeni bir eylemin kimliği olarak tekrar kullanılmaz.

`GET /api/v1/puzzles/{id}/commands/{commandId}` mevcut owner'ın commit edilmiş receipt'ini aynı command result biçiminde verir. `404 COMMAND_NOT_FOUND`, işlemin başarısız olduğunun kesin kanıtı değildir: bilinmeyen/henüz commit olmamış bir işlem olabilir. Client receipt okuyup gerekirse aynı command'ı tekrar göndererek reconcile eder; yeni UUID üretmez.

## Web ile çok cihaz çakışması

Web mutation client'ı da `x-scorelogic-base-revision` gönderir ve başarılı `x-scorelogic-revision` header'ını okur. Revision, isteğin owner/puzzle/attempt taslağından yakalanır; sonradan değişen global revision'a bakılarak eski body gönderilmez. Native command aynı kontrolü JSON `baseRevision` ile taşır.

CAS çakışması `409`, `details.reason = REVISION_CONFLICT|REVISION_REQUIRED`, `expectedRevision`, `actualRevision`, `progress` alanlarını kullanır. Eski web istemcisinin revision'sız yazısı yalnız henüz revision gerektirmeyen legacy progress için kabul edilebilir; native command bu korumayı etkinleştirdiğinde header'sız eski istemci yazamaz.

İstemci 409 üzerine son revision'ı alıp aynı eski board'u sessiz yeniden göndermez. Web, draft'ın `baseRevision` bilgisini owner bazlı kalıcı saklar; reload'da da uyuşmazlığı gösterir. `Keep my entries` veya `Use server board` açık seçiminden sonra base ilerler. Verilen skorlar ve server hint'leri her zaman korunur. Terminal solve/reveal, eski draft'ı rebase ederek yeniden aktif yapılamaz; Replay ayrı eylemdir.

Kayıp web hint yanıtında özgün requestId/body/base tutulur. Background read daha yeni revision gösterirse bilinen hint receipt'i aynı istekle çözülür; başka cihazın daha sonraki değişikliği varsa yine açık conflict seçimi gerekir. Eski bir receipt mevcut base'i geriye götürmez. Onayı bilinmeyen Hint çözülene kadar yalnız ilgili owner/puzzle/attempt'in autosave'i bekler; sonraki daily bloke edilmez.

## Hesap / guest verisi silme

`POST /api/v1/account/delete` body: `{confirmation:"DELETE",password?,commandId?,deletionSecret?}`. `commandId` UUID ve `deletionSecret` 32 rastgele baytın base64url karşılığı (43 karakter) birlikte verilir veya ikisi de verilmez; legacy web body geçerlidir. Native Bearer veya webde mevcut account/guest cookie kullanılır. Account için mevcut şifre yeniden doğrulanır; guest için açık confirmation gerekir. Body'deki başka bir user id kabul edilmez.

Cookie kullanan web isteğinde aynı origin/Fetch Metadata kontrolü zorunludur; native'i çalıştırmak için web CSRF kontrolü kaldırılmaz. Başarı `{data:{deleted:true},meta}`. Web cookie/session chunk'ları temizlenir; native credential/session iptal edilir. Server deletion sonucu doğrulanmadan cihazda başarı gösterilmez.

Public web kaynağı [/delete-account](../../app/(legal)/delete-account/page.tsx). Form gerçek endpoint'e JSON POST yapar, account'ta şifre/guest'te confirmation ister. Aktif hizmetteki kişisel oyun verisi kaldırılır; paylaşılan puzzle içeriği ve başka uygulamalara gönderilmiş davetler silinmiş sayılmaz. Yedek/operasyonel saklama ayrı politikaya tabidir; bu sözleşme doğrulanmamış bir silme SLA'sı veya anlık bütün-yedek-erasure garantisi vermez. Restore işlemi tamamlanmış silmeleri tekrar uygulamalıdır.


### Silme onayının kayıp yanıt sonrası kurtarılması

Native istemci eylemden **önce** silme body’sini, owner’ı ve aynı komutun recovery proof’unu SecureStore’a yazar. İlk silme yine geçerli principal/confirmation ve hesap için doğru şifre ister. Hesabın silinmesiyle aynı transaction’da `NativeDeletionReceipt` yazılır; UUID, capability SHA-256 hash’i ve created/expires timestamp dışında kullanıcı/email/şifre/raw secret tutulmaz. Receipt 90 gün geçerlidir; bounded cleanup süresi dolanları kaldırır.

Aynı UUID + secret ile aynı endpoint’e yeniden POST, session artık iptal olsa bile yalnız `{deleted:true}` sonucunu doğrular. Receipt varsa Bearer/cookie ve tekrar şifre doğrulamasından önce incelenir; bu capability yalnız o tamamlanmış silmenin onayıdır, başka hesabı silme yetkisi değildir. UUID aynı fakat secret farklıysa `409 COMMAND_ID_REUSE`, hâlâ tutulan ama süresi dolmuş receipt için `410 RECOVERY_EXPIRED` döner. Cleanup sonrası receipt bulunmaması hesabın var olduğu veya silinmediği anlamına gelmez. Secret tahmin edilemez olmalıdır ve loglanmaz.

Belirsiz yanıt yeni UUID ile tekrar edilmez veya otomatik guest yaratılarak gizlenmez. Başarıdan sonra cihazda owner ve birleşmiş eski guest owner’larının cache/draft/outbox/archive verisi temizlenir; ilgisiz hesaplar korunur. Local cleanup yarıda kalırsa SecureStore’daki onay ve owner listesiyle yeniden başlatılır. “Start a new guest” ayrı, açık bir kullanıcı eylemidir.

Backend rollout: `20261123000000_attempt_active_timing`, `20261129000000_attempt_stars` ve `20261130000000_user_username` ve `20261130010000_username_changed_at` dahil 26 migration uygulanmalıdır. Public contract paketi **1.5.0**'dır; `apps/mobile/package-lock.json` girdisi aynı sürümdedir. `X-ScoreLogic-Contract: 1.3` aktif oyun süresini, `1.4` yıldız alanlarını, `1.5` response'ları toleranslı parse eden client'ı adlandırır. API wire sürümü v1’dir. Deletion receipt migration'ı yalnız yerel test veritabanlarına uygulandı; `20261123000000_attempt_active_timing`, `20261129000000_attempt_stars` `20261130000000_user_username` ve `20261130010000_username_changed_at` henüz hiçbir paylaşılan veritabanına uygulanmadı.

Yıldız rollout notları:
- Migration, mevcut çözülmüş attempt'lerin yıldızlarını ve `bestStars` değerlerini doldurur. Migration ile bütün instance'ların yeni koda geçmesi arasında eski kodla çözülen attempt'ler `stars = null` kalır. Bütün instance'lar yeni koda geçince migration dosyasındaki `-- backfill:start` / `-- backfill:end` bloğu bir kez daha çalıştırılır; blok idempotenttir.
- Yeni kodla saklanan command receipt'leri `stars`/`bestStars` içerir. 1.4 öncesi bir sunucuya geri dönülürse bu receipt'lerin replay'i strict parse yüzünden hata verebilir; geri dönüş planı bunu hesaba katmalıdır.
- Legacy web route'ları (`app/api/*`) aynı mapper'ları kullandığı için yanıtlarına `stars`/`bestStars` eklenir. Web istemcisi bu yanıtları strict parse etmediği için değişiklik additive'dir.


## İleri uyumluluk ve sürüm

- **Response ve request:** Response şemaları (`z.object`) bilinmeyen alanları düşürür; request şemaları `z.strictObject` kalır. `meta.apiVersion` response’ta açık string’dir.
- **Açık enum'lar (`openEnum`):** Sunucunun ürettiği enum değerlerinde bilinmeyen değer korunur; istemci bunu güvenli şekilde işler. Attempt status bilinmiyorsa terminal/read-only kabul edilir ve bilgi notu gösterilir; bilinmeyen mode etiketi "Update required" olur. Request içinde echo edilen `hintTypes` bilinmeyen değerleri kabul eder.
- **Kapalı yapısal enum'lar:** `side` ve match outcome kapalıdır. İstemcinin seçtiği request alanları (`hintType`, attempt `kind`, silme `confirmation`) da kapalı kalır.
- **Hâlâ kırıcı değişiklikler:** Alan kaldırma, alan yeniden adlandırma ve yapısal enum değişikliği kırıcıdır; yeni alan/enum değeri eklemek kırıcı değildir.
- **İki katman:** 1.4 ve öncesi istemciler response'ları strict parse eder; sunucu bunları `X-ScoreLogic-Contract`'a göre yeni alanları silerek korur (`shapeForClientContract`). Contract **1.5** ve sonrası istemciler response'ları toleranslı parse eder; onlar için yeni alanların silinmesi gerekmez, yalnız yeni enum değerleri ve yapısal değişiklikler için `openEnum`/kapalı enum kuralları geçerlidir.
- **İstemci header’ları:** Mobil istemci her istekte `X-ScoreLogic-Contract: 1.5` ve `X-ScoreLogic-Client: <ios|android|web>/<appVersion>/<contractsVersion>` gönderir; mevcut contracts sürümü `1.5.0`.
- **Sürüm kapısı:** `NATIVE_MIN_APP_VERSION` (semver `x.y.z`; boş = kapalı) ayarlıysa, minimumun altındaki veya bozuk biçimli header `426` döner:
  `{ error: { code: 'UPGRADE_REQUIRED', message, details: { minAppVersion } }, meta }`. Header’sız istekler her zaman kabul edilir. Değer `prebuild`/`prestart` sırasında `scripts/validate-env.ts` ile doğrulanır.
- **Mobil 426 davranışı:** İstemci `'upgrade'` blocked durumuna geçer ve güncelleme ekranı gösterir. Outbox komutu ve `auth-pending` korunur; kullanıcı güncelledikten sonra aynı `requestId` ile devam edilir.
- **SQLite downgrade notu:** Bu build bilinmeyen enum değerlerini önbelleğe alabilir; üzerine eski (1.5.0 öncesi) bir preview build yeniden kurulursa önbellekteki satırlar okunamayan yerel veri (`INVALID_LOCAL_DATA`) olarak raporlanabilir, hiçbir şey silinmez. Store sürümleri hiçbir zaman downgrade olmadığından yalnız dahili preview build'leri etkilenir.

## Hata kodları

Hata gövdesi her zaman `{ error: { code, message, details? }, meta }` biçimindedir. `code` açık string'dir; istemci bilmediği kodu genel hata olarak gösterir. 409 `details` yapısı kontratta `conflictDetailsSchema` olarak tiplidir (bilinmeyen `reason` değerleri de parse edilir).

| HTTP | `code` | `details` | Ne zaman / istemci ne yapar |
|---|---|---|---|
| 400 | `BAD_REQUEST` | `issues?`, `reason?` (`CONTRACT_VERSION_REQUIRED` + `requiredContract`) | Şemaya uymayan istek. Aynı payload yeniden denenmez. |
| 401 | `UNAUTHORIZED` | – | Bearer yok, geçersiz veya hesap silinmiş. Tek refresh denenir, olmazsa oturum yenilenir. |
| 401 | `INVALID_CREDENTIALS` | – | Login e-posta/şifre hatalı. Kullanıcı olmayan e-posta da aynı yanıtı ve benzer süreyi alır. |
| 403 | `FORBIDDEN` | `requiredPuzzleId?`, `requiredCampaignLevel?` | Campaign kilidi: önceki seviye normal bitirilmemiş. Kilitli ekrana dönülür, retry yapılmaz. Misafirde hesap gerektiren işlem de 403'tür. |
| 404 | `NOT_FOUND` / `COMMAND_NOT_FOUND` | – | Puzzle yok; command receipt henüz commit edilmemiş (aynı command yeniden gönderilir). |
| 409 | `CONFLICT` | `reason: REVISION_CONFLICT \| REVISION_REQUIRED`, `expectedRevision`, `actualRevision`, `progress` | CAS çakışması. Sunucu board'u gösterilir, kullanıcı seçimi beklenir. |
| 409 | `CONFLICT` | `reason: HINT_STATE_CHANGED`, `actualHintCount` | `expectedHintCount` eski. Board yenilenir, hint tekrar istenmez. |
| 409 | `CONFLICT` | `reason: COMMAND_ID_REUSE` | Aynı command UUID farklı payload/puzzle ile kullanıldı. Yeni eylem için yeni UUID gerekir. |
| 409 | `CONFLICT` | `reason: ATTEMPT_NOT_FOUND \| ATTEMPT_TERMINAL \| IDEMPOTENCY_KEY_REUSE \| STALE_PROGRESS` | Attempt yok/bitti veya legacy web idempotency/eski progress çakışması. Puzzle yeniden okunur. |
| 409 | `CONFLICT` | `reason: AUTH_*`, `INSTALLATION_*`, `GUEST_*`, `MERGE_COMMAND_CONFLICT` | Auth command çakışmaları (bkz. Kimlik ve session). |
| 409 | `COMMAND_ID_REUSE` | – | Hesap silme kurtarma: aynı UUID farklı secret ile. |
| 409 | `EMAIL_IN_USE`, `USERNAME_TAKEN`, `USERNAME_CHANGE_TOO_SOON` | `reason?`, `retryAt?` | Kayıt/ad çakışması. `EMAIL_IN_USE` e-postanın kayıtlı olduğunu açıkça söyler; bu bilinçli ürün kararıdır (kayıt akışında net geri bildirim). |
| 410 | `RECOVERY_EXPIRED` | – | Silme onayı receipt'inin süresi dolmuş. |
| 413 | `PAYLOAD_TOO_LARGE` | – | Gövde sınırı aşıldı (command 64 KB, auth/silme 16 KB). Aynı gövde yeniden gönderilmez. |
| 426 | `UPGRADE_REQUIRED` | `minAppVersion` | Uygulama sürümü minimumun altında. Güncelleme ekranı; outbox korunur. |
| 429 | `RATE_LIMITED` | – | Kota doldu. `Retry-After` (saniye) beklenir; `RateLimit*` header'ları kalan kotayı verir. Kurallar: auth ve hesap silme IP başına dakikada 20 (silme ayrıca hesap başına), v1 GET okumaları kullanıcı başına dakikada 120, command'lar kendi kuralları. |
| 503 | `SERVICE_UNAVAILABLE` | – | Rate-limit backend'i veya campaign kataloğu geçici olarak yok. `Retry-After` kadar beklenip tekrar denenir. |
| 500 | `INTERNAL_ERROR` | – | Beklenmeyen hata. Idempotent command aynı UUID ile güvenle yeniden denenir. |

## Sınırlar ve doğrulama

- Şema geçerliliği sahiplik, campaign erişimi, canonical matematik veya CAS kabulü kanıtı değildir; servis katmanı bunları tekrar kontrol eder.
- Strict public puzzle/session/command DTO'larında yeni alan eklemek desteklenen client sözleşmesiyle birlikte değerlendirilir. Outer envelope/meta ek alanları düşürür; yanlış API sürümü kabul edilmez.
- Client'a private engine/Prisma/secret import edilmez. Açık yetkili Reveal'ın cevap içermesi public puzzle okumalarının çözüm sızdırmasından ayrıdır.
- Unit kontrat/form/web-CAS testleri: [mobile contracts](../../tests/unit/contracts/mobile-contracts.test.ts), [deletion](../../tests/unit/components/account-deletion.test.ts), [revision store](../../tests/unit/store/revision-conflict.test.ts), [web headers](../../tests/unit/api/web-revision-client.test.ts), [lifecycle](../../tests/unit/hooks/puzzle-lifecycle.test.ts).
- Gerçek PostgreSQL transaction, erişim/merge/rotation/revoke/deletion/CAS, native build ve fiziksel cihaz sonuçları ilgili integration/native kabul raporlarıyla ayrıca kapatılır.
