# Bulmaca yıldızları — tasarım

> Tarih: 2026-11-29 · Dal: `feat/mobile-ui-polish` · Durum: onay bekliyor

## Amaç

Bir bulmacanın nasıl bitirildiği görünür olsun. Hızlı ve yardımsız çözüm daha çok ödüllendirilsin. Oyuncunun eski seviyeleri replay ile iyileştirmek için bir nedeni olsun. Yıldızlar bitiş ekranında ve Campaign seviye ızgarasında görünür.

## Hedefler

- Her çözülen denemeye (attempt) 1–3 yıldız verilir.
- Yıldızı sunucu hesaplar ve saklar. İstemci hesaplamaz; yalnızca gösterir.
- Seviye ızgarasında o seviyedeki en iyi yıldız görünür. Replay ile yıldız artabilir, hiç düşmez.
- Daily bulmacalar da yıldız alır ve bitiş ekranında gösterilir.

## Hedef dışı

- Web istemcisinde yıldız gösterimi. Legacy web route'ları aynen kalır.
- Yıldız toplamına bağlı kilit açma, lider tablosu ya da istatistik ekranı.
- Gerçek çözüm sürelerine göre otomatik eşik ayarı.

## Anti-hedefler

Şunlar olursa iş, teknik olarak çalışsa bile başarısız sayılır:

- Yüklü eski uygulamalar (contract 1.3) yeni alanlar yüzünden yanıtı parse edemiyor.
- Bir replay, oyuncunun daha önce kazandığı yıldızı düşürüyor.
- Reveal ile biten bir deneme yıldız alıyor.

## Kural (`stars-v1`)

```text
par   = 90 sn + effectiveDifficultyScore × 6 sn
3 ★   hint = 0  ve  süre ≤ par
2 ★   hint ≤ 2  ve  süre ≤ 2 × par
1 ★   diğer tüm çözümler
yok   reveal ile biten, terk edilen ya da süren denemeler (stars = null)
```

- **Süre:** Resmi süre olan `PuzzleAttempt.elapsedTimeSec` kullanılır. WALL ve ACTIVE zamanlama modlarında aynı alan geçerlidir.
- **Hint:** `PuzzleAttempt.hintsUsed` kullanılır.
- **Zorluk skoru:** Puzzle'ın yayınlanmış `effectiveDifficultyScore` değeri. Bu değer yayın sonrası değişmediği için yıldız kalıcıdır.
- **Örnek par süreleri:** skor 15 → 3:00, skor 36 → 5:06, skor 48 → 6:18.
- **Sürüm:** Kural sürümlüdür. Eşikler ileride değişirse yeni bir sürüm (`stars-v2`) yazılır; eski denemelerin yıldızı değişmez.

## Yaklaşımlar

1. **Sunucu hesaplar ve denemeye yazar (seçilen).**
   - Kalıcıdır, denetlenebilir, eski sonuçlar değişmez.
   - Migration ve backfill gerektirir.
2. **Sunucu her okumada anlık hesaplar.**
   - Migration gerekmez.
   - Kural değişince eski yıldızlar sessizce değişir. Izgara her okumada puzzle zorluk skorlarını da yüklemek zorunda kalır.
3. **İstemci hesaplar.**
   - En hızlı yol.
   - Sonuç sunucu otoritesi dışında kalır ve kural iki yerde tutulur. "Resmi sonuç sunucudandır" kuralına aykırı; elendi.

## Veri modeli (yeni migration)

- **`PuzzleAttempt.stars Int?`**: Yalnızca SOLVED denemede 1–3, diğer durumlarda null.
- **`UserPuzzleProgress.bestStars Int @default(0)`**: O bulmacadaki en iyi yıldız. 0 "henüz yıldız yok" demektir.
- **`starsVersion` kolonu tutulmaz.** Sürüm, kuralın kodundaki sabittir. v2 gelirse kolon o zaman eklenir.
- **Backfill (aynı migration içinde SQL):**
  - Mevcut SOLVED denemeler için `stars`, puzzle'ın `effectiveDifficultyScore` değeriyle hesaplanır.
  - Her progress için `bestStars` = o kullanıcı/puzzle çiftindeki SOLVED denemelerin en yüksek `stars` değeri.
  - Backfill SQL'i, TypeScript kuralıyla aynı sonucu verdiği bir test ile doğrulanır.

## Sunucu

**Kural fonksiyonu**
- `lib/puzzles/stars.ts` dosyasına saf bir `starsFor({ elapsedTimeSec, hintsUsed, effectiveDifficultyScore })` fonksiyonu eklenir. Sabitleri `STARS_VERSION`, `PAR_BASE_SEC` ve `PAR_PER_SCORE_SEC` olur.
- Unit testlerde sınır değerler denenir: par'a tam eşit süre, 2 hint, 3 hint ve 2 × par.

**Çözüm anı (`submit.ts`)**
- Doğru çözümde aynı transaction içinde `stars` hesaplanıp denemeye yazılır.
- Progress'in `bestStars` değeri `max(eski, yeni)` olarak güncellenir.
- `bestAttempt` seçimi (süre, sonra hint) değişmez. `bestStars` bundan bağımsızdır, çünkü en hızlı deneme en çok yıldızlı deneme olmayabilir.
- Puzzle'ın `effectiveDifficultyScore` değeri transaction içinde zaten okunan puzzle kaydından alınır. Gerekirse select genişletilir.

