# Mobil arayüz yeniden tasarımı — uygulama planı

> **Ajanlar için:** Bu planı görev görev uygulamak için superpowers:subagent-driven-development (önerilen) ya da superpowers:executing-plans kullan. Adımlar `- [ ]` onay kutularıyla izlenir.

**Amaç:** `apps/mobile/src/ui/**` katmanını onaylı spec'e göre sıfırdan yeniden yazmak. Kapsam: yeni token'lar, kit bileşenleri, hareket kuralları, oyun ekranı, notlar, Analyze, Home/Pack, kalan ekranlar ve durum ekranları.

**Mimari:**
- `src/core/**` korunur. Çekirdeğe yalnızca üç ekleme yapılır: kalem notları, otomatik analiz ve birkaç saf görünüm yardımcısı.
- UI tek bir native stack üzerinde kurulur. Sekme çubuğu yoktur.
- Görsel dil `ui/theme/tokens.ts` içinde, tekrar kullanılan parçalar `ui/kit/` içinde, hareket kuralları `ui/motion/` içinde durur.
- Her ekran design studio'da fixture'larla görünür.

**Teknoloji:** Expo SDK 58, React Native 0.88, React Navigation 7 (native-stack), Reanimated 4 + Worklets, Gesture Handler, expo-haptics, react-native-svg, Jest + @testing-library/react-native.

**Spec:** `docs/mobile/ui-ux-yeniden-tasarim-2026-11-22.md`. Onaylı mockup'lar `docs/mobile/ui-yeniden-tasarim-mockups/` altında. Her görevden önce spec'te ilgili bölümü oku.

## Genel kısıtlar

- `apps/mobile` yalnızca `@scorelogic/contracts` içe aktarır. `lib/engine`, Prisma, sunucu env'i ya da `@/` alias'ı kullanılmaz.
- İstemci çözmez. Check işaretleri yalnızca `feedbackMarks` ve `checkedFeedback` üzerinden gelir (`src/core/game-view.ts`).
- `requestId`, `expectedHintCount` ve `baseRevision` mantığına dokunulmaz.
- Tüm iş `feat/mobile-ui-redesign` dalındaki worktree'de yapılır. **`main`'e commit ya da push yok.**
- Bağımlılık eklemeden önce kullanıcıya sorulur. Kurulum yalnızca `npx expo install` ile yapılır.
- Dokunma hedefi en az 44 pt, tercihen 48 (`minHeight: 48` ya da `hitSlop`).
- Animasyonlar yalnızca `transform` ve `opacity` kullanır.
  - Easing: `Easing.bezier(0.23, 1, 0.32, 1)`.
  - Sheet: `withSpring` ile `{ duration: 300, dampingRatio: 0.8 }`.
  - Azaltılmış hareket desteği her animasyonla birlikte gelir.
  - `runOnJS` yok; RN thread'e dönüş `scheduleOnRN` ile yapılır.
- Haptik: her kullanıcı eylemi için en fazla bir tane, görsel değişimle aynı karede, hiçbir zaman tek geri bildirim olarak değil.
- Ekran metni İngilizce, dokümanlar Türkçe.
- Renk kuralları:
  - Koyu yeşil yalnızca skorbord/Final Table bloğunda, verilen hücrelerde ve ana butonda kullanılır.
  - Lime açık zeminde yalnızca Daily Play butonunda kullanılır.
  - Emoji yok.
- Puzzle açılış animasyonu en fazla 1 sn sürer (spec §9 değerleri).
- Analyze modunda canlı güncellenen yalnızca tablo sayılarıdır. SAT/UNSAT ve `issues` yalnızca "Check board" ile gösterilir.
- Her görev, Görev 1'in sonundaki "Doğrulama komutu" ile biter. Ekran içeren görevlerde ayrıca studio'dan 375 ve 768 genişlikte ekran görüntüsü alınır ve kontrol edilir.

## İnceleme odağı

1. **Sheet açıkken bekleyen istek.** Hint, Reveal ya da yeni deneme isteği sürerken sheet kapatılırsa ya da uygulama arka plana geçerse, istek bir kez sonuçlanmalı ve UI takılı kalmamalı. Bugünkü testler bunu kapsıyor ve aynen taşınır (Görev 6).
2. **Büyük yazı (200%).** Hücre ve tuş rakamları taşmamalı, dock ekranı kapatmamalı, skorbord yapışkanlıktan çıkmalı (Görev 4 testi).
3. **Hızlı ardışık giriş ve Analyze.** Art arda tuşlamada yalnızca son tahta için istek gitmeli. 3 sn'de birden fazla istek gitmemeli. 429 ve çevrimdışı durumda hata ekranı açılmamalı (Görev 9 testi).
4. **Eski serbest metin notlar.** Web'den gelen "maybe 2" gibi bir not aday sayılmamalı ve silinmemeli. Yalnızca "Clear note" ile silinebilmeli (Görev 8 testi).
5. **Oyun sırasında sahip değişimi.** Giriş, çıkış ya da silme sırasında eski oyuncunun tahtası görünmemeli ve giriş kilitli olmalı (Görev 12 testi; bugünkü "session recovery" testi taşınır).

---

## Dosya yapısı

