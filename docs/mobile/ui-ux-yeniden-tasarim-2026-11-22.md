# ScoreLogic mobil arayüz yeniden tasarımı

Tarih: 2026-11-22 · Durum: **taslak, onay bekliyor** · Kapsam: `apps/mobile/src/ui/**`, design studio, mobil bileşen testleri.

Bu doküman, `ui-ux-tasarim-sistemi-2026-11-20.md` dokümanının yerini alır. O dokümandaki "Yeşil skor defteri" yönü korunuyor. Görsel dil, ekranlar ve hareket kuralları burada baştan tanımlanıyor.

Onaylanan mockup'lar `docs/mobile/ui-yeniden-tasarim-mockups/` klasöründe. Hepsi tarayıcıda açılan HTML dosyaları:

| Dosya | Ne gösteriyor |
| --- | --- |
| `01-final-table-v3.html` | Oyun ekranı. Seçilen varyant **T3**: skorbord şeridi ile Final Table aynı koyu blokta. |
| `02-home-hub-v4.html` | Home. Continue ve Daily yan yana; altında paketler. |
| `03-home-hub-v2.html` | Yalnızca **paket ekranı** (sağdaki telefon). Soldaki Home hali artık geçersiz. |
| `04-game-flow-v1.html` | Hint sheet, Check yanlış, More/Reveal, Çözüldü ekranı. |
| `05-game-notes-v1.html` | Uygulama içi tuş paneli, araçlar ve kalem notları. |
| `06-analyze-v2.html` | Analyze Board modu. Çizili hedef ve sağ üstte yeni değer (2026-11-29'da girilen / hedef gösterimiyle değiştirildi, bkz. §8.6). |
| `07-screens-rest-v1.html` | Stats, Account, yükleniyor, çevrimdışı/hata, güncelleme gerekli. |

Mockup'lar görünüm ve yerleşim için bağlayıcı. Piksel değerleri yön gösterir; kesin değerler aşağıdaki token tablosundan gelir.

---

## 1. Amaç ve neden

Uygulama bugün çalışıyor, ama oyun gibi hissettirmiyor. Kullanıcının tespiti:

- Bütün bilgiler yan yana ya da üst üste dizilmiş kutular gibi duruyor. Görünüm düz ve stilsiz.
- Ekran "çalışıyor mu diye bakmak için yapılmış test arayüzü" izlenimi veriyor. Mobil oyun heyecanı ve cazibesi yok.
- Asıl sorunlar **görünüm** ve **akıcılık**.
- Rengarenk ya da cafcaflı bir şey istenmiyor.

Hedeflenen his: sakin ama dokunsal bir bulmaca oyunu. Oyun akışı Flow Free'ye benzemeli: Home'dan paket, paketten seviye ızgarası, oradan oyun. Çözünce bir sonraki seviyeye tek dokunuşla geçilmeli. Flow Free'nin görünümü kopyalanmayacak.

## 2. Hedefler, hedef dışı, anti-hedefler

**Hedefler**
- Tüm mobil ekranlar yeni görsel dille baştan yazılır. Eski UI kodu ve tasarım kurulumları kaldırılır.
- Oyun ekranı dokunsal olur: tuş gibi duran skor hücreleri, uygulama içi tuş paneli, kısa ve anlamlı animasyonlar, seyrek haptik.
- Akış Home → paket → seviye → oyun → çözüldü → sonraki seviye zinciriyle kurulur.
- Kalem notları (sudoku tarzı aday sayılar) eklenir.
- Analyze Board, Beginner 1–15'te tablonun kendisini canlı analiz tahtasına çevirir.
- Design studio yeni ekranları fixture'larla gösterir ve ana önizleme döngüsü olarak kalır.

**Hedef dışı**
- Sunucu davranışı, API sözleşmesi ve web istemcisi. Analyze için gereken iki küçük backend değişikliği istisna; bkz. §11.
- Çekirdek istemci mantığı: oturum, outbox, SQLite, senkron, çakışma. Yalnızca §5.3'teki küçük eklemeler yapılır.
- Navigasyon kütüphanesi değişimi. React Navigation kalır; Expo Router'a geçilmez.
- Yatay telefon düzeni. Telefon yalnızca dik kullanılır.
- Karanlık mod. `userInterfaceStyle: 'light'` kalır.

**Anti-hedefler.** Teknik olarak çalışsa bile aşağıdakiler başarısızlık sayılır:
- Ekranın rengarenk, parlak ya da gürültülü olması. Lime yalnızca vurgu olarak kullanılır.
- Her yere animasyon serpilmesi, ya da açılışın 1 saniyeden uzun sürmesi.
- Final Table'ın ekranı ezmesi, ya da oyunun "kutu yığını" gibi görünmeye devam etmesi.
- Daily alanının Home'u ezmesi.
- Çözümün, `solution`/`allSolutions` bilgisinin ya da yerel çözücünün istemciye girmesi.
- Yerel saatin resmi süre olarak gösterilmesi.

## 3. Kısıtlar

- `apps/mobile` yalnızca `@scorelogic/contracts` içe aktarır. `lib/engine`, Prisma ve sunucu env'i asla içe aktarılmaz.
- Hint, Check ve Reveal sunucu yetkilidir. İstemci yalnızca sunucunun döndürdüğü geri bildirim modunu yorumlar (`core/game-view.ts`).
- Mutasyonlar idempotenttir: `requestId`, `expectedHintCount` ve `baseRevision` mevcut controller'da korunur. UI bunları değiştirmez.
- Dokunma hedefi en az 44 pt, tercihen 48.
- Azaltılmış hareket ve büyük yazı ölçeği (200%'e kadar) desteklenir.
- Yeni bağımlılıklar yalnızca `npx expo install` ile ve kullanıcı onayıyla eklenir; bkz. §6.
- İş `feat/mobile-ui-redesign` dalında yapılır. **`main`'e commit ya da push yapılmaz**, çünkü main üretime otomatik deploy olur.
- `docs/product-rules.md` ürün davranışının kaynağıdır. Bu tasarım yalnızca "Final Table ve Analyze Board" bölümündeki kuralları değiştirir; tam liste §11'de.

## 4. Yaklaşımlar

| Yaklaşım | Ne | Artısı | Eksisi |
| --- | --- | --- | --- |
| **A. Sıfırdan yeni UI katmanı (seçildi)** | `src/ui/**` silinir. Yeni token, primitif ve ekranlar çekirdeğin üstüne yeniden yazılır. Bileşen testleri yeni UI'a göre baştan yazılır. | Temiz bir yapı kurulur. Eski stiller sızmaz, iki tasarım sistemi bir arada yaşamaz. | Bileşen testleri ve Maestro akışları yeniden yazılır. Dal üzerinde bir süre eksik ekranlar olur. |
| B. Kademeli yeniden boyama | Mevcut ekranlar tek tek yeni stile çekilir. | Uygulama her adımda tam çalışır. | Eski düzen ("kutu yığını") büyük ölçüde kalır. İki stil uzun süre karışık yaşar. |
| C. `LedgerStudy`'yi büyütmek | Studio'daki yön çalışması ürün ekranlarına dönüştürülür. | Hazır bir başlangıç noktası var. | Statik bir çalışma; gerçek akış, durumlar ve erişilebilirlik yok. Sonunda yine A'ya varılır. |

Kullanıcı A'yı seçti: "eski arayüzler ve kurulumlardan kurtulup tamamen baştan yapalım, böylece daha temiz olur."

## 5. Neyi siliyoruz, neyi tutuyoruz

### 5.1 Silinir
- `apps/mobile/src/ui/**` tamamı: `primitives.tsx`, `ledger/*`, `GameScreen.tsx`, `game/*`, `player/*`, `AppShell.tsx`, `StatusView.tsx`. Yerine §5.4'teki yapı gelir.
- `App.web.tsx` içindeki "Yeşil skor defteri / Mevcut uygulama" karşılaştırma modu ve `LedgerStudy`.
- Mobilin `packages/design-tokens` bağımlılığı: `primitives.tsx` ve `scripts/lib/contrast.ts` bu paketi kullanıyordu.
  - Paketin kendisi silinmez, çünkü `prototypes/mobile` ve `scripts/serve-mobile-prototype.mjs` de onu kullanıyor.
  - Eski web prototipinin silinmesi ayrı bir karardır ve bu işin kapsamında değildir. Takip notu olarak bırakılır.
- `docs/mobile/ui-ux-tasarim-sistemi-2026-11-20.md` silinmez. Başına "Bu dokümanın yerini `ui-ux-yeniden-tasarim-2026-11-22.md` aldı" notu eklenir.

### 5.2 Kalır
- `src/core/**`, `storage.ts`, `config.ts`, `diagnostics.ts`, `App.tsx` bootstrap'ı. `App.tsx` yalnızca yeni kabuk ve yeni durum ekranlarını çağıracak şekilde güncellenir.
- Design studio altyapısı: `npm run design:studio`, `src/design/fixtures.ts`, `App.web.tsx` iskeleti. Yeni ekran ve durum listesiyle yeniden kurulur; bkz. §12.
- Çekirdek testleri (`tests/*.test.ts`) aynen kalır ve geçmeye devam etmelidir.
- `scripts/check-accessibility.ts` kalır; renk çiftleri yeni token'lara bağlanır.

### 5.3 Çekirdeğe küçük eklemeler
1. **Kalem notları.** `controller.setCandidates(matchId, side, values: number[])` eklenir.
   - Değerler `notes[matchId].home` ya da `.away` alanına yazılır. Sözleşme değişmez: alanlar zaten serbest metin ve en fazla 120 karakter.
   - Biçim: sıralı, tekrarsız ve virgülle ayrılmış sayılar, ör. `"2,3"`. Değer aralığı 0–19, setScore ile aynı.
   - Ayrıştırıcı `/^\d{1,2}(,\d{1,2})*$/` kalıbına uyanları aday olarak okur.
   - Kalıba uymayan eski bir serbest metin not varsa hücrede küçük bir not işareti gösterilir. Not, Notes modunda "Clear note" ile temizlenebilir; içeriği düzenlenmez.
   - `notes[matchId].match` alanı (maç notu) olduğu gibi korunur. Bu tasarımda maç notu için ayrı bir arayüz yoktur. Var olan maç notları veride kalır, bu tasarımda gösterilmez (builder'a bırakılan nokta §15).
2. **Otomatik analiz.** `controller.requestAnalysis()` eklenir.
   - Skor değiştikten 600 ms sonra analiz ister; her yeni değişiklik bu süreyi baştan başlatır.
   - Yeni bir istek, önceki isteğin sonucunu geçersiz kılar. Mevcut `analysisTicket` mantığı kullanılır.
   - Controller meşgul (`BOARD_BUSY`) ya da çevrimdışıysa istek sessizce atlanır ve koşul düzelince yeniden denenir. Kullanıcıya hata gösterilmez.
   - Yalnızca Analyze modu açıkken çalışır. Mevcut `analyze()` korunur.
3. **Haptik ve hareket tercihi** UI katmanında kalır. Çekirdeğe eklenmez.

### 5.4 Yeni UI yapısı (öneri, builder ayarlayabilir)
```
src/ui/
  theme/        tokens.ts (renk, tip, boşluk, radius, gölge, hareket), fonts.ts
  kit/          Pressable3D, Button, IconButton, Card, ScoreboardStrip, Sheet, Toast, Skeleton, Icon (SVG set), ProgressBar, Ring
  motion/       useEntrance (kademeli açılış), usePress, haptics.ts, reduced-motion
  navigation/   RootStack, linking, intent eşlemesi
  screens/      home/, pack/, game/ (Board, FinalTable, FixtureRow, ScoreCell, Keypad, Tools, sheets/, analyze/), solved/, stats/, account/, auth/, info/, states/
```

## 6. Bağımlılıklar (kurulum öncesi kullanıcı onayı gerekir)

| Paket | Neden | Not |
| --- | --- | --- |
| `react-native-reanimated` + `react-native-worklets` | Animasyonlar UI thread'de çalışsın: açılış, basma, sheet, onay işareti, konfeti. | `npx expo install`. New Architecture gerekir; Expo 58'de zaten açık. |
| `react-native-gesture-handler` | Sheet'i sürükleyerek kapatma. | Köke `GestureHandlerRootView` eklenir. |
| `expo-haptics` | Seyrek haptik geri bildirim. | — |
| Figtree Bold ve ExtraBold font dosyaları | Mockup'larda 700–800 kalınlık kullanılıyor; şu an yalnızca 400–600 var. | Paket değil, OFL lisanslı asset. `assets/fonts`'a eklenir. |

Bilerek **kullanılmayacaklar**:
- **expo-linear-gradient:** RN 0.88'de `backgroundImage` (linear-gradient) ve `boxShadow` stil özellikleri var. Web'de çalışmazsa düz renk kullanılır; studio'da doğrulanır.
- **Lottie ve Skia:** konfeti ve onay işareti Reanimated ile yeterli.
- **Hazır bottom-sheet kütüphanesi:** sheet'ler oyun durumunu paylaşıyor ve studio'da (web) da aynı görünmeli. Kendi `Sheet` bileşenimiz yazılır.
- **expo-router:** navigasyon değişimi kapsam dışı.
- **react-native-keyboard-controller:** oyunda sistem klavyesi kullanılmıyor.

Bu paketler eklenince **yeni bir dev build** gerekir (`npm run android -- --device`). Aynı build'e `app.config.ts`'teki `orientation: 'portrait'` değişikliği de girer.

## 7. Görsel dil

### 7.1 Token'lar
Renkler mockup'lardan çıkarıldı. Adlar önerilir; builder bunları `theme/tokens.ts`'e taşır.

| Token | Değer | Kullanım |
| --- | --- | --- |
| `paper` | `#EEF4EA` | Ekran zemini |
| `card` | `#FFFFFF` | Kartlar, giriş hücreleri |
| `cardLine` | `#EEF3EC` | Kart içi ayırıcı |
| `ink` | `#142E24` | Ana metin |
| `muted` | `#58675D` | İkincil metin |
| `faint` | `#7C8C80` / `#9AB394` | Pasif metin, kilitli öğe |
| `forest` | `#174B36` | Ana buton, verilen hücre, koyu tuş |
| `forestDeep` | `#0B2419` / `#0E2E21` | Tuşların alt kenarı (derinlik) |
| `boardTop` → `boardBottom` | `#1C543D` → `#123A2A` | Koyu skorbord ve Final Table bloğu (gradyan) |
| `boardLabel` | `#8FBF8A` | Koyu blok üstündeki küçük etiket |
| `lime` | `#D1EB9B` | Koyu üstündeki rakam ve vurgu. Daily Play butonu tek açık istisnadır. |
| `field` | `#307449` | Aktif halka, ilerleme, seçili araç |
| `fieldDeep` | `#1F5534` | Seçili tuşun alt kenarı |
| `continueTop` → `continueBottom` | `#4C9867` → `#327A4C` | Yalnızca Continue kartı |
| `mint` | `#E9F2E5` | Tuş paneli tuşları |
| `mintEdge` | `#C9DBC3` / `#D3E2CE` | Açık tuşların alt kenarı |
| `cellLine` | `#B9CDB4` | Boş ya da girilmiş hücre çerçevesi |
| `activeSoft` | `#F4FBEF` | Aktif hücre zemini |
| `hint` / `hintInk` | `#E2F0F2` / `#1F5F73` | İpucuyla açılmış hücre. Mavi-yeşil ton ve küçük "Hint" etiketi. Benim önerim; kontrast kontrolünden geçmeli. |
| `danger` | `#9B382F` | Hata, Delete, aşım |
| `dangerSoft` | `#FBF1EF` | Hata zemini |

Renk kuralları:
- Koyu yeşil yalnızca üç yerde kullanılır: skorbord ve Final Table bloğu, verilen hücreler, ana buton.
- Lime koyu zemin üstünde metin ya da vurgu olarak kullanılır. Açık zeminde tek istisna Daily Play butonudur.
- Emoji kullanılmaz. Tüm ikonlar tek bir SVG setinden gelir; bkz. §7.4.

### 7.2 Tipografi
- Font Figtree; kalınlıklar 400, 500, 600, 700 ve 800.
- Tüm sayılarda `fontVariant: ['tabular-nums']` kullanılır.
- Ölçek, mockup'lara göre:

| Kullanım | Boyut | Kalınlık |
| --- | --- | --- |
| Ekran başlığı | 18–19 | 800 |
| Kart başlığı | 15 | 700 |
| Gövde metni | 12–13 | 400–500 |
| Etiket | 9–11, büyük harf, 0.06–0.12em aralık | 700 |
| Skor hücresi rakamı | 21 | 800 |
| Skorbord rakamı | 20 | 800 |

### 7.3 Biçim ve derinlik
- **Tuş dili.** Basılabilen yüzeylerin alt kenarı 3–4 px daha koyudur (`border-bottom`). Bu, "kutu yığını" düzlüğünü kıran ana araç.
- **Radius.** Hücre 11, tuş 12–13, kart 18, büyük buton 16, sheet üst köşeleri 22.
- **Gölge.** Kartlarda tek yumuşak gölge (`0 4 14 rgba(23,75,54,.08)`). Koyu bloklar ve ana butonda kısa bir alt gölge.
- **Boşluk.** Kenar boşluğu 12–14, bölümler arası 12–18. 4'lük ızgara.

### 7.4 İkon seti
`react-native-svg` ile tek bir `Icon` bileşeni. Çizgi ikonlar, 2 px kalınlık, yuvarlak uçlar. Gereken ikonlar:

stats, account, back, chevron, play, resume, lock, check, hint (ampul), notes (kalem), erase, more, analyze, reveal (göz), restart, close, offline, retry, store, help, privacy, support, sign-in, sign-out, delete, timer, streak, star (perfect).

İçerikle uyumlu olmalı; kullanıcı More ekranındaki ilk ikonları bu yüzden reddetti.

## 8. Ekranlar

### 8.1 Navigasyon
- **Sekme çubuğu yok.** Tek bir native stack kullanılır: `Home`, `Pack`, `Game`, `Solved`, `Stats`, `Account`, `Login`, `Register`, `Delete`, `Help`, `Privacy`, `Support`.
- Stats ve Account'a Home'un sağ üstündeki iki ikondan girilir.
- Daily bir ekran değildir; `Game { target: 'daily' }` ile açılır.
- Ekran geçişleri platformun native geçişleridir. Azaltılmış harekette `fade` kullanılır.
- Derin bağlantılar (`IncomingLinks`), geri tuşu ve `transition` sırasında giriş kilidi bugünkü gibi çalışır.
- `NavigationIntent.tab` eşlemesi:
  - `Home`, `Daily` ve `Campaign` → Home. `Daily` için Home açılır; oyuna otomatik girilmez.
  - `Stats` → Stats.
  - Tip değişmez, çünkü kayıtlı eski niyetler okunmaya devam etmeli. Eşlemenin kendisi benim önerim.

### 8.2 Home (`02-home-hub-v4`)
- **Üst satır:** logo, sağda Stats ve Account ikonları.
- **Yarım kalan oyun varsa** Continue ve Daily yan yana iki kart olarak gösterilir:
  - Continue: açık yeşil skorbord yüzeyi, beyaz Resume butonu. Kartta paket, seviye, süre ve kaç hücrenin dolduğu yazar.
  - Daily: koyu skorbord yüzeyi, lime Play butonu, tarih ve seri.
- **Yarım kalan oyun yoksa** Daily tek, geniş ve koyu bir şerit olur.
- **Daily çözüldüyse** kartta Play yerine süre ve onay işareti görünür. Kart Solved özetine götürür.
- **Altında beş paket satırı:** rozet, ad, ilerleme çubuğu, `n/30`. Bir satıra dokununca Pack ekranı açılır.
- "Continue" hedefi, `rememberIntent` ve yerel taslaktan gelen son açık kampanya ya da Daily oyunudur. Hangi oyunun gösterileceğini builder çekirdekteki mevcut veriden seçer.

### 8.3 Pack (`03-home-hub-v2`, sağdaki telefon)
- Başlık, geri butonu ve paketin kısa açıklaması.
- Koyu özet şeridi: SOLVED (`n/30`), BEST (çözülen seviyelerin en kısa `timeTakenSec` değeri), LEFT. Mockup'taki PERFECT gösterilmez, çünkü kampanya listesi yanıtından güvenilir hesaplanamıyor ve sözleşme değişmiyor. Bu benim kararım.
- 5 sütunlu seviye ızgarası:
  - Çözülen seviye: koyu tuş ve küçük onay işareti.
  - Sıradaki seviye: beyaz tuş, halkalı.
  - Kilitli seviye: soluk.
- En altta "Play level N" butonu.
- Kilitli bir seviyeye dokununca kısa bir açıklama (toast) çıkar; oyun açılmaz.

### 8.4 Oyun ekranı (`01-final-table-v3` T3, `05-game-notes-v1`)
**Yerleşim**, yukarıdan aşağıya:
1. İnce üst satır: geri, puzzle adı (ör. "Beginner · Level 9" ya da "Daily · 21 Nov"), More.
2. **Skorbord ve Final Table bloğu (T3).**
   - Koyu gradyan blokta önce gösterge satırı gelir: TIME, FILLED, HINTS.
   - Hemen altında Final Table satırları durur. Sütunlar: takım, P, W, D, L, GF, GA, PTS. Mockup'larda GF/GA yerine GD görünüyor; çözüm için GF ve GA gerekli olduğundan bunlar kalır, GD gösterilmez (GF−GA'dan çıkar). Bu benim kararım.
   - Blok yapışkandır (sticky); yaklaşık 195 pt yükseklik hedeflenir.
   - Final Table normal görünümde değişmez. Analyze modunda değişir; bkz. §8.6.
3. **Fikstür satırları:** her maç için ev sahibi takım, iki skor hücresi ve deplasman takımı. Liste kaydırılabilir.
4. **Alt dock:** araç satırı (Notes, Erase, Hint, Check) ve tuş paneli (0–9, `10+`, ⌫).
   - `10+` tuşu 10–19 arası değerler için küçük bir seçici açar.
   - Check en sağdadır ve koyu ana tuş görünümündedir.

**Skor hücresi durumları** (40×46, radius 11, alt kenar 4):

| Durum | Görünüm |
| --- | --- |
| Verilen | `forest` zemin, `lime` rakam. Dokunulamaz. |
| Boş ya da girilmiş | Beyaz zemin, `cellLine` çerçeve, `ink` rakam. |
| Aktif | `field` çerçeve, `activeSoft` zemin, 4 px yumuşak halka. |
| İpucuyla açılmış | `hint` zemin, `hintInk` rakam, köşede küçük "Hint" etiketi. Kilitlidir. |
| Yanlış (Check sonrası) | Kırmızı çerçeve ve köşede "!". Yalnızca sunucunun döndürdüğü moda göre işaretlenir (`feedbackMarks`). |
| Adaylı | Boş hücrede 3×3 küçük aday rakamları, `field` renginde. |

**Giriş akışı**
- Bir hücreye dokunmak onu aktif yapar.
- Tuş paneliyle değer yazılır. Hücre dolunca odak otomatik olarak bir sonraki boş girilebilir hücreye geçer. Bu benim önerim; sıra fikstür sırasında, ev sahibi sonra deplasman.
- ⌫ aktif hücreyi temizler.
- **Erase** aktif hücrenin değerini ve adaylarını siler.
- **Notes açıkken** tuşlar değer yazmaz, aday ekler ya da çıkarır. Notes aracı yeşil "açık" görünümüne geçer.
- Hücreye değer girilince o hücrenin adayları görünmez olur, ama veride kalır. Değer silinince adaylar geri gelir. Bu benim önerim.

**Hint sheet** (`04`)
- Sheet tek satırla ne olacağını söyler: "Opens or fixes one score box."
- Hint limiti yoktur; sheet'te kalan hak sayısı gösterilmez.
- Onaylanınca istek gider. Bekleme sırasında buton yükleniyor durumuna geçer.
- Sonuçta açılan hücre kısa bir vurguyla belirir ve ipucu durumuna geçer.
- Sheet'i kapatmak ücretsizdir; istek gönderilmez.

**Check**
- **Doğruysa** Solved ekranına geçilir.
- **Yanlışsa** tahtada sunucu moduna göre işaretler gösterilir ve kısa bir toast çıkar (ör. "2 scores need another look"). Toast'un metni sunucunun `message` alanından ya da moda uygun kısa bir metinden gelir. Moda göre işaret (benim kararım):
  - `EXACT_WRONG_CELLS`: ilgili hücrelerde kırmızı çerçeve ve "!".
  - `WRONG_MATCH`, `EXACT_WRONG_OUTCOMES`: fikstür satırının tamamında kırmızı sol çizgi ve "!".
  - `CONSTRAINT_VIOLATIONS`: ihlalli takımların Final Table satırında kırmızı sol çizgi. Check sonrası sinyal olduğu için ürün kuralıyla uyumlu.
  - `ERROR_COUNT`, `CORRECTNESS_ONLY`: tahtada işaret yok, yalnızca toast.
- **İşaretli bir hücre** değiştirilince o hücrenin işareti kalkar. Bu, `checkedFeedback` anahtar mantığıyla zaten böyle çalışıyor.

**More sheet** (`04`): içerikle uyumlu ikonlarla üç satır.
- **Analyze board:** yalnızca Beginner 1–15'te görünür.
- **Reveal answer:** ikinci bir onay ister ve "Bu çözülmüş sayılmaz, kilit açmaz" der.
- **Start new attempt.**
- Çakışma, bekleyen işlem ya da çevrimdışı durumda resmi işlemler devre dışıdır. Nedeni satırın altında yazar.

### 8.5 Solved (`04`, son telefon)
- Onay işareti, halka süpürme animasyonuyla çizilir.
- Koyu sonuç kartında süre, kullanılan ipucu sayısı ve rozetler (PERFECT, NEW BEST) yer alır. Rozetler yalnızca sunucu verisi destekliyorsa gösterilir.
- Kısa bir konfeti efekti oynar.
- Butonlar: "Next level" (kampanyada) ya da "Back home" (Daily'de). Ayrıca Share.
- **Reveal ile biten oyunda** Solved ekranına gidilmez. Oyuncu cevabı görmeli: tahta salt okunur kalır, cevap hücreleri (`source() === 'answer'`) beyaz zeminde `field` renkli rakam ve köşede küçük "Answer" etiketiyle gösterilir. Dock yerine alt kartta "Answer revealed · not counted as solved" ve Next level / Back home butonları çıkar. Konfeti yok. Bu benim kararım.

### 8.6 Analyze Board (`06-analyze-v2`)
- Yalnızca `analyzeModeFor(puzzle)` bir değer döndürdüğünde açılır: Beginner 1–3 guided, 4–15 assisted.
- More → Analyze board seçilince Final Table yerinde bir analiz tablosuna dönüşür. Ayrı bir panel açılmaz.
- Her takım satırında, P, W, D, L, GF, GA ve PTS sütunlarının hepsinde hücre **girilen / hedef** biçiminde okunur (ör. `5/6`):
  - Büyük ve kalın sayı, girilen tam skorların o değere katkısıdır; yanındaki küçük `/hedef` Final Table'daki değerdir.
  - Girilen değer hedefe eşit ve sıfırdan büyükse hücre yeşil zemin alır; hedefi aşarsa kırmızı zemin alır. Diğer durumlarda nötr kalır.
  - İlk analiz sonucu gelene kadar yalnızca hedefler gösterilir.
  - Kullanıcı kararı (2026-11-29): eski "çizili hedef + sağ üstte kalan" gösterimi anlaşılmadığı için değiştirildi.
- **Otomatik yenileme.** Skor değiştikten yaklaşık 0,6 sn sonra analiz kendiliğinden yenilenir (§5.3). "Board changed" uyarısı ya da bulanıklaştırma yoktur.
  - İstek sürerken durum satırında küçük bir spinner görünür.
  - Çevrimdışıyken durum satırı "Offline · analysis paused" der. Son sonuç soluk gösterilmez, olduğu gibi kalır.
- **Otomatik yenilenen yalnızca sayılardır** (girilen / hedef hücreleri). Satisfiability (SAT, UNSAT, UNKNOWN) canlı gösterilmez. Oyuncu durum satırındaki "Check board" butonuna basınca son tahta için tek cümleyle söylenir ve bir sonraki skor değişikliğinde gizlenir. Kullanıcı kararı (2026-11-22).
  - Teknik not: aynı analiz yanıtı kullanılır; UI yalnızca butona basıldığında, o anki tahta anahtarıyla eşleşen sonucun satisfiability alanını gösterir. "Check board" yeni sonuç yoksa bir analiz isteği tetikler.
- Analyze modu More'dan ya da durum satırındaki "Done" ile kapatılır.

### 8.7 Stats (`07`, telefon 1)
- Koyu şerit: STREAK, SOLVED, BEST.
- **HOW YOU SOLVE:**
  - Başarı halkası: `successfulAttempts / totalAttempts`.
  - First try, Perfect, With hints, Answer revealed.
- **DIFFICULTY:** Easy, Medium ve Hard dağılımını gösteren tek yığılmış çubuk.
- **TIME:** Average, Total played, Best streak.
- `userStatsSummarySchema` içindeki 15 metriğin hepsi gösterilir.
- Henüz hiç oynanmadıysa boş durum gösterilir: tek cümle ve "Play today's puzzle" butonu.

### 8.8 Account, kimlik ve bilgi ekranları (`07`, telefon 2)
- **Misafir:**
  - Açık yeşil kimlik kartında "Playing as guest" yazar.
  - Ana buton Create account, ikincil buton Sign in.
  - Altta, misafir ilerlemesinin hesapla birleşeceğini söyleyen bir not.
- **Giriş yapılmış:** kimlik kartında e-posta, Sign out butonu, en altta kırmızı çerçeveli Delete account.
- **Help & info listesi:** How to play, Privacy, Support, Version.
- **Login ve Register:** mockup'ları yok. Aynı form dili kullanılır:
  - Beyaz alanlar, `cellLine` çerçeve, odakta `field` halka.
  - Hata alanın altında `danger` renginde yazar.
  - Ana buton altta. Altında "Continue as guest" ve Privacy bağlantısı.
  - Mevcut davranış ve etiketler korunur.
- **Delete:** mevcut onay adımları ve metin aynen kalır, yalnızca yeni görünüme taşınır. Yıkıcı buton `danger` renginde.
- **How to play (`Help` rotası):** 5 kartlı resimli eğitim (mockup `09-how-to-play-v2.html`); 4. kart canlı çözüm demosu. İlk açılışta Home ilk göründüğünde bir kez kendiliğinden açılır (oyuncu başına `@howto-seen` bayrağı; derin bağlantı veya geri dönen rota varsa açılmaz).
- **Privacy, Support:** sade metin sayfaları. Başlık ve paragraf, mevcut içerik.

### 8.9 Durum ekranları (`07`, telefon 3–5)
- **Yükleniyor (iskelet).** Oyun, Home ve Stats ekranlarında spinner yerine ekranın kendi iskeleti gösterilir.
  - Parıltı (shimmer) animasyonu vardır; azaltılmış harekette parıltı olmaz.
  - Veri gelince giriş animasyonu iskeletin yerinden başlar.
- **Çevrimdışı.** Üstte ince koyu bir şerit: "Offline. Your moves are saved and sync when you are back."
  - Oyun oynanabilir; resmi işlemler (Hint, Check, Reveal, Analyze) devre dışıdır.
  - Şerit bugünkü `state.online` değerine bağlıdır.
- **Bölüm hatası.** Yalnızca o bölümde kısa bir mesaj ve Retry butonu. Ekranın geri kalanı çalışır.
- **Bakım** (`state.issue === 'maintenance'`): çevrimdışı şeridi ile aynı dilde, kendi metniyle.
- **Güncelleme gerekli.** Tam ekran, sakin: "Update ScoreLogic". İlerlemenin güvende olduğu söylenir ve tek bir "Open store" butonu vardır.
  - Ekran şimdi tasarlanır ve studio'da durum olarak gösterilir.
  - Çekirdekte henüz `426` yolu yok; denetim maddesi K1 ayrı yürüyor. Bağlantı K1 gelince yapılır.
- **Çakışma (409 `STALE_PROGRESS`).** Mockup'ı yok. Oyun ekranında açılan bir sheet: "This puzzle changed on another device."
  - İki seçenek sunulur: "Keep this device's board" ve "Use the saved board". Mevcut `resolveConflict('local' | 'server')` çağrılır.
  - Seçim yapılmadan giriş kilitlidir. Bugünkü davranış budur.
- **Oturum kapısı, silinmiş veri ve engelli durum** (`phase: 'blocked' | 'deleted'`): Güncelleme ekranıyla aynı tam ekran dil. Mevcut metin ve eylemler korunur.

### 8.10 Tablet
- İçerik en fazla yaklaşık 560 pt genişlikte, ortalanmış bir sütunda durur.
- Oyun ekranında genişlik ≥ 900, yükseklik ≥ 650 ve `fontScale` ≤ 1,2 ise iki sütun kullanılır: solda skorbord ve tablo, sağda fikstür ve dock. Mevcut `twoPanelLayout` kuralı korunur.
- Telefonlar ve Android tabletler `orientation: 'portrait'` ile dikey kilitlidir. iPad'de kilit için `requireFullScreen` gerekir ve Split View kaybolur; bu yüzden iPad kilitlenmez, yatayda ortalanmış sütun ya da iki sütun düzeni kullanılır. Bu benim kararım.

## 9. Hareket

Bütün animasyonlar Reanimated ile ve yalnızca `transform` ve `opacity` üzerinde yapılır.
- Easing ease-out, `bezier(0.23, 1, 0.32, 1)`. Parmak işin içindeyse spring kullanılır.
- Azaltılmış hareket her animasyonla birlikte gelir.

| An | Ne | Süre ve eğri | Azaltılmış hareket |
| --- | --- | --- | --- |
| Puzzle ilk açılış | Kademeli açılış: blok 0 ms'de; tablo satırları +60 ms'den başlayıp 40 ms arayla; fikstür satırları +300 ms'den başlayıp 50 ms arayla. Her satırda 8 px aşağıdan yukarı kayma ve opaklık. Toplam ≈ 0,9 sn, en fazla 1 sn. | ease-out, öğe başına 220 ms | Yalnızca bütün içeriğin 150 ms'lik fade'i |
| Açılış sırasında dokunma | Açılış anında tamamlanır. | — | — |
| Tekrar açılış (aynı puzzle) | Animasyon yok. | — | — |
| Basma | `scale 0.97`. | 100–120 ms | Yok, yalnızca renk değişimi |
| Rakamın yerleşmesi | Rakam 0.9'dan 1.0'e ölçeklenir ve belirir. | 140 ms | Yalnızca opaklık |
| Sheet | Aşağıdan girer; sürüklenerek kapatılabilir. | spring `{duration: 300, dampingRatio: 0.8}` | Fade |
| Check yanlış | İşaretli hücrelerde kısa bir vurgu ve toast. | 200 ms | Yalnızca renk |
| İpucu hücresi | Hücre ipucu rengine geçer ve tek bir vurgu yapar. | 250 ms | Yalnızca renk |
| Solved | Onay halkası spring ile çizilir; konfeti döner, düşer ve kaybolur. | ≤ 1,2 sn | Yalnızca onay işareti, konfeti yok |
| İskelet parıltısı | Döngüsel parıltı. | linear, 1,2 sn | Yok |
| Ekran geçişi | Native. | Platform varsayılanı | `fade` |

**Haptik.** Her kullanıcı eylemi için en fazla bir haptik, görsel değişimle aynı karede. Haptik hiçbir zaman tek geri bildirim değildir.

| An | Haptik |
| --- | --- |
| Rakam girişi | `selectionAsync` |
| Hint açıldı | `impactAsync(Light)` |
| Check yanlış | `notificationAsync(Error)` |
| Solved | `notificationAsync(Success)` |
| Reveal onaylandı | `impactAsync(Medium)` |

Açılış animasyonu, kaydırma ve sheet açılışı haptik üretmez.

## 10. Erişilebilirlik
- **Skor hücresi etiketi:** "{takım} home score, {değer | empty}, {given | entered | hint | needs another look}". Adaylar etiketin sonuna eklenir: "notes 2, 3".
- **Tuş paneli:** butonlar `accessibilityRole="button"`. Notes açıkken `accessibilityState.selected` kullanılır.
- **Sheet:** açılınca odak sheet başlığına gider, kapanınca tetikleyen butona döner. Mevcut davranış korunur.
- **Yazı ölçeği:**
  - Metin satırları sarar.
  - Hücre ve tuş rakamlarında `maxFontSizeMultiplier` yaklaşık 1,3 olur; hücre boyutu sabit kalır.
  - `fontScale` > 1,3 ise skorbord bloğu yapışkan olmaktan çıkar ve içerikle birlikte kayar.
- **Kontrast:** `check:a11y` yeni token çiftleriyle güncellenir: gövde ve ikincil metin, koyu blok üstünde lime, `hintInk`/`hint`, `danger`, aktif çerçeve. Metin için en az 4,5:1, çerçeve için en az 3:1.
- **Hareket:** azaltılmış hareket tercihi §9'daki tabloya göre uygulanır.

## 11. Backend değişiklikleri (ayrı ve dikkatli iş)
Analyze'ın otomatik yenilenmesi iki küçük sunucu değişikliği gerektirir. Bunlar ayrı bir dalda ve PR'da yapılır. Push ve deploy öncesi kullanıcıya sorulur.

1. **`docs/product-rules.md`**, "Final Table ve Analyze Board" bölümü güncellenir:
   - Analyze modu açıkken Final Table yerinde analiz tablosuna dönüşür; ayrı snapshot paneli kalkar.
   - Analiz, mod açıkken skor değişince otomatik yenilenir; "yeni girişte yeniden çalıştır" kuralı kalkar.
   - Analyze modu dışında Final Table değişmez, skor girişi onu çizmez ya da renklendirmez.
   - Mod açıkken tablo sayıları canlı güncellenir, ama çözülebilirlik (SAT/UNSAT) yalnızca oyuncunun bilinçli "Check board" eylemiyle gösterilir. Yazım sırasında anlık doğruluk sinyali yasağı bu anlamda korunur.
   - Analyze kullanımı assisted sayılmaz; skor indirimi bugünkü gibi moda göre uygulanır (Guided 4, Assisted 2).
2. **Rate limit:** `lib/security/rate-limit.ts:34`'teki `analyze` limiti saatte 120'den yaklaşık 600'e çıkarılır.
   - Gerekçe: istemcide 0,6 sn debounce var ve aktif çözümde sık istek gider.
   - Değişiklikten sonra `security-reviewer` ile gözden geçirilir.
   - Limit aşılırsa (429) istemci analizi duraklatır ve durum satırında "Analysis paused for a moment" der. Hata ekranı açılmaz.
   - Sıra: backend değişikliği mobil sürümden önce yayına çıkar. İstemci ayrıca en fazla 3 saniyede bir istek gönderir. Bu benim kararım.

## 12. Design studio
- **Kenar çubuğu:** ekran listesi, durum listesi, cihaz boyutu (360, 390, 430, 768) ve "Reduce motion" anahtarı. Studio web'de çalıştığı için "Large text" simülasyonu yapılmaz; büyük yazı cihazda kontrol edilir.
  - Ekranlar: Home, Pack, Game, Game+Analyze, Game+Notes, Hint sheet, Check wrong, More, Reveal confirm, Solved, Solved (revealed), Stats, Stats empty, Account guest, Account signed-in, Login, Register, Delete, How to play (`card=4` doğrudan çözüm demosunu açar).
  - Durumlar: Loading, Offline, Section error, Update required, Conflict, Session gate.
- Yeni arayüze karşı "eski / yeni" karşılaştırma modu kaldırılır.
- Fixture'lar `src/design/fixtures.ts`'te büyütülür. Gerçek API ya da Railway'e bağlanılmaz.

## 13. Test ve doğrulama
Her ekran teslim edilmeden önce:
1. Studio'da 375 ve 768 genişlikte ekran görüntüsü alınır ve kontrol edilir.
2. `npm --prefix apps/mobile run type-check`, `test`, `test:components` ve `check:a11y` çalıştırılır.
3. Kullanıcıdan telefonda denemesi istenir. Railway test backend'i ile çalışılır; Metro `EXPO_PUBLIC_API_URL` env override ile başlatılır, `.env.local` değiştirilmez.

Bileşen testleri yeni UI'a göre baştan yazılır. Bugünkü testlerin kapsadığı davranışlar korunmalıdır:
- Skor girişi ve otomatik kayıt.
- Hint, Check ve Reveal akışları; bekleyen işlem ve kilit.
- Çakışma çözümü.
- Oturum değişimi sırasında kilit.
- Derin bağlantı.
- Silme akışı.
- Erişilebilirlik etiketleri.

Maestro akışları (`.maestro/*.yaml`) yeni etiket ve testID'lere güncellenir. Son adımda `check:export` çalıştırılır; native bundle'a sunucu kodu girmediği doğrulanır.

## 14. Teslim sırası (ekran ekran)
1. **Hazırlık:**
   - Dal ya da worktree açılır.
   - Bağımlılıklar kurulur (onayla).
   - Fontlar, token'lar, kit, ikonlar ve hareket yardımcıları eklenir.
   - Eski `src/ui` kaldırılır; yeni kabuk ve navigasyon kurulur.
   - Studio iskeleti güncellenir.
   - Portrait kilidi eklenir.
2. **Oyun ekranı çekirdeği:** T3 bloğu, fikstür, hücre durumları, tuş paneli, araçlar ve açılış animasyonu.
3. **Oyun akışları:** Hint, Check, More, Reveal, yeni deneme ve çakışma sheet'i.
4. **Solved ekranı.**
5. **Kalem notları** (§5.3 controller eklemesiyle birlikte).
6. **Analyze Board modu** (§5.3). Backend değişikliği §11 ayrı yürür.
7. **Home ve Pack.**
8. **Stats, Account, Login, Register, Delete, Help, Privacy, Support.**
9. **Durum ekranları:** iskelet, çevrimdışı, bölüm hatası, bakım, güncelleme gerekli, oturum kapısı.
10. **Temizlik:**
    - Maestro akışları güncellenir.
    - Eski doküman notu eklenir.
    - `check:export` çalıştırılır.
    - İlk dev build ile cihazda tam tur yapılır.

Bu sırada 2–4. adımlar Home'dan önce gelir. Oyun ekranı bütün görsel dilin referansıdır; Home ve Pack aynı parçalardan kurulur. Hazırlık ile 7. adım arasında dalda Home, oyuna giden geçici bir liste olarak kalır.

## 15. Builder'a bırakılanlar
- Kit bileşenlerinin tam API'si ve dosya bölümü (§5.4 öneridir).
- Continue kartının hangi oyunu göstereceği: çekirdekteki niyet ve taslak verisinden.
- Toast metinlerinin kesin dili; İngilizce, kısa ve suçlamayan bir dil kullanılır.
- Maç notları (`notes.match`). Bu tasarımda maç notu için arayüz yok; var olan veri korunur. İleride gerekirse ayrı karar.
- Konfeti parça sayısı (≈ 20–28) ve renkleri: `lime`, `field`, beyaz, açık yeşil.
- `10+` seçicisinin biçimi: tuş paneli üstünde küçük bir sheet ya da açılır satır.

## 16. Bu dokümandaki kararlar kimin?
- **Kullanıcının kararları:**
  - Yeşil skor defteri yönü korunur.
  - Oyun ekranında A tabanı ve T3 bloğu.
  - Dikey kilit.
  - Açılış animasyonu en fazla 1–2 sn; seçilen ≈ 0,9 sn.
  - Home hub: Continue ve Daily yan yana, Continue daha açık yeşil.
  - Paket ekranı.
  - Sudoku tarzı notlar.
  - Analyze tablonun kendisi; otomatik yenilenir, uyarı ve bulanıklık yok, her hücre girilen / hedef.
  - Solved ekranında tik ve konfeti hareketi.
  - More ikonları içerikle uyumlu.
  - Kalan beş ekran.
  - Sıfırdan yeniden yazım.
  - Canlı analizde yalnızca sayılar; çözülebilirlik yalnızca "Check board" ile.
- **Benim önerilerim (düzeltilebilir):**
  - İpucu hücresinin mavi-yeşil tonu.
  - Otomatik ilerleme ve sırası.
  - Değer girilince adayların gizlenmesi.
  - Aday biçimi `"2,3"`.
  - Tabletin de dikey kilitli olması.
  - Navigasyon niyet eşlemesi.
  - Final Table'da GF/GA kalması, GD gösterilmemesi.
  - Check modlarına göre işaretler.
  - Reveal sonrası cevabın tahtada gösterilmesi.
  - Pack şeridinde PERFECT yerine LEFT.
  - iPad'in kilitlenmemesi.
  - Backend'in mobil sürümden önce çıkması ve 3 sn istemci sınırı.
  - Rate limit için 600/sa.
  - Login, Register, çakışma ve oturum ekranlarının form dili.
  - Haptik eşlemesi.
  - Bağımlılık seçimi (§6).
