# Bulmaca yıldızları — uygulama planı

> **Ajanlar için:** Bu planı görev görev uygulamak için superpowers:subagent-driven-development (önerilen) ya da superpowers:executing-plans kullan. Adımlar `- [ ]` onay kutularıyla izlenir.

**Amaç:** Çözülen her denemeye sunucuda 1–3 yıldız vermek, bulmaca başına en iyi yıldızı saklamak, ve bunları contract 1.4 ile mobil bitiş ekranında ve seviye ızgarasında göstermek.

**Mimari:**
- Saf bir kural fonksiyonu (`lib/puzzles/stars.ts`) yıldızı süre, hint sayısı ve `effectiveDifficultyScore` değerinden hesaplar.
- `submit.ts` bu değeri çözüm transaction'ında `PuzzleAttempt.stars` alanına, en iyisini de `UserPuzzleProgress.bestStars` alanına yazar.
- Yeni alanlar `/api/v1` yanıtlarında yalnızca `X-ScoreLogic-Contract: 1.4` ve üstüne gönderilir.

**Teknoloji:** Next 16 route handler'ları, Prisma 5 / PostgreSQL, Zod 4 (`packages/contracts`), Vitest. Mobil tarafta Expo 58 / RN 0.88, Jest + RNTL ve node:test.

**Spec:** `docs/superpowers/specs/2026-11-29-puzzle-stars-design.md`

## Genel kısıtlar

- Kural `stars-v1`:
  - `par = 90 + effectiveDifficultyScore * 6` (saniye).
  - 3★: `hints == 0 && time <= par`.
  - 2★: `hints <= 2 && time <= 2 * par`.
  - Diğer çözümler 1★.
  - Çözülmemiş denemede `null`.
- `bestStars` hiçbir yolda azalmaz. Reveal yıldız yazmaz.
- `prisma/migrations/` altındaki uygulanmış migration'lar düzenlenmez. Yeni klasör: `20261129000000_attempt_stars`.
- `db:deploy`, `db:push`, `db:release` ya da uzak veritabanına dokunan komutlar çalıştırılmaz. Yalnızca yerel veritabanı kullanılır; `npm run local:up` öncesi kullanıcıya sorulur.
- `packages/contracts` yalnızca Zod içe aktarır. Mobil tarafa `lib/` ya da Prisma girmez.
- 1.3 istemcisine giden hiçbir v1 yanıtında `stars` ya da `bestStars` bulunmaz.
- Ekran metni İngilizce, dokümanlar Türkçe. Emoji yok.
- Animasyonlar yalnızca transform/opacity kullanır ve reduced motion desteklenir.

## İnceleme odağı

1. **1.3 istemcisi.** Kampanya katalog yanıtında (`progress[].bestStars`) ve komut makbuzlarında (`result.progress.currentAttempt.stars`) yeni alan görmemeli. Görev 3'teki gating testi her iki yolu da kapsar.
2. **Replay daha az yıldızla bitiyor.** `bestStars` eski değerinde kalmalı, `currentAttempt.stars` düşük değeri göstermeli. Görev 2 integration testi.
3. **Aynı submit'in idempotent tekrarı.** Yıldız yeniden hesaplanmamalı ve receipt aynı kalmalı. Görev 2'de mevcut replay testine yıldız assert'i eklenir.
4. **Guest birleşmesi.** Guest 3★, hesap 1★ ise birleşik progress `bestStars = 3` olmalı. Görev 2'de `mergePolicy` unit testi.
5. **Eski sunucu ya da önbellekte `bestStars` yok.** Izgara karosu tik görünümüne düşmeli, çökmemeli. Görev 4 bileşen testi.

---

### Görev 1: Kural fonksiyonu

**Dosyalar:**
- Oluştur: `lib/puzzles/stars.ts`
- Test: `tests/unit/puzzles/stars.test.ts`

**Arayüzler:**
- Üretir:
  - `export const STARS_VERSION = 'stars-v1'`
  - `export const PAR_BASE_SEC = 90`
  - `export const PAR_PER_SCORE_SEC = 6`
  - `export function parTimeSec(effectiveDifficultyScore: number): number`
  - `export function starsFor(input: { elapsedTimeSec: number; hintsUsed: number; effectiveDifficultyScore: number }): 1 | 2 | 3`