```
apps/mobile/src/
  core/notes.ts              (yeni)  aday biçimi: parseCandidates, formatCandidates
  core/game-view.ts          (ekle)  nextEditableCell, analysisCell, packSummary, continueTarget
  core/controller.ts         (ekle)  setCandidates, clearSideNote, setAutoAnalysis, requestAnalysis, analysisPaused
  ui/theme/tokens.ts         color, font, radius, space, shadow, motion
  ui/theme/fonts.ts          fontMap (useFonts için)
  ui/kit/Icon.tsx            IconName birleşimi ve SVG yolları
  ui/kit/Press3D.tsx         basılabilir tuş yüzeyi (alt kenar + scale 0.97)
  ui/kit/Button.tsx, IconButton.tsx, Card.tsx, ScoreboardStrip.tsx, ProgressBar.tsx, Ring.tsx
  ui/kit/Sheet.tsx           alttan sheet, sürükleyerek kapatma, odak yönetimi
  ui/kit/Toast.tsx           ToastProvider ve useToast
  ui/kit/Skeleton.tsx        parıltılı iskelet blokları
  ui/motion/useReducedMotion.ts  (eski dosyanın mantığı taşınır)
  ui/motion/haptics.ts       haptic(kind)
  ui/motion/entrance.ts      entranceDelay, useEntrance
  ui/navigation/RootStack.tsx    AppShell yerine geçer: stack, deep link, intent, offline şeridi
  ui/navigation/intent.ts    routeForIntent
  ui/screens/game/*          GameScreen, ScoreboardBlock, FinalTable, AnalysisTable, FixtureRow, ScoreCell, Dock, Keypad, sheets/*
  ui/screens/solved/SolvedScreen.tsx, ui/screens/game/RevealedPanel.tsx
  ui/screens/home/HomeScreen.tsx, ui/screens/pack/PackScreen.tsx
  ui/screens/stats/StatsScreen.tsx
  ui/screens/account/*       AccountScreen, AuthScreen, DeleteScreen, InfoScreen
  ui/screens/states/*        LoadingSkeletons, OfflineStrip, SectionError, UpdateRequired, FullScreenState, ConflictSheet
  ui/usePlayerResource.ts    (eskisi taşınır)
  ui/services.ts, ui/CrashBoundary.tsx   (kalır)
  App.tsx, App.web.tsx, design/fixtures.ts   (güncellenir)
apps/mobile/tests/components/*.test.tsx     yeni UI'a göre yeniden yazılır
apps/mobile/tests/notes.test.ts, tests/game-view.test.ts, tests/analysis.test.ts   (yeni, node:test)
```

---

### Task 1: Worktree, bağımlılıklar ve temiz zemin

**Dosyalar:**
- Oluştur: `.worktrees/mobile-ui-redesign` (`superpowers:using-git-worktrees` ile, dal `feat/mobile-ui-redesign`, kaynak `main`)
- Kopyala: spec, mockup klasörü ve bu plan, worktree içindeki `docs/mobile/` klasörüne
- Değiştir: `apps/mobile/package.json` (`npx expo install` ile), `apps/mobile/app.config.ts`, `apps/mobile/assets/fonts/`
- Sil: `apps/mobile/src/ui/**`. Silmeden önce iki dosya taşınır:
  - `useReducedMotion.ts` → `ui/motion/useReducedMotion.ts`
  - `player/usePlayerResource.ts` → `ui/usePlayerResource.ts`
- Kalır: `ui/services.ts` ve `ui/CrashBoundary.tsx`.

**Arayüzler:**
- Üretir: aşağıdaki doğrulama komutu. Sonraki her görev bu komutla biter.