**Diğer handler'lar**
- Reveal (`answer.ts`) ve terk edilen denemeler `stars`'a dokunmaz.
- `bestStars` hiçbir yolda azaltılmaz.

**Hesap silme ve guest birleştirme**
- Silme mevcut cascade ile `stars` ve `bestStars` değerlerini de siler.
- Guest birleştirmesinde `lib/auth/mergePolicy.ts` içindeki `deriveMergedProgressSnapshot`, birleşen SOLVED denemelerin `stars` değerlerinin en yükseğini `bestStars` olarak yazar. Denemeler birleşmeyle taşındığı için ayrı bir veri kaynağı gerekmez.

## API (contract 1.4)

**Yeni opsiyonel alanlar**
- `puzzleAttemptSummarySchema.stars`: `number (1–3) | null`
- `puzzleProgressEnvelopeSchema.bestStars`: `number (0–3)`
- `userProgressItemSchema.bestStars`: `number (0–3)`. Campaign katalog yanıtındaki `progress` listesi bu şemayı kullanır.

**Eski sürümlerle uyumluluk**
- Şemalar `.strict()` olduğu için 1.3 istemcileri bilinmeyen alanı reddeder. Bu yüzden `lib/api/v1.ts` içindeki `shapeForClientContract`, timing alanlarına benzer şekilde 1.4 alanlarını da kapılar: istek `X-ScoreLogic-Contract: 1.4` ya da daha yenisini bildirmiyorsa `stars` ve `bestStars` çıkarılır.
- Kapı mantığı tek bir "client contract minor" değerine genelleştirilir: 1.3 alanları ≥ 1.3'te, 1.4 alanları ≥ 1.4'te gönderilir.
- Saklanan command receipt'leri tam şekliyle kalır; çıkarma işlemi serileştirme sırasında yapılır.

**Paket ve dokümantasyon**
- `packages/contracts` sürümü 1.4.0 olur.
- `docs/mobile/api-v1.md` ve `docs/product-rules.md` güncellenir (yeni "Yıldızlar" bölümü).

## Mobil

- `CONTRACT_VERSION = '1.4'`.
- **Bitiş ekranı:** "Solved!" başlığının altında 3 yıldız yuvası gösterilir. Kazanılanlar dolu, diğerleri boş olur.
  - Yuvalar sırayla dolar: her biri yaklaşık 120 ms ve yalnızca transform/opacity ile. Reduced motion açıksa hepsi bir anda görünür.
  - Ekran okuyucu "2 of 3 stars" der.
  - Replay'de yıldız önceki en iyiden düşükse "Best: 3 stars" notu eklenir.
- **Seviye ızgarası:** Çözülmüş seviye karosunda tik işaretinin yerine altta 3 küçük yıldız gösterilir (dolu/boş). Erişilebilirlik etiketi "Level 4, solved, 2 of 3 stars" olur.
- **Eksik veri:** `bestStars` gelmezse (eski sunucu ya da cache) karo bugünkü tik görünümünde kalır.
- **Hint'li çözüm:** Bugünkü "PERFECT" rozeti kalır, çünkü hintsiz çözümü ayrıca vurgular.
- **Doğrulama:** Studio fixture'larına yıldızlı seviyeler eklenir. 360 ve 768 genişlikte görsel kontrol yapılır.

## Test ve doğrulama

**Root**
- `starsFor` unit testleri.
- Submit integration testi:
  - doğru çözüm `stars` yazıyor,
  - replay daha düşük yıldız alırsa `bestStars` düşmüyor,
  - reveal `stars` = null bırakıyor.
- Contract gating testi: 1.3 isteğinde `stars` ve `bestStars` yok, 1.4 isteğinde var.

**Backfill**
- Örnek verilerle SQL ve TypeScript eşitliği.

**Mobil**
- Solved ekranındaki yıldız sayısı ve erişilebilirlik etiketi.
- Izgara karosunda yıldız gösterimi.
- `bestStars` yokken tik görünümüne düşüş.

**Çalıştırılacak komutlar**
- `npm run type-check`, `lint`, `test:unit`
- `npm run test:integration:local`: yerel Postgres gerektirir; `local:up` öncesi sorulur.
- Mobil kontrollerin hepsi.
- `contract-parity-checker` ve `puzzle-integrity-auditor` incelemeleri.

## Kısıtlar

- Mevcut migration'lar düzenlenmez; yeni migration eklenir.
- `db:deploy` ya da üretim/ortak veritabanına dokunan hiçbir komut sormadan çalıştırılmaz. Migration yalnızca yerel veritabanında denenir.
- İstemciye çözüm verisi gitmez. Yıldız yalnızca süre, hint sayısı ve yayınlanmış zorluk skorundan türetilir.

## Benim verdiğim kararlar (kontrol et)

- Daily bulmacalar da yıldız alır.
- Par formülündeki sabitler (90 sn taban, skor başına 6 sn).
- Yıldız 2 için hint sınırı ≤ 2.
- Izgarada tik yerine yıldız gösterilir.
- Bitişte "PERFECT" rozeti kalır.
- `starsVersion` kolonu şimdilik yok.

## Builder'a bırakılanlar

- Yıldız ikonunun tam çizimi; kit `Icon` setinde `star` var.
- Izgara karosundaki yıldız boyutu: yaklaşık 8–9 pt, 52 pt karoya sığacak şekilde.
- Merge sırasında `bestStars`'ın progress upsert'üne aktarıldığı tam çağrı yeri.