- [ ] **Adım 1: Başarısız testi yaz.** Assert'ler:
  - `parTimeSec(15) === 180`
  - `starsFor({ elapsedTimeSec: 180, hintsUsed: 0, effectiveDifficultyScore: 15 }) === 3` (par'a eşit süre)
  - `starsFor({ elapsedTimeSec: 181, hintsUsed: 0, effectiveDifficultyScore: 15 }) === 2`
  - `starsFor({ elapsedTimeSec: 100, hintsUsed: 1, effectiveDifficultyScore: 15 }) === 2`
  - `starsFor({ elapsedTimeSec: 360, hintsUsed: 2, effectiveDifficultyScore: 15 }) === 2`
  - `starsFor({ elapsedTimeSec: 361, hintsUsed: 2, effectiveDifficultyScore: 15 }) === 1`
  - `starsFor({ elapsedTimeSec: 10, hintsUsed: 3, effectiveDifficultyScore: 15 }) === 1`
- [ ] **Adım 2:** `npx vitest run tests/unit/puzzles/stars.test.ts` çalıştır. Modül bulunamadığı için FAIL beklenir.
- [ ] **Adım 3:** `lib/puzzles/stars.ts` dosyasını yaz.
- [ ] **Adım 4:** Testi tekrar çalıştır, PASS beklenir.
- [ ] **Adım 5:** Commit: `feat(puzzles): add stars-v1 rule`

### Görev 2: Şema, migration, submit ve merge

**Dosyalar:**
- Değiştir: `prisma/schema.prisma`
  - `PuzzleAttempt.stars Int?`
  - `UserPuzzleProgress.bestStars Int @default(0)`
- Oluştur: `prisma/migrations/20261129000000_attempt_stars/migration.sql`
- Değiştir:
  - `lib/services/puzzle-handlers/submit.ts`
  - `lib/db/queries/progress.ts` (`upsertPuzzleProgress` girdisine `bestStars?: number`, select'e `bestStars: true`)
  - `lib/db/mappers/attempt.ts` (`puzzleAttemptSummarySelect` ve `mapPuzzleAttemptSummary` içine `stars`)
  - `lib/db/mappers/progress.ts` (envelope'a `bestStars`)
  - `lib/contracts/progress.ts` (`PuzzleAttemptSummary.stars?: number | null`, `PuzzleProgressEnvelope.bestStars?: number`)
  - `lib/contracts/user.ts` (`UserProgressSummaryItem.bestStars?: number`)
  - `lib/db/queries/users.ts` (iki progress select'ine `bestStars: true` ve mapper'a aktarım)
  - `lib/auth/mergePolicy.ts` (`MergeAttemptRecord.stars: number | null`, `MergedProgressSnapshot.bestStars: number`)
  - `lib/auth/anonymousMerge.ts` (attempt select'ine `stars`, progress yazımına `bestStars`)
  - `packages/contracts/src/game.ts`:
    - `puzzleAttemptSummarySchema.stars: z.number().int().min(1).max(3).nullable().optional()`
    - `puzzleProgressEnvelopeSchema.bestStars: z.number().int().min(0).max(3).optional()`
    - `userProgressItemSchema.bestStars: z.number().int().min(0).max(3).optional()`

  Mapper `puzzleProgressEnvelopeSchema.parse` çağırdığı için contract şeması bu görevde genişler. Sürüm ve gating Görev 3'te yapılır.
- Test:
  - `tests/unit/auth/merge-policy-stars.test.ts` (ya da mevcut merge policy testine ekleme)
  - `tests/integration/stars.integration.test.ts`
  - `tests/integration/stars-backfill.integration.test.ts`

**Arayüzler:**
- Tüketir: Görev 1'deki `starsFor`.
- Üretir:
  - Attempt summary üzerinde `stars: 1|2|3|null`.
  - Progress envelope ve user progress item üzerinde `bestStars: 0..3`.

- [ ] **Adım 1: Merge testi.**
  - Girdi: `deriveMergedProgressSnapshot({ attempts: [solved stars 3, solved stars 1 daha hızlı], ... })`.
  - Beklenen: `bestStars === 3`. Hiç solved deneme yoksa `0`.
- [ ] **Adım 2: Integration testi** (`stars.integration.test.ts`, `native-api.integration.test.ts` kurulumunu örnek al).
  1. Hintsiz ve par altındaki doğru submit: `progress.currentAttempt.stars === 3`, `progress.bestStars === 3`.
  2. Replay 3 hint ile çözülür: `currentAttempt.stars === 1`, `bestStars === 3`.
  3. Reveal edilmiş deneme: `stars === null`.
  4. Aynı submit `commandId` ile tekrar edilir: yanıttaki `stars` değişmez.
  5. Kampanya kataloğunda `progress[].bestStars === 3`.

  Test isteği `X-ScoreLogic-Contract: 1.4` gönderir.
- [ ] **Adım 3: Migration SQL'ini yaz.**
  - Kolonlar ve `CHECK ("stars" IS NULL OR "stars" BETWEEN 1 AND 3)` eklenir.
  - `puzzle_attempts` backfill'i: `status = 'SOLVED'` satırlar için `puzzles."effectiveDifficultyScore"` ile join'leyip `stars-v1` kuralını `CASE` ile hesaplar.
  - `user_puzzle_progress."bestStars"` = aynı `userId`/`puzzleId` için `MAX(stars)`; yoksa `0`.
  - Yorum satırında kuralın `lib/puzzles/stars.ts` ile aynı olduğu yazılır.
- [ ] **Adım 4: Backfill eşitlik testi** (`stars-backfill.integration.test.ts`).
  - Migration öncesi durum taklit edilir: farklı süre ve hint'li SOLVED denemeler eklenip `stars` null'a çekilir.
  - Migration'daki backfill SQL'i dosyadan okunup çalıştırılır.
  - Her satır `starsFor` sonucuyla karşılaştırılır.
- [ ] **Adım 5: Uygula.**
  - `npx prisma generate`.
  - `submit.ts`: puzzle `effectiveDifficultyScore` değeri seçilir.
  - Doğru çözümde `stars = starsFor(...)` `puzzleAttempt.update` içine yazılır.
  - `bestStars = Math.max(currentProgress?.bestStars ?? 0, stars ?? 0)` `upsertPuzzleProgress` içine verilir.
  - Mapper, select ve merge alanları eklenir.
- [ ] **Adım 6: Testleri çalıştır.**
  - `npm run type-check && npm run lint && npm run test:unit`
  - Kullanıcı onayıyla `npm run local:up`, ardından `npm run test:integration:local`.
  - Hepsi PASS beklenir.
- [ ] **Adım 7:** Commit: `feat(stars): award and store stars on solved attempts`

### Görev 3: Contract 1.4 ve v1 gating

**Dosyalar:**
- Değiştir:
  - `lib/api/v1.ts`
  - `lib/services/mobile-api.ts` (yalnızca `ACTIVE_TIMING_CONTRACT` kullanımı yeni API'ye taşınıyorsa)
  - `packages/contracts/package.json`: `"version": "1.4.0"`
  - `docs/mobile/api-v1.md`
  - `docs/product-rules.md` (yeni "Yıldızlar" alt bölümü, kural metni spec'ten)
- Test: `tests/unit/api/contract-gating.test.ts`

**Arayüzler:**
- Üretir:
  - `export const STARS_CONTRACT = '1.4'`
  - `export function clientContractMinor(request: Request): number`: başlık yoksa ya da bozuksa 2. `major > 1` ise `Infinity`.
  - `supportsActiveTiming` korunur; `clientContractMinor(request) >= 3` döner.
- Davranış: `shapeForClientContract` attempt summary'den `stars` alanını ve `bestStars` alanını (progress envelope ve user progress item, yani `puzzleId` ve `status` taşıyan her nesne) minor < 4 iken çıkarır. Timing alanları minor < 3 iken çıkarılmaya devam eder.

- [ ] **Adım 1: Gating testi.** Her biri `withClientContract` içinde `shapeForClientContract` çalıştırır:
  - Başlık `1.3`, `{ progress: { bestStars: 2, currentAttempt: { id, kind, status, submissionCount, stars: 3, timingMode: 'ACTIVE' } } }` girdisi. Çıktıda `stars` ve `bestStars` yok, `timingMode` var.
  - Başlık `1.4`: iki alan da var.
  - Başlık yok: `stars`, `bestStars` ve `timingMode` yok.
  - Katalog biçimi `{ puzzles: [], progress: [{ puzzleId, status, bestStars: 1 }] }`, başlık `1.3`: `bestStars` yok.
- [ ] **Adım 2:** Testi çalıştır. `stars` hâlâ göründüğü için FAIL beklenir.
- [ ] **Adım 3:** Uygula. Contract scope `{ minor: number }` taşır.
- [ ] **Adım 4:** `npm run type-check && npm run lint && npm run test:unit` çalıştır, PASS beklenir.
- [ ] **Adım 5:** Dokümanları güncelle. `api-v1.md`'ye 1.4 alanları ve gating, `product-rules.md`'ye kural ve "bestStars düşmez, reveal yıldız almaz" eklenir.
- [ ] **Adım 6:** Commit: `feat(v1): gate stars fields behind contract 1.4`

### Görev 4: Mobil gösterim

**Dosyalar:**
- Değiştir:
  - `apps/mobile/src/core/http.ts`: `CONTRACT_VERSION = '1.4'`
  - `apps/mobile/src/core/game-view.ts`: `levelState` yanında `bestStarsFor(item: CatalogItem, progress: SavedProgress[]): number | null` (alan yoksa `null`)
  - `apps/mobile/src/ui/screens/solved/SolvedScreen.tsx`
  - `apps/mobile/src/ui/screens/pack/LevelGrid.tsx`
  - `apps/mobile/src/ui/screens/pack/PackScreen.tsx` (yıldız haritasını grid'e aktarmak için)
  - `apps/mobile/src/design/fixtures.ts`: Beginner 1–8'e örnek `bestStars` `[3,3,2,3,1,2,3,2]`; Solved fixture'ında `currentAttempt.stars = 3`, `bestStars = 3`
- Oluştur: `apps/mobile/src/ui/screens/solved/StarRow.tsx`
  - `export function StarRow({ stars, size, reduced, animate }: { stars: number; size: number; reduced: boolean; animate: boolean })`
  - 3 yuva, dolu/boş `star` ikonu. `animate` açıksa her yuva 120 ms arayla `usePop` benzeri scale+opacity ile dolar.
  - `accessible`, `accessibilityLabel` = `"${stars} of 3 stars"`.
- Test:
  - `apps/mobile/tests/components/solved.test.tsx`
  - `apps/mobile/tests/components/player.test.tsx` (pack grid testleri burada değilse `home.test.tsx`)
  - `apps/mobile/tests/game-view.test.ts`

**Arayüzler:**
- Tüketir: Görev 2–3'teki `currentAttempt.stars` ve `progress[].bestStars`. Mobilde bunlar `@scorelogic/contracts` tipleri olarak gelir.

- [ ] **Adım 1: Başarısız testler.**
  - **Solved:** fake server `stars: 2` döndürünce `getByLabelText('2 of 3 stars')` bulunur. Replay'de `stars: 1`, `bestStars: 3` ise `getByText('Best: 3 stars')` görünür.
  - **Grid:** `bestStars: 2` olan çözülmüş seviyede etiket `'Level 1, solved, 2 of 3 stars'` olur. `bestStars` alanı olmayan progress'te etiket `'Level 1, solved'` olur ve tik görünür.
  - **game-view:** `bestStarsFor` alan yoksa `null`, varsa sayıyı döndürür.
- [ ] **Adım 2:** `npm --prefix apps/mobile run test:components` ve `npm --prefix apps/mobile test` çalıştır, FAIL beklenir.
- [ ] **Adım 3: Uygula.**
  - Solved: `StarRow` "Solved!" altında 28 pt boyutunda, `animate` açık.
  - Grid karosu: tik yerine alt kenarda 9 pt `StarRow` (`animate=false`). Boş yıldızlar `color.boardLabel` tonunda.
- [ ] **Adım 4: Studio ile görsel kontrol.** `design-studio-redesign` çalışırken `screen=Solved` ve `screen=Pack` ekranlarına 360 ve 768 genişlikte bakılır.
  - Yıldızlar taşmamalı.
  - Karo yüksekliği 52 pt kalmalı.
  - Reduced motion'da yıldızlar animasyonsuz görünmeli.
- [ ] **Adım 5: Mobil kontroller.** `type-check`, `test`, `test:components`, `check:a11y` çalıştırılır; hepsi PASS beklenir.
- [ ] **Adım 6:** Commit: `feat(mobile): show stars on the solved screen and level grid`

### Görev 5: İnceleme ve son doğrulama

- [ ] **Adım 1:** `contract-parity-checker` ve `puzzle-integrity-auditor` ajanlarını değişen dosyalarla çalıştır. Bulguları düzelt.
- [ ] **Adım 2:** `/verify` çalıştır: root type-check, lint, unit; onayla integration; mobilin tamamı. Sonucu raporla.
- [ ] **Adım 3:** Gerekirse düzeltme commit'i at. Push yapma.