- [ ] **1. adım:** Kullanıcıya bağımlılık onayını sor. Liste: `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `expo-haptics` ve iki font dosyası, Figtree Bold ile ExtraBold (OFL). Onay gelmeden kurma.
- [ ] **2. adım:** `cd apps/mobile && npx expo install react-native-reanimated react-native-worklets react-native-gesture-handler expo-haptics` komutunu çalıştır. Beklenen sonuç: `package.json` ve `package-lock.json` güncellenir; `npx expo install --check` yeni bir uyumsuzluk göstermez. `jest-expo` uyumsuzluğu zaten vardı; ona dokunma.
- [ ] **3. adım:** `Figtree-Bold.otf` ve `Figtree-ExtraBold.otf` dosyalarını resmi Figtree deposundan (github.com/erikdkennedy/figtree, OFL) `assets/fonts/` klasörüne ekle. İndirmeden önce dosya adı, kaynak ve boyutu kullanıcıya söyle.
- [ ] **4. adım:** `app.config.ts` dosyasını güncelle:
  - `orientation` değerini `'portrait'` yap.
  - `ios.requireFullScreen` ekleme; iPad serbest kalır (spec §8.10).
  - `infoPlist` içine `CADisableMinimumFrameDurationOnPhone: true` ekle.
- [ ] **5. adım:** Jest kurulumunu güncelle:
  - `tests/components/setup.ts` dosyasına şu mock'ları ekle: `react-native-reanimated/mock` (ya da Reanimated 4 belgelerindeki `setUpTests()`), `react-native-gesture-handler/jestSetup` ve `jest.mock('expo-haptics')`.
  - `jest.config.cjs` dosyasındaki `transformIgnorePatterns` içine `react-native-worklets` paketini ekle.
  - Sürüme özgü kurulumu Context7 ya da Expo MCP üzerinden Reanimated 4 test belgesinden doğrula.
- [ ] **6. adım:** Eski `src/ui/**` klasörünü sil.
  - `scripts/lib/contrast.ts` dosyasının `packages/design-tokens` importunu kaldır. Bu dosya Görev 2'de yeni token'lara bağlanır; o zamana kadar geçici olarak boş bir çift listesi kullan.
  - `App.tsx` ve `App.web.tsx` içinde geçici olarak tek satırlık bir yer tutucu ekran göster.
  - UI'a bağlı eski bileşen testlerini sil. Şu üç dosya kalır: `tests/components/diagnostics.test.tsx` (UI'a bağlı değil), `tests/components/setup.ts`, ve `CrashBoundary` testi (shell.test.tsx'ten `crash-boundary.test.tsx` dosyasına taşınır). Çekirdek testleri de kalır.
  - Bilinçli olarak taşınmayan tek eski test `match note editor exposes its limit and requires the Save action`. Maç notu arayüzü spec §15 gereği kaldırıldı.
- [ ] **7. adım: Doğrulama komutu.** `npm --prefix apps/mobile run type-check && npm --prefix apps/mobile test && npm --prefix apps/mobile run test:components -- --passWithNoTests && npm --prefix apps/mobile run check:a11y`. Beklenen sonuç: hepsi geçer. Çekirdek testlerin sayısı değişmez.
- [ ] **8. adım: Commit.** Mesaj: `chore(mobile): start UI rewrite with motion deps and portrait lock`. Commit'e docs dosyaları da girer.

### Task 2: Token'lar, fontlar ve kontrast kontrolü

**Dosyalar:**
- Oluştur: `ui/theme/tokens.ts`, `ui/theme/fonts.ts`
- Değiştir: `scripts/lib/contrast.ts`
- Test: `npm run check:a11y`

**Arayüzler:**
- Üretir:
  - `color` nesnesi; anahtarlar spec §7.1 token adlarıdır. Çift değer verilen token'lar ikiye ayrılır: `faint` ve `faintSoft`, `forestDeep` ve `forestDeeper`, `mintEdge` ve `mintEdgeSoft`.
  - `gradient.board = ['#1C543D', '#123A2A']`, `gradient.continue = ['#4C9867', '#327A4C']`.
  - `font.family(weight: 400 | 500 | 600 | 700 | 800): string`.
  - `type` ölçeği: `title`, `cardTitle`, `body`, `label`, `cell`, `stat`. Değerler spec §7.2'deki tablodan.
  - `radius = { cell: 11, key: 12, tile: 13, card: 18, button: 16, sheet: 22 }`.
  - `space(n) = n * 4`, `edge = 12`.
  - `shadow.card = '0 4px 14px rgba(23,75,54,0.08)'`. `boxShadow` dizesi olarak kullanılır.
  - `motion = { easeOut: [0.23, 1, 0.32, 1], press: 110, digit: 140, sheet: { duration: 300, dampingRatio: 0.8 }, entrance: { item: 220, tableStart: 60, tableStep: 40, fixtureStart: 300, fixtureStep: 50, offset: 8 } }`.
  - `fontMap`: `Figtree`, `FigtreeMedium`, `FigtreeSemiBold`, `FigtreeBold` ve `FigtreeExtraBold` için `require` eşlemesi.

- [ ] **1. adım:** `contrast.ts` dosyasını `ui/theme/tokens.ts` import edecek şekilde yeniden yaz. Çiftler ve en düşük oranlar:

| Çift | En düşük oran |
| --- | --- |
| `ink` / `paper` | 4.5 |
| `muted` / `paper` | 4.5 |
| `ink` / `card` | 4.5 |
| `muted` / `card` | 4.5 |
| `#FFFFFF` / `forest` | 4.5 |
| `lime` / `boardBottom` | 4.5 |
| `boardLabel` / `boardBottom` | 3 |
| `hintInk` / `hint` | 4.5 |
| `danger` / `card` | 4.5 |
| `danger` / `dangerSoft` | 4.5 |
| `field` / `card` (çerçeve) | 3 |
| `forest` / `lime` (Daily Play) | 4.5 |
| `#FFFFFF` / `continueBottom` | 4.5 |
| `ink` / `mint` | 4.5 |

- [ ] **2. adım:** `npm --prefix apps/mobile run check:a11y` çalıştır. Beklenen sonuç: `tokens.ts` henüz olmadığı için FAIL ya da import hatası.
- [ ] **3. adım:** `tokens.ts` ve `fonts.ts` dosyalarını yaz. Bir çift kontrastta kalırsa yalnızca o token'ın tonunu koyulaştır ve değişikliği spec §7.1 tablosuna not et.
- [ ] **4. adım:** Doğrulama komutunu çalıştır. Beklenen sonuç: bütün çiftler PASS.
- [ ] **5. adım: Commit.** Mesaj: `feat(mobile): add redesign tokens and contrast pairs`.

### Task 3: Kit, hareket ve ikon seti

**Dosyalar:**
- Oluştur: `ui/kit/*`, `ui/motion/haptics.ts`, `ui/motion/entrance.ts`
- Test: `tests/components/kit.test.tsx`, `tests/entrance.test.ts`

**Arayüzler:**
- Tüketir: Görev 2'deki token'lar ve `useReducedMotion(): boolean`.
- Üretir:
  - `type IconName`: spec §7.4'teki listenin camelCase hali (`stats`, `account`, `back`, `chevron`, `play`, `resume`, `lock`, `check`, `hint`, `notes`, `erase`, `more`, `analyze`, `reveal`, `restart`, `close`, `offline`, `retry`, `store`, `help`, `privacy`, `support`, `signIn`, `signOut`, `delete`, `timer`, `streak`, `star`).
  - `Icon({ name, size = 20, color })`.
  - `Press3D({ onPress, variant: 'primary' | 'light' | 'mint' | 'dark' | 'lime' | 'danger', selected?, disabled?, accessibilityLabel, accessibilityHint?, testID?, style?, children })`.
    - Basınca `scale 0.97`, 110 ms.
    - Azaltılmış harekette scale olmaz.
    - Alt kenar 3–4 px, `forestDeep` ya da `mintEdge` renginde.
  - `Button({ title, variant, onPress, disabled?, busy?, icon? })`.
  - `IconButton({ icon, label, onPress, disabled? })`.
  - `Card({ children, style? })`.
  - `ScoreboardStrip({ items: { label: string; value: string }[], tone: 'board' | 'continue' })`.
  - `ProgressBar({ value: number /* 0..1 */ })`.
  - `Ring({ value: number, label: string })`.
  - `Sheet({ visible, title, onClose, children, testID? })`.
    - Açılınca odak başlığa gider, kapanınca `returnFocus` ref'ine döner.
    - Android geri tuşu ve `accessibilityEscape` sheet'i kapatır.
    - Arka plan dokunuşu kapatır. Sürükleyerek kapatma: hız 800'ün üstünde ya da mesafe yüksekliğin %30'undan fazlaysa.
    - Arkadaki içerik `importantForAccessibility="no-hide-descendants"` ile gizlenir.
  - `ToastProvider` ve `useToast(): { show(message: string, tone?: 'neutral' | 'danger'): void }`.
    - Toast 2,5 sn görünür ve `accessibilityLiveRegion="polite"` kullanır.
  - `Skeleton({ width, height, radius })`.
  - `haptic(kind: 'select' | 'light' | 'medium' | 'error' | 'success'): void`. `expo-haptics` eşlemesi spec §9'daki tablodan; web'de işlem yapmaz.
  - `entranceDelay(group: 'block' | 'table' | 'fixture', index: number): number`.
  - `useEntrance(group, index, enabled: boolean)`: Reanimated stili döndürür.

- [ ] **1. adım:** Testleri yaz.
  - `tests/entrance.test.ts`:
    - `entranceDelay('block', 0) === 0`
    - `entranceDelay('table', 3) === 60 + 3 * 40`
    - `entranceDelay('fixture', 5) === 300 + 5 * 50`
    - 4 tablo satırı ve 6 fikstür için en son öğenin gecikmesi + 220 ms ≤ 1000.
  - `kit.test.tsx`:
    - `Press3D disabled ignores presses and exposes disabled state`
    - `Button meets the 48 unit target`
    - `Sheet focuses its heading, escape closes it and focus returns to the opener` (eski "sheet focuses its heading" testinin davranışı)
    - `Sheet hides the content behind it from accessibility`
    - `Toast announces politely and disappears after 2.5 s` (fake timers)
- [ ] **2. adım:** `npm --prefix apps/mobile test` ve `npm --prefix apps/mobile run test:components -- kit` çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kit ve hareket dosyalarını uygula. İkonlar 24×24 viewBox kullanır: çizgi kalınlığı 2, `strokeLinecap="round"`, dolgu yok.
- [ ] **4. adım:** Testleri yeniden çalıştır. Beklenen sonuç: PASS.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add UI kit, icons and motion helpers`.

### Task 4: Kabuk, navigasyon ve studio iskeleti

**Dosyalar:**
- Oluştur: `ui/navigation/RootStack.tsx`, `ui/navigation/intent.ts`, `ui/screens/states/FullScreenState.tsx`, `ui/screens/states/OfflineStrip.tsx`
- Değiştir: `App.tsx`, `App.web.tsx`, `src/design/fixtures.ts`
- Test: `tests/components/shell.test.tsx`, `tests/intent.test.ts`

**Arayüzler:**
- Tüketir: `Services`, `MobileRuntime`, `IncomingLinks`, `LifecycleCoordinator`, `NavigationIntent`.
- Üretir:
  - `type RootParams = { Home: undefined; Pack: { pack: CampaignPack }; Game: { target: string }; Solved: { puzzleId: string }; Stats: undefined; Account: undefined; Login: undefined; Register: undefined; Delete: undefined; Help: undefined; Privacy: undefined; Support: undefined }`
  - `routeForIntent(intent: NavigationIntent): { name: 'Home' } | { name: 'Stats' } | { name: 'Game'; params: { target: string } }`
    - `Home`, `Daily` ve `Campaign` → `Home`.
    - `Stats` → `Stats`.
    - `{ target }` → `Game`.
  - `AppRoot({ services })`: eski `AppShell` sorumluluklarını aynen taşır.
    - Bağlantı durumu, AppState, bellek uyarısı ve 60 sn yenileme.
    - Derin bağlantı kuyruğu ve `resumeIntent`, `continueGuest`.
    - `transition` sırasında `pointerEvents="none"`.
    - `rememberIntent`: `Home` ya da `Stats` için `{ tab }`, `Game` için `{ target }`.
  - `FullScreenState({ icon, title, body, actions: { title, onPress, variant }[] })`.
    - `hydrating`, `blocked`, `deleted`, `SessionGate` ve güncelleme ekranı bunu kullanır.
  - `OfflineStrip({ kind: 'offline' | 'maintenance' })`. Metin spec §8.9'dan.
  - Studio:
    - `StudioScreen` birleşimi spec §12'deki ekran ve durum listesidir.
    - `createStudioServices(state, screen)` mevcut imzasını korur.
    - `App.web.tsx`'teki "ledger/current" karşılaştırması ve `compare` kaldırılır.
    - Kenar çubuğunda ekran, durum, cihaz (360, 390, 430, 768) ve "Reduce motion" anahtarı bulunur.

- [ ] **1. adım:** Testleri yaz.
  - `intent.test.ts`: dört `tab` değeri ve bir `target` için `routeForIntent` beklenen rotayı döndürür.
  - `shell.test.tsx`: eski testlerin davranışını yeni kabukta korur:
    - `hydration gate hides navigation until identity and owner storage are ready`
    - `offline, maintenance and storage failures show a visible recovery action`
    - `session recovery hides all prior-owner gameplay and exposes explicit recovery choices`
    - `a warm link supersedes a delayed cold link and opens only after owner hydration`
    - `a warm link arriving during sign-in waits for the account token before opening`
    - `render crash shows a recovery surface and retry restores children without clearing saved data`
    - `there is no tab bar; Stats and Account open from Home header buttons`
  - Testler bu aşamada `Home` için yer tutucu ekranı kullanır.
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
  - Köke `GestureHandlerRootView`, `SafeAreaProvider` ve `ToastProvider` eklenir.
  - Stack ayarları: `headerShown: false` (başlıklar ekranların kendi üst satırında). Azaltılmış harekette `animation: 'fade'`, değilse `'default'`.
  - Henüz yapılmamış ekranlar başlığı yazan bir `Placeholder` gösterir. Geçici Home, `Game daily` ve `Game` hedeflerine giden düz bir listedir (spec §14).
  - Fontlar `useFonts(fontMap)` ile yüklenir. Yükleme sürerken `FullScreenState` görünür.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS.
- [ ] **5. adım:** `cd apps/mobile && npm run design:studio` komutunu arka planda başlat. 8082 doluysa açık olan studio'ya bağlan. Studio'nun açıldığını ve iskelet sayfasını gösterdiğini ekran görüntüsüyle doğrula.
- [ ] **6. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add stack shell without tabs and new studio frame`.

### Task 5: Oyun ekranı çekirdeği (T3 bloğu, fikstür, hücre, tuş paneli)

**Dosyalar:**
- Oluştur: `ui/screens/game/GameScreen.tsx`, `ScoreboardBlock.tsx`, `FinalTable.tsx`, `FixtureRow.tsx`, `ScoreCell.tsx`, `Dock.tsx`, `Keypad.tsx`, `TenPlusPicker.tsx`
- Değiştir: `core/game-view.ts`
- Test: `tests/game-view.test.ts`, `tests/components/game-board.test.tsx`

**Arayüzler:**
- Tüketir: `controller.setScore(matchId, side, value: string): boolean`, `source()`, `feedbackMarks()`, `checkedFeedback()`, `twoPanelLayout()`, `ElapsedClock`. Saat mantığı eski dosyadan taşınır ve yalnızca saat hücresi yeniden çizilir.
- Üretir:
  - `type CellRef = { matchId: string; side: Side }`.
  - `nextEditableCell(puzzle: Puzzle, snapshot: Snapshot, from: CellRef | null): CellRef | null`.
    - Sıra: fikstür sırası, önce `home` sonra `away`.
    - Atlar: `source() !== 'entry'` olan hücreleri ve dolu hücreleri.
    - Sona gelince başa sarar. Boş giriş hücresi yoksa `null` döner.
  - `ScoreCell({ value, state: 'given' | 'entry' | 'active' | 'hint' | 'answer' | 'wrong', candidates: number[] | null, legacyNote: boolean, label: string, onPress })`. Boyut 40×46, radius 11.
  - `GameScreen({ services, target, onSolved(puzzleId), onBack, onOpenPack? })`.
    - `GameScreen`, `Board` sarmalayıcısıyla `RootStack`'e bağlanır. Sarmalayıcı eski `Board` mantığını taşır: `focus` ve aynı puzzle kontrolü.

- [ ] **1. adım:** Testleri yaz.
  - `game-view.test.ts`:
    - Verilen hücreleri atlar.
    - `m0.home` doluyken `from = m0.home` için `m0.away` döner.
    - Son hücreden başa sarar.
    - Hepsi dolu ise `null` döner.
    - Hint ve answer hücrelerini atlar.
  - `game-board.test.tsx`:
    - `Final Table rows speak position and every metric without relying on column abbreviations`. Sütunlar P, W, D, L, GF, GA, PTS; GD yok.
    - `tapping a cell and pressing keypad 2 writes the score and moves focus to the next empty entry cell`
    - `backspace clears the active cell; given cells cannot be activated`
    - `10+ opens a picker for 10–19 and rejects 20`
    - `score cells distinguish empty and zero in their accessibility label`. Örnek: "Northbank home score, empty, entered" ve "…, 0, entered".
    - `at fontScale 2 the scoreboard block is not sticky and digits cap their multiplier at 1.3`
    - `timer ticks update only the clock leaf and do not redraw the board`
    - `tablet resize and fold-sized reflow preserve the current draft and attempt without another command`
    - `first open plays the entrance once; reopening the same puzzle does not`. `useEntrance` enabled bayrağı puzzle id'ye göre ayarlanır.
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
  - Yerleşim spec §8.4'teki gibi. Blok `ScrollView`'un `stickyHeaderIndices` özelliğiyle yapışır; `fontScale > 1.3` ise yapışmaz.
  - Tuş paneli 0–9, `10+` ve ⌫. Aktif hücre yokken tuşlar devre dışıdır.
  - Giriş başına `haptic('select')`.
  - Rakamın yerleşmesi: 140 ms, 0.9'dan 1'e scale ve opaklık.
  - Açılış animasyonu `useEntrance` ile yapılır. Herhangi bir dokunuş, kalan gecikmeleri sıfırlayıp açılışı hemen tamamlar.
  - Check, Hint, Notes ve Erase araçları bu görevde görünür, ama Notes ve Hint davranışları sonraki görevlerde gelir; o zamana kadar devre dışıdırlar. Erase aktif hücrenin değerini siler.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS.
- [ ] **5. adım:** Studio'da `Game` ekranının 375 ve 768 genişlikte ekran görüntüsünü al ve `01-final-table-v3.html` T3 ile karşılaştır. Kullanıcıya göster.
- [ ] **6. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): build game board with keypad and entrance motion`.

### Task 6: Oyun akışları (Hint, Check, More, Reveal, yeni deneme, çakışma)

**Dosyalar:**
- Oluştur: `ui/screens/game/sheets/HintSheet.tsx`, `MoreSheet.tsx`, `RevealConfirm.tsx`, `ui/screens/states/ConflictSheet.tsx`, `ui/screens/game/checkCopy.ts`
- Test: `tests/components/game-flow.test.tsx`

**Arayüzler:**
- Tüketir: `controller.hint()`, `submit()`, `reveal()`, `replay()`, `retryPending()`, `resolveConflict('server' | 'local')`, `GameState.pending`/`pendingType`/`conflict`/`checked`, `feedbackMarks()`, `Sheet`, `useToast`.
- Üretir:
  - `checkToast(feedback: Feedback): string`. Sunucunun `message` alanı varsa onu döndürür. Yoksa moda göre şu metinleri kullanır:

| Mod | Metin |
| --- | --- |
| `EXACT_WRONG_CELLS` | `"{n} scores need another look"` |
| `WRONG_MATCH` / `EXACT_WRONG_OUTCOMES` | `"{n} matches need another look"` |
| `ERROR_COUNT` | `"{n} scores are off"` |
| `CORRECTNESS_ONLY` | `"Not quite yet"` |
| `CONSTRAINT_VIOLATIONS` | `"Some teams don't add up yet"` |

  - `matchMarked(feedback, matchId): boolean` ve `teamMarked(feedback, teamId): boolean`. Bu ikisi `game-view.ts`'e eklenir. `teamMarked` yalnızca `CONSTRAINT_VIOLATIONS` modunda çalışır.

- [ ] **1. adım:** Testleri yaz. Eski davranışlar korunur:
  - `hint sheet has an explicit action and a lost reply retries one receipt then closes`
  - `an open hint hides the board from accessibility and escape closes it without requesting a hint`
  - `foreground reconciliation closes the pending hint sheet without an extra tap`
  - `Check marks the server-selected cell, editing clears feedback`
  - `lost Reveal reply stays understandable inside the sheet and one retry confirms the same command`

  Yeni davranışlar:
  - `hint sheet says "Opens or fixes one score box." and shows no remaining count`
  - `WRONG_MATCH marks the whole fixture row; CONSTRAINT_VIOLATIONS marks Final Table team rows; CORRECTNESS_ONLY marks nothing and shows a toast`
  - `More shows Analyze only when analyzeModeFor returns a mode`
  - `Reveal needs a second confirmation that says it is not counted as solved`
  - `official actions are disabled offline, during conflict and while pending, with the reason under each row`
  - `conflict sheet offers "Keep this device's board" and "Use the saved board" and editing stays locked until one is chosen`
  - `a hinted cell gets the hint style and the label "hint"`
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
  - Haptikler: Hint `light`, Check yanlış `error`, Reveal `medium`.
  - Doğru Check'ten sonra `onSolved(puzzleId)` çağrılır.
  - Sheet ile buton arasındaki bekleme ve kapanma kuralları eski `GameScreen`'deki `waitingSheet`/`ticket` mantığıyla aynıdır. Bu mantık bir hook'a çıkarılabilir: `usePendingSheet`.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS.
- [ ] **5. adım:** Studio'da Hint, Check wrong, More, Reveal confirm ve Conflict ekranlarının ekran görüntüsünü al ve `04-game-flow-v1.html` ile karşılaştır.
- [ ] **6. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add hint, check, more, reveal and conflict flows`.

### Task 7: Solved ekranı ve Reveal sonrası görünüm

**Dosyalar:**
- Oluştur: `ui/screens/solved/SolvedScreen.tsx`, `ui/screens/solved/Confetti.tsx`, `ui/screens/solved/TickRing.tsx`, `ui/screens/game/RevealedPanel.tsx`, `ui/screens/solved/AttemptSummary.tsx`
- Test: `tests/components/solved.test.tsx`

**Arayüzler:**
- Tüketir: `GameState.data` (progress ve puzzle), `campaignNeighbors()`, `shareInvitation()`, `formatDuration()`, `expo-clipboard`, `Share`.
- Üretir: `SolvedScreen({ services, puzzleId, onNext(target: string), onHome() })`, `RevealedPanel({ onNext?, onHome })`.

- [ ] **1. adım:** Testleri yaz.
  - Eski davranışlar:
    - `replay distinguishes current, official, first and best results without replacing them`. `AttemptSummary` Solved ekranında yer alır.
    - `share failure keeps a selectable invitation with official attempt values and no notes`
    - `copy invitation uses an explicit clipboard write`
    - `campaign next and previous cross pack boundaries but cannot bypass locked neighbors`
  - Yeni davranışlar:
    - `campaign shows "Next level"; daily shows "Back home"`
    - `PERFECT badge appears only with zero hints and no reveal`
    - `reduced motion shows the tick without confetti`
    - `after Reveal the board stays read-only with answer cells labelled "answer" and the panel says "Answer revealed · not counted as solved"`. Bu durumda Solved rotasına gidilmez.
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
  - Onay halkası `withSpring`'in varsayılan ayarıyla çizilir.
  - Konfeti 24 parçadır, renkleri `lime`, `field`, beyaz ve `#CFE6C4`. Toplam süre ≤ 1200 ms. Parçalar `translateY`, `rotate` ve `opacity` ile hareket eder.
  - Ekran açıldığında bir kez `haptic('success')`.
  - NEW BEST rozeti, `AttemptSummary`'deki en iyi değerin şu anki deneme olduğu durumda gösterilir.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS. Ardından studio ekran görüntüsünü `04-game-flow-v1.html`'deki son telefonla karşılaştır.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add solved screen with tick, confetti and revealed panel`.

### Task 8: Kalem notları

**Dosyalar:**
- Oluştur: `core/notes.ts`
- Değiştir: `core/controller.ts`, `ui/screens/game/Dock.tsx`, `ui/screens/game/ScoreCell.tsx`
- Test: `tests/notes.test.ts`, `tests/gameplay.test.ts` (ekleme), `tests/components/notes.test.tsx`

**Arayüzler:**
- Üretir:
  - `parseCandidates(value: string): number[] | null`.
    - `''` → `[]`.
    - `/^\d{1,2}(,\d{1,2})*$/` kalıbına uyan ve değerleri 0–19 aralığında olan dizeler → sıralı, tekrarsız dizi.
    - Diğer her şey → `null` (eski serbest not).
  - `formatCandidates(values: number[]): string`. Sıralar, tekrarları atar ve virgülle birleştirir. Sonuç 120 karakteri aşamaz; 0–19 değerleriyle bu zaten mümkün değildir.
  - `controller.setCandidates(matchId: string, side: Side, values: number[]): boolean`.
    - `setScore` ile aynı kilit kurallarını uygular ve yalnızca `source() === 'entry'` hücrelerde çalışır.
    - `notes[matchId].match` ve karşı taraftaki not korunur.
  - `controller.clearSideNote(matchId: string, side: Side): boolean`.

- [ ] **1. adım:** Testleri yaz.
  - `notes.test.ts`:
    - `parseCandidates('2,3')` → `[2, 3]`
    - `parseCandidates('3,2,2')` → `[2, 3]`
    - `parseCandidates('maybe 2')` → `null`
    - `parseCandidates('20')` → `null`
    - `formatCandidates([3, 1, 3])` → `'1,3'`
  - `gameplay.test.ts`: `setCandidates keeps match note and the other side`, `setCandidates refuses given and hint cells`.
  - `notes.test.tsx`:
    - `with Notes on, keypad toggles candidates and does not write a score`
    - `an entered value hides candidates; clearing the value shows them again`
    - `a legacy free-text side note shows a note mark and only "Clear note" removes it`
    - `cell label ends with "notes 2, 3"`
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz. Notes aracı `selected` durumuna geçer. Adaylar 3×3 ızgarada, 9,5 punto ve `field` renginde gösterilir. 10 ve üstü adaylar "10+" olarak tek bir hücrede toplanır.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS. Ardından studio'da `Game+Notes` ekranının ekran görüntüsünü al ve `05-game-notes-v1.html` ile karşılaştır.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add pencil candidates to score cells`.

### Task 9: Analyze Board modu

**Dosyalar:**
- Değiştir: `core/controller.ts`, `core/game-view.ts`
- Oluştur: `ui/screens/game/AnalysisTable.tsx`, `ui/screens/game/AnalysisStatus.tsx`
- Test: `tests/analysis.test.ts`, `tests/components/analysis.test.tsx`

**Arayüzler:**
- Tüketir: mevcut `controller.analyze()`, `GameState.analysis`/`analyzing`/`analysisError`, `analyzeModeFor()`, `boardKey()`.
- Üretir:
  - `GameState` alanlarına iki ekleme: `autoAnalysis: boolean` ve `analysisPaused: 'rate' | 'offline' | null`.
  - `controller.setAutoAnalysis(on: boolean): void`. Açılınca hemen bir `requestAnalysis()` çağrılır.
  - `controller.requestAnalysis(): void`.
    - Gecikme 600 ms; her yeni çağrı süreyi baştan başlatır.
    - İki istek arasında en az 3000 ms olur. Erken gelen istek kalan süreye ertelenir.
    - En son tahta kazanır: `analysisTicket` kullanılır.
    - `BOARD_BUSY` ve çevrimdışı durumda sessizce atlanır; `setOnline(true)` gelince ya da işlem bitince yeniden denenir.
    - 429 alınırsa `analysisPaused: 'rate'` olur ve 60 sn sonra yeniden denenir.
    - Hiçbiri `failure` alanını doldurmaz ve hata ekranı açmaz.
  - `setScore` ve `setCandidates`, `autoAnalysis` açıkken `requestAnalysis()` çağırır.
  - `analysisCell(team: AnalysisTeam, metric: 'played' | 'won' | 'drawn' | 'lost' | 'goalsFor' | 'goalsAgainst' | 'points'): { target: number; remaining: number; struck: boolean; tone: 'none' | 'done' | 'over' }`.
    - `struck = entered[metric] !== 0`.
    - `tone`: struck değilse `'none'`, `remaining === 0` ise `'done'`, `remaining < 0` ise `'over'`, diğer durumlarda `'none'`.
  - `boardVerdict(analysis, currentKey): { status: 'SAT' | 'UNSAT' | 'UNKNOWN'; issues: string[] } | null`. Yalnızca `analysis.key === currentKey` ise değer döner.

- [ ] **1. adım:** Testleri yaz.
  - `analysis.test.ts` (sahte zamanlayıcı, `node:test` mock timers):
    - `three score changes within 600 ms send one analyze request with the last board`
    - `requests are at least 3 s apart`
    - `a stale response is ignored when a newer board was requested`
    - `offline skips silently and resumes after setOnline(true)`
    - `429 sets analysisPaused 'rate' without failure and retries after 60 s`
    - `analysisCell marks struck, done and over`
  - `analysis.test.tsx`:
    - `More → Analyze turns the Final Table into the analysis table in place`
    - `each metric shows the target large and remaining top-right; struck values have a red diagonal`
    - `there is no "Board changed" text and no blur while refreshing; the status line shows a spinner`
    - `SAT/UNSAT and issues are hidden until "Check board"; editing a score hides the verdict again`
    - `Analyze presents UNKNOWN honestly` (eski test)
    - `offline status reads "Offline · analysis paused"; rate pause reads "Analysis paused for a moment"`
    - `"Done" closes analysis mode and the normal Final Table returns unchanged`
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz. Analiz tablosu `FinalTable` ile aynı sütun ve satır ölçülerini kullanır, böylece geçişte yerleşim kaymaz. Çapraz çizgi `danger` renginde, hücrenin üstüne `absolute` yerleştirilmiş, 1,5 px kalınlığında ve döndürülmüş bir `View`'dur. "Check board" yeni sonuç yoksa `requestAnalysis()` çağırır ve sonucu bekler.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS. Ardından studio'da `Game+Analyze` ekranının ekran görüntüsünü al ve `06-analyze-v2.html` ile karşılaştır.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): turn final table into live analysis board`.

### Task 10: Backend: Analyze ürün kuralı ve rate limit (ayrı dal, ayrı PR)

**Dosyalar:**
- Değiştir: `docs/product-rules.md` ("Final Table ve Analyze Board" bölümü), `lib/security/rate-limit.ts:34`
- Test: rate limit tanımını okuyan mevcut unit test. Yoksa `tests/unit` altına yeni bir test eklenir: `analyze limit is 600 per hour`.

Bu görev `main`'den açılan ayrı bir `feat/analyze-live-refresh` worktree'sinde yapılır. Görev 9'dan bağımsızdır; paralel yürüyebilir.

- [ ] **1. adım:** Testi yaz: `rateLimits.analyze.limit === 600` ve `windowMs === 3_600_000`. Çalıştır. Beklenen sonuç: FAIL.
- [ ] **2. adım:** Limiti 600 yap. `docs/product-rules.md` dosyasında spec §11'deki dört maddeyi Türkçe olarak işle ve şu satırları değiştir:
  - "ayrı bir snapshot paneli açar"
  - "Yeni bir skor girişi mevcut snapshot'ı geçersiz kılar"
  - "Analiz yalnız açık kullanıcı eylemiyle"
- [ ] **3. adım:** `npm run type-check && npm run lint && npm run test:unit` çalıştır. Beklenen sonuç: PASS. Ardından `security-reviewer` ajanıyla gözden geçir.
- [ ] **4. adım:** Commit at. Mesaj: `feat(analyze): allow live board refresh and raise analyze limit to 600/h`. **Push ve PR açmadan önce kullanıcıya sor.** Bu dal, mobil sürüm yayına çıkmadan önce birleşmiş olmalı.

### Task 11: Home ve Pack

**Dosyalar:**
- Oluştur: `ui/screens/home/HomeScreen.tsx`, `ContinueCard.tsx`, `DailyCard.tsx`, `PackRow.tsx`, `ui/screens/pack/PackScreen.tsx`, `LevelGrid.tsx`
- Değiştir: `core/game-view.ts`
- Test: `tests/game-view.test.ts` (ekleme), `tests/components/home.test.tsx`

**Arayüzler:**
- Tüketir: `usePlayerResource` (`/puzzles/daily`, `/puzzles/campaign`, `/user/progress?limit=6`), `runtime.store.drafts(owner)`, `packOrder`, `duration()`.
- Üretir:
  - `continueTarget(drafts: Draft[], catalog: CampaignCatalogItem[], daily: PuzzleData | null): { target: string; title: string; elapsedSec: number; filled: number; total: number } | null`.
    - En son güncellenen, bitmemiş (`terminal` değil) ve en az bir girişi olan taslağı seçer.
    - Bugünün Daily'si de olabilir.
  - `packSummary(pack: CampaignPack, catalog, progress): { solved: number; total: 30; best: number | null; left: number; next: CampaignCatalogItem | null }`.
    - `best`: o paketteki `COMPLETED` ve `answerRevealed === false` kayıtların en küçük `timeTakenSec` değeri.
    - `next`: kilidi açık ve çözülmemiş ilk seviye.
  - `levelState(item, progress): 'solved' | 'next' | 'open' | 'locked'`.

- [ ] **1. adım:** Testleri yaz.
  - `game-view.test.ts`:
    - `continueTarget` boş, bitmiş ya da girişsiz taslakları seçmez.
    - `packSummary` reveal ile biten kayıtları BEST hesabına katmaz.
    - `next` kilitli seviyeyi atlar.
  - `home.test.tsx`:
    - `Home previews the public daily without starting an attempt` (eski)
    - `with a draft, Continue and Daily sit side by side; without one, Daily is a wide strip`
    - `solved daily shows its time and a tick instead of Play`
    - `five packs show progress and open the Pack screen`
    - `five packs show thirty levels; locked levels explain access without opening a puzzle` (eski; artık Pack ekranında ve toast ile)
    - `Play level N opens the next level`
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
  - Geçici Home'u kaldır.
  - Pack şeridi `SOLVED n/30`, `BEST mm:ss` ve `LEFT` değerlerini gösterir.
  - Gradyanlar `backgroundImage` ile verilir. Web'de görünmezse `gradient[1]` düz renk olarak kullanılır.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS. Ardından studio'da `Home` (Continue ile ve Continue olmadan) ve `Pack` ekranlarının ekran görüntüsünü al ve `02-home-hub-v4.html` ile `03-home-hub-v2.html`'deki sağ telefonla karşılaştır.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add home hub and pack level grid`.

### Task 12: Stats, Account, Login/Register, Delete ve bilgi sayfaları

**Dosyalar:**
- Oluştur: `ui/screens/stats/StatsScreen.tsx`, `ui/screens/account/AccountScreen.tsx`, `AuthScreen.tsx`, `DeleteScreen.tsx`, `InfoScreen.tsx`
- Test: `tests/components/player.test.tsx`, `tests/components/account.test.tsx`

**Arayüzler:**
- Tüketir: `/user/stats` ve `/user/progress?limit=6` kaynakları; `runtime.authenticate()`, `logout()`, `deleteAccount()`, `startNewGuest()`; eski `AccountScreens.tsx` içindeki metinler. Eski metinler git geçmişinden okunur (`git show main:apps/mobile/src/ui/player/AccountScreens.tsx`) ve aynen korunur.
- Üretir: rotalara bağlanmış ekranlar.

- [ ] **1. adım:** Testleri yaz. Eski davranışlar:
  - `Stats displays every metric and the latest six records with canonical times`. Spec §8.7'deki üç grubun altına "RECENT" listesi eklenir.
  - `successful registration returns to the original campaign tab`. Artık asıl niyete dönülür: Pack ya da Game.
  - `a rejected sign-in remains editable and a successful retry returns to the original daily`
  - `registration checks confirmation; guest continuation returns without an auth request`
  - `guest deletion needs explicit confirmation and shows verified completion without another guest bootstrap`
  - `account fields have visible labels and hardware submit uses the same validated register action`
  - `buttons expose hardware focus, a visible focus ring and 48-unit targets; disabled actions cannot activate`

  Yeni davranışlar:
  - `Stats with no plays shows one sentence and "Play today's puzzle"`
  - `guest account shows "Playing as guest", Create account first and Sign in second`
  - `signed-in account shows the email, Sign out and a separate danger Delete account`
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
  - Başarı halkası: `successfulAttempts / totalAttempts` (0 ise halka boş kalır, "—" gösterilir).
  - Zorluk çubuğu: `solvedEasy`, `solvedMedium`, `solvedHard`.
  - Form dili spec §8.8'deki gibi.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS. Ardından studio'daki ilgili ekranların ekran görüntüsünü `07-screens-rest-v1.html`'deki 1. ve 2. telefonla karşılaştır.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add stats, account, auth, delete and info screens`.

### Task 13: Durum ekranları ve erişilebilirlik turu

**Dosyalar:**
- Oluştur: `ui/screens/states/LoadingSkeletons.tsx` (`GameSkeleton`, `HomeSkeleton`, `StatsSkeleton`), `SectionError.tsx`, `UpdateRequired.tsx`
- Test: `tests/components/states.test.tsx`, `tests/components/accessibility.test.tsx`

**Arayüzler:**
- Tüketir: `FullScreenState`, `OfflineStrip`, `Skeleton`, `usePlayerResource().error/refresh`.
- Üretir:
  - `SectionError({ message, onRetry })`.
  - `UpdateRequired({ storeUrl })`. Henüz bir duruma bağlanmaz; yalnızca studio'da gösterilir. K1 geldiğinde bağlanacağına dair bir TODO yorumu bırakılmaz; bu bilgi spec §8.9'da yazılı.

- [ ] **1. adım:** Testleri yaz.
  - `loading game shows the board skeleton, not a spinner`
  - `reduced motion disables the shimmer`
  - `a failed stats section shows Retry and the rest of the screen stays usable`
  - `offline strip text matches spec §8.9 and official actions are disabled while the board stays editable`
  - `Reduce Motion starts conservatively and a late query cannot undo a newer preference event` (eski)
  - `every pressable in Home, Pack, Game and Account has an accessibility label and role`. Bu, ekranları render edip `getAllByRole('button')` ile tarayan bir testtir.
- [ ] **2. adım:** Testleri çalıştır. Beklenen sonuç: FAIL.
- [ ] **3. adım:** Kodu yaz.
- [ ] **4. adım:** Testleri çalıştır. Beklenen sonuç: PASS. Ardından studio'daki durum listesinin tamamının ekran görüntüsünü `07-screens-rest-v1.html`'deki 3., 4. ve 5. telefonla karşılaştır.
- [ ] **5. adım:** Doğrulama komutunu çalıştır, ardından commit at. Mesaj: `feat(mobile): add skeletons, section errors and update screen`.

### Task 14: Temizlik, Maestro, export ve cihaz turu

**Dosyalar:**
- Değiştir: `apps/mobile/.maestro/*.yaml`, `docs/mobile/ui-ux-tasarim-sistemi-2026-11-20.md` (başa "yerini aldı" notu), `apps/mobile/README.md` (studio bölümü)
- Doğrula: `check:export`

- [ ] **1. adım:** Maestro akışlarındaki metin ve testID seçicilerini yeni etiketlere güncelle. Sekme seçicileri yerine Home'daki kart ve ikonlar kullanılır.
- [ ] **2. adım:** `npm --prefix apps/mobile run export:native && npm --prefix apps/mobile run check:export` çalıştır. Beklenen sonuç: PASS; bundle'da sunucu kodu yok.
- [ ] **3. adım:** `rg -n "design-tokens|primitives|LedgerStudy|ledger/theme" apps/mobile/src apps/mobile/scripts` çalıştır. Beklenen sonuç: çıktı boş.
- [ ] **4. adım:** `/verify` skill'ini çalıştır. Değişen dosyalar için doğru kontrollerin hepsi geçmeli.
- [ ] **5. adım:** Kullanıcıyla cihaz turu yap. Yeni dev build gerekir: `cd apps/mobile && npm run android -- --device`, arka planda. Metro, `EXPO_PUBLIC_API_URL=https://score-logic-app-test.up.railway.app` ile başlatılır; `.env.local` değiştirilmez. Kullanıcıdan şu turu denemesini iste: Home → Pack → seviye → çözüm → Next level, Daily, Analyze (Beginner 1–15), notlar, çevrimdışı.
- [ ] **6. adım:** Commit at. Mesaj: `chore(mobile): update maestro flows and retire old design doc`. Ardından `superpowers:finishing-a-development-branch` ile birleştirme seçeneklerini kullanıcıya sun. Push öncesi sor.
