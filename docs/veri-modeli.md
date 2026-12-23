# Flows ortak veri modeli (Firestore)

Bu belge Flows Android, Flows iOS ve Flows Web'in **aynı veriyi anlık olarak paylaşması** için kullanılan Firestore yapısını tanımlar. Firestore iki istemci için de "asıl kaynak"tır:

- İki istemci de yazmayı doğrudan Firestore'a yapar.
- İki istemci de `onSnapshot` / `addSnapshotListener` ile canlı dinler; bir cihazdaki değişiklik diğerinde saniyeler içinde görünür.
- Çevrimdışı kalıcılık açıktır (Android'de varsayılan, web'de `persistentLocalCache`). İnternet yokken yazılanlar bağlantı gelince kendiliğinden gönderilir.
- Android'deki Room veritabanı bundan sonra yalnızca yerel önbellek olarak kalır ve Firestore'dan gelen anlık görüntüyle eşitlenir.

Firebase projesi: `flowsbudget` (iki istemci de aynı projeyi kullanır).

## Genel kurallar

- Bütün kullanıcı verisi `users/{uid}` altındadır. Bir kullanıcı yalnızca kendi `uid` ağacını okuyup yazabilir.
- Belge kimlikleri istemcide üretilen UUID'lerdir (Android'deki mevcut `id` değerleri aynen kullanılır). Böylece aynı kayıt iki kez yüklenirse çoğalmaz, üzerine yazılır.
- Tarih/saat alanları **epoch milisaniye (number)** olarak tutulur. Android'deki `Long` ile birebir aynıdır, web'de `new Date(ms)` ile kullanılır.
- Tutarlar `number` (double) olarak tutulur.
- Her yazımda `updatedAt` (sunucu zaman damgası, `serverTimestamp()`) ve `updatedBy` (`"android"`, `"ios"` ya da `"web"`) yazılır.
- Çakışma politikası: **belge bazında son yazan kazanır.** Aynı işlem iki cihazda aynı anda düzenlenirse sonraki kayıt geçerli olur. İstisna `budget/current` ve `settings/preferences`: bu tek belgeler **alan bazında** yazılır (bütçede limit başına, `updateDoc` ile `categoryLimits.<kimlik>`; ayarlarda `merge` ile yalnızca değişen ayarlar). Böylece bir cihazın (örneğin çevrimdışıyken yaptığı) değişikliği başka cihazda değişen alanları ezmez. Mobil istemciler henüz yazılmamış yerel düzenlemeyi gelen bulut değeriyle alan bazında birleştirir.
- Silme gerçek silmedir (`deleteDoc`). Dinleyiciler `REMOVED` değişikliğini alıp yerel kopyadan siler.

## Ağaç

```
users/{uid}                              profil
users/{uid}/transactions/{txId}          işlemler (gelir, gider, transfer)
users/{uid}/categories/{categoryId}      kullanıcının kendi eklediği kategoriler
users/{uid}/subcategories/{subId}        kullanıcının kendi eklediği alt kategoriler
users/{uid}/budget/current               kategori limitleri + birikim hedefi
users/{uid}/savingsContributions/{id}    birikim katkıları
users/{uid}/settings/preferences         cihazlar arasında ortak ayarlar
users/{uid}/accounts/{accountId}         hesaplar (nakit, banka, kredi kartı, birikim)
users/{uid}/assets/{assetId}             yatırım varlıkları (altın, gümüş, hisse, kripto)
users/{uid}/assetTrades/{tradeId}        yatırım alım/satımları
users/{uid}/autoRecordDismissals/{id}    silinen otomatik tekrar kayıtları

households/{hid}                         aile (ortak bütçe alanı)
households/{hid}/transactions/{txId}     aile işlemleri
households/{hid}/budget/current          aile limitleri
invites/{code}                           aile davet kodları

users/{uid}/priceClaims/{id}             paylaştığım fiyat raporları (sahiplik)
users/{uid}/labelKeys/{key}              hak kazandıran son etiketler (7 gün kuralı)
users/{uid}/scanCredits/state            fiş tarama hakkı sayaçları
prices/{id}                              ortak fiyat raporları (isimsiz)
priceIndex/{chain__productKey}           zincir başına son kabul edilen fiyat
```

### `users/{uid}` (profil)

Android'deki `AuthUserManager` zaten yazıyor; aynen korunur.

| Alan | Tür | Not |
|---|---|---|
| `uid` | string | belge kimliğiyle aynı olmalı |
| `email` | string | |
| `displayName` | string | ad + soyad (telefon bunu gösterir) |
| `firstName` | string | en çok 100 karakter, web profil sayfasından |
| `lastName` | string | en çok 100 karakter |
| `photoData` | string | profil fotoğrafı: 256 px JPEG, `data:image/jpeg;base64,...`, en çok 200 000 karakter. Firebase Storage gerektirmez |
| `createdAt` | timestamp | yalnızca ilk kayıtta |
| `lastLoginAt` | timestamp | her girişte |
| `cloudMigratedAt` | timestamp | Android yerel verisini buluta yükledikten sonra yazılır (aşağıya bakın) |
| `deletingAt` | timestamp | hesap silme başladığında yazılır (aşağıya bakın) |

`role` gibi yetki alanlarını istemci yazamaz.

### `transactions/{txId}`

Android `TransactionEntity` ile birebir aynı alanlar:

| Alan | Tür | Zorunlu | Not |
|---|---|---|---|
| `id` | string | evet | belge kimliğiyle aynı |
| `title` | string | evet | en fazla 200 karakter |
| `amount` | number | evet | kaydın kendi para birimindeki tutar, ≥ 0 |
| `currencyCode` | string | evet | ISO kodu, örn. `TRY`, `USD`, `EUR` |
| `type` | string | evet | `EXPENSE`, `INCOME`, `TRANSFER` |
| `categoryId` | string | evet | yerleşik (`exp_dining`, `inc_salary` …) ya da özel kategori kimliği |
| `subCategoryId` | string \| null | evet | |
| `accountId` | string | evet | şimdilik `"default"` |
| `timestamp` | number | evet | işlem tarihi, epoch ms |
| `note` | string | evet | en fazla 2000 karakter, boş olabilir |
| `paymentMethod` | string | evet | `CREDIT_CARD`, `DEBIT_CARD`, `CASH` |
| `isAiScanned` | bool | evet | fişten okunduysa `true` |
| `isRecurring` | bool | evet | |
| `recurringPeriod` | string \| null | evet | `DAILY`, `WEEKLY`, `MONTHLY`; tekrarlı değilse `null` |
| `recurringDayOfWeek` | int | evet | 1–7, Android `Calendar.DAY_OF_WEEK` (1 = Pazar, 2 = Pazartesi … 7 = Cumartesi) |
| `recurringDayOfMonth` | int | evet | 1–31 |
| `recurringId` | string \| null | evet | |
| `updatedAt` | timestamp | evet | `serverTimestamp()` |
| `transferToAccountId` | string \| null | hayır | yalnızca `TRANSFER`: paranın girdiği hesap; diğer türlerde yok ya da `null` |
| `transferToAmount` | number \| null | hayır | yalnızca `TRANSFER`: alan hesabın biriminde giren tutar, ≥ 0 |
| `updatedBy` | string | evet | `android`, `ios` ya da `web` |

Transferler hiçbir zaman gelir ya da gider sayılmaz: toplamlar, bütçe ve raporlar yalnızca `INCOME`/`EXPENSE` ile filtreler.

`receiptUri` buluta **yazılmaz**: telefondaki yerel dosya yolunu gösterir ve başka cihazda anlamsızdır. Fiş görselinin eşitlenmesi gerekirse ileride Firebase Storage ile ayrıca eklenir.

Web'de listeleme için sorgu: `orderBy('timestamp', 'desc')`. Tek alanlı sıralama olduğundan ek indeks gerekmez.

### `categories/{categoryId}` ve `subcategories/{subId}`

Yerleşik kategoriler (`exp_*`, `inc_*`) ve yerleşik alt kategoriler iki istemcide de **kodda sabit** olarak durur, Firestore'a yazılmaz. Yalnızca kullanıcının eklediği özel kayıtlar burada tutulur.

`categories/{categoryId}`:

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `type` | string | `EXPENSE`, `INCOME`, `TRANSFER` |
| `name` | string | kullanıcının yazdığı ad (Android'deki `nameKey`), 1–60 karakter |
| `iconName` | string | |
| `colorHex` | string | `#RRGGBB` ya da `#AARRGGBB` |
| `sortOrder` | int | |
| `updatedAt`, `updatedBy` | | |

`subcategories/{subId}`:

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `parentCategoryId` | string | yerleşik ya da özel kategori |
| `name` | string | 1–60 karakter |
| `iconName` | string | |
| `sortOrder` | int | |
| `updatedAt`, `updatedBy` | | |

### `budget/current`

Tek belge. Tutarlar **ana para biriminde**dir (`settings/preferences.mainCurrency`).

| Alan | Tür | Not |
|---|---|---|
| `categoryLimits` | map<string, number> | anahtar kategori kimliği (`exp_dining` gibi), değer > 0 |
| `savingsTarget` | number | ≥ 0 |
| `savingsCurrent` | number | ≥ 0 |
| `updatedAt`, `updatedBy` | | |

Not: Android şu an limitleri SharedPreferences'ta enum adıyla (`DINING`) tutuyor. Buluta yazarken kategori kimliğine (`exp_dining`) çevrilir.

### `savingsContributions/{id}`

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `amount` | number | ana para biriminde, ≥ 0 |
| `timestamp` | number | epoch ms |
| `fromBudget` | bool | isteğe bağlı; `false` ise katkı harcanabilir bütçeden düşmez. Alan yoksa `true` sayılır (eski veriler ve eski sürümler). Her platform yazarken alanı yazar. |
| `updatedAt`, `updatedBy` | | |

### `settings/preferences`

Yalnızca **cihazlar arasında aynı olması gereken** ayarlar:

| Alan | Tür | Varsayılan | Not |
|---|---|---|---|
| `mainCurrency` | string | `TRY` | toplamlar ve limitler bu para biriminde |
| `country` | string | | ülkenin dil etiketi (`tr-TR`, `de-DE` …); sayı biçimini belirler, web `Intl.NumberFormat` ile doğrudan kullanır |
| `language` | string | `""` | şimdilik kullanılmıyor (kurallarda izinli, ileride eşitlenebilir) |
| `budgetStartDay` | int | 1 | 1–28 |
| `storyHorizonDays` | int | 7 | 3–30 |
| `budgetAlertsEnabled` | bool | true | |
| `paymentRemindersEnabled` | bool | true | |
| `sharePrices` | bool | false | fişten fiyatları ortak listeye isimsiz paylaşma onayı (bkz. "Ortak market fiyatları") |
| `city` | string \| null | null | ürün aramasının ve paylaşılan fiyatların şehri (görünen ad, ≤ 40); `null` = tüm şehirler |
| `updatedAt`, `updatedBy` | | | |

Cihaza özel kalan ve **eşitlenmeyen** ayarlar: uygulama dili, tema, tek el modu, biyometrik kilit, bakiyeleri gizle, son yedek zamanı.

Web ayarları kısmen (`merge`) yazabilir; Android eksik alanları kendi değeriyle doldurur.

### `accounts/{accountId}`

Android `AccountEntity`, iOS `Account` ile aynı alanlar. `default` kimlikli hesap her kullanıcıda vardır, silinemez ve arşivlenemez; adı boşsa arayüz dilindeki "Ana hesap" gösterilir.

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `name` | string | 0–60 karakter |
| `type` | string | `CASH`, `BANK`, `CREDIT_CARD`, `SAVINGS` |
| `currencyCode` | string | hesabın kendi birimi |
| `openingBalance` | number | açılış bakiyesi, eksi olabilir (kredi kartı borcu) |
| `colorHex` | string | `#RRGGBB` ya da `#AARRGGBB` |
| `sortOrder` | int | |
| `isArchived` | bool | kaydı olan hesap silinmez, arşivlenir |
| `createdAt` | number | epoch ms |
| `updatedAt`, `updatedBy` | | |

### `assets/{assetId}` ve `assetTrades/{tradeId}`

`assets`:

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `kind` | string | `GOLD`, `SILVER`, `STOCK`, `CRYPTO` |
| `source` | string | `ALTINKAYNAK`, `GOLD_API`, `YAHOO`, `COINGECKO` |
| `symbol` | string | altında katalog kimliği (`tr_quarter`), hissede Yahoo sembolü, kriptoda CoinGecko kimliği |
| `name` | string | altında boş olabilir (ad çeviriden gelir) |
| `unit` | string | `GRAM`, `OUNCE`, `PIECE`, `SHARE`, `COIN` |
| `currencyCode` | string | maliyetin ve fiyatların birimi |
| `sortOrder` | int | |
| `createdAt` | number | epoch ms |
| `updatedAt`, `updatedBy` | | |

Aynı `source` + `symbol` + `currencyCode` için tek varlık olmalıdır. İki cihaz aynı varlığı farklı kimlikle eklerse bütün istemciler aynı **asılı** seçer: en erken `createdAt`, eşitse en küçük kimlik (Android/iOS `AssetDedup`, web `canonicalAssets`). Kopyayı yerelde tutan telefon, kopyanın alım/satımlarını asıla taşır (`assetId` güncellenir) ve kopya belgesini siler; diğer cihazlar kopyayı atlar, ona bağlı gelen alım/satımı asıla bağlar. Silinen bir varlığın yerinde aynı anahtarlı başka varlık varsa istemci alım/satımları silmez, ona taşır. Web kopyayı ayrı satır göstermez.

`assetTrades`:

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `assetId` | string | |
| `side` | string | `BUY`, `SELL` |
| `quantity` | number | > 0 |
| `unitPrice` | number | varlığın biriminde |
| `timestamp` | number | epoch ms |
| `accountId` | string \| null | ödemenin çıktığı/girdiği hesap |
| `cashAmount` | number \| null | hesabın biriminde tutar |
| `note` | string | en çok 2000 karakter |
| `updatedAt`, `updatedBy` | | |

Alım/satımlar gelir ya da gider sayılmaz.

### `autoRecordDismissals/{id}`

Telefonlar günü gelen tekrar eden ödemeyi kendiliğinden kaydeder (Ayarlar → Bütçe ayarları). Bu kayıtların kimliği gün bazında sabittir: `auto_<plan>_<yyyyMMdd>`. Kullanıcı böyle bir kaydı silince (hangi istemcide olursa olsun) aynı kimlikle bir belge yazılır; bütün telefonlar bu listeyi okur ve o günü bir daha üretmez. Telefonlar otomatik kaydı ancak işlemlerin sunucu görüntüsü ve bu liste geldikten sonra çalıştırır.

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı, `auto_` ile başlar |
| `updatedAt`, `updatedBy` | | |

Otomatik kayıtlar yalnızca içinde bulunulan bütçe döneminde üretildiği için gün damgası 70 günden eski kayıtları telefonlar siler. Hesap silinirken bu koleksiyon da silinir.

## Aile bütçesi

Kişisel bütçe olduğu gibi kalır. Kullanıcı bunun yanında **bir** aileye üye olabilir. Aile, üyelerin birlikte gördüğü ve yazdığı ayrı bir alandır: ortak işlemler (her biri kimin eklediğini taşır) ve ortak kategori limitleri. Yatırımlar, hesaplar, özel kategoriler ve birikim kişisel kalır; aile işlemleri yerleşik kategorileri kullanır ve `accountId` her zaman `"family"`dir.

Kararlar (Aralık 2026):
- Bir ailede en çok **6** üye olur. Aileyi kuran kişi **yöneticidir**: üye çıkarır, aileyi siler, ayrılırken yöneticiliği başka üyeye devreder.
- Bütün üyeler aile işlemi ekleyebilir. Bir kaydı yalnızca onu ekleyen üye ya da yönetici düzenler ve siler (Aralık 2026'dan beri; önceden herkes her kaydı değiştirebiliyordu). Kaydı ekleyen (`createdBy`) sonradan değişmez.
- Aile özeti ve limitleri, ailenin ortak dönem başlangıcına (`periodStartDay`) göre hesaplanır; alan yoksa (eski aileler) her üye kendi `budgetStartDay` değerini kullanır.
- "Aileye de ekle": kişisel gelir/gider eklerken açılırsa kaydın yeni kimlikli bir kopyası aileye yazılır (tekrarlama yok; özel kategori giderde `exp_general`, gelirde `inc_other` olur).
- Davet: üye 6 karakterlik bir kod üretir, kod 7 gün geçerlidir ve süre içinde birden çok kişi kullanabilir. Kod e-posta ya da mesajla kullanıcının kendisi tarafından paylaşılır; uygulama kimseye bir şey göndermez. Kodu açan kişi ailede kalmalıdır: ailedeki birinin açtığı kodla katılınır; aileden çıkarılan ya da ayrılan biri kendi açtığı eski kodla geri giremez, onun açtığı kodlar da geçersiz olur.
- Aile limitlerini yalnızca yönetici değiştirir ve siler; üyeler okur (Aralık 2026'dan beri; önceden her üye yazabiliyordu).
- Ayrılan ya da çıkarılan üyenin adı `formerNames` alanında saklanır, böylece eklediği kayıtlar "Ad (eski üye)" olarak görünür. Hesabını silen kişinin adı saklanmaz. Kişi geri katılırsa kayıtları yine kendi adıyla görünür.
- Yedek: aile kayıtları kişisel yedeğe girmez. Her üye aile kayıtlarını CSV olarak indirebilir; ayrılma ve aileyi silme onayında önce dışa aktarma önerilir. CSV'den geri yükleme yoktur.
- Ücretli "Aile" planı: ödeme altyapısı henüz yok. Kapalı testte aile özelliği herkese açıktır; ödeme eklendiğinde yalnızca **aile kurmak** ücretli plana bağlanacak, davetle katılmak ücretsiz kalacak.

### `households/{hid}`

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı (UUID) |
| `name` | string | 1–60 karakter, örn. "Evimiz" |
| `ownerUid` | string | yönetici; `memberUids` içinde olmalı |
| `memberUids` | list<string> | 1–6 üye, tekrarsız. Kullanıcının ailesi `where('memberUids', 'array-contains', uid)` ile bulunur |
| `memberNames` | map<uid, string> | üyelerin görünen adı (en çok 100 karakter); her üye yalnızca kendi adını yazar |
| `mainCurrency` | string | aile toplamlarının ve limitlerinin para birimi |
| `joinCode` | string | son katılımda kullanılan davet kodu (kuralların daveti doğrulaması için); oluştururken yoktur |
| `formerNames` | map<uid, string> | isteğe bağlı, en çok 50 ad. Ailedeki kişiler ayrılan ya da çıkarılan üyenin adını yalnızca o çıkış güncellemesinde yazar |
| `periodStartDay` | number | isteğe bağlı, 1–28. Ailenin ortak dönem başlangıç günü; kurulurken kurucunun `budgetStartDay` değeri yazılır, yalnızca yönetici değiştirir |
| `createdAt` | number | epoch ms |
| `updatedAt`, `updatedBy` | | |

Güncellemeler `updateDoc` ile yapılır (tam belge yazılmaz), böylece iki üyenin aynı anda yaptığı değişiklikler birbirini ezmez:

- **Katılma:** `{ memberUids: arrayUnion(uid), 'memberNames.<uid>': ad, joinCode: kod, updatedAt, updatedBy }`. Kural, `invites/{kod}` belgesinin bu aileye ait ve süresi dolmamış olduğunu kontrol eder. Katılan kişi başka alan değiştiremez.
- **Ayrılma:** `{ memberUids: arrayRemove(uid), 'memberNames.<uid>': deleteField(), ... }`. Yönetici ayrılırken aynı yazımda `ownerUid`'i kalan bir üyeye verir; son üye ayrılmaz, aileyi siler.
- **Üye çıkarma:** yalnızca yönetici, aynı biçimde başka üyenin kimliğiyle.
- **Ad / para birimi:** herhangi bir üye `name` ve `mainCurrency` alanlarını değiştirebilir.
- **Dönem başlangıcı:** yalnızca yönetici, `{ periodStartDay, updatedAt, updatedBy }`.

### `households/{hid}/transactions/{txId}`

Kişisel işlemle aynı alanlar, artı `createdBy` (string, ekleyen üyenin uid'i; oluştururken yazan kişi olmalı, güncellemede değişemez). Güncelleme ve silme yalnızca `createdBy` sahibine ya da ailenin yöneticisine açıktır. `accountId` `"family"`, `categoryId` yerleşik kategori kimliğidir. Transfer aile alanında kullanılmaz. Raporlar üye bazında `createdBy` ile, adlar `memberNames` ile gösterilir; ayrılmış üyenin adı yoksa "Eski üye" yazılır.

### `households/{hid}/budget/current`

Kişisel `budget/current` ile aynı biçim. Tutarlar ailenin `mainCurrency` biriminde. Aile birikimi şimdilik kullanılmaz (`savingsTarget` ve `savingsCurrent` 0 yazılır).

### `invites/{code}`

| Alan | Tür | Not |
|---|---|---|
| `code` | string | belge kimliğiyle aynı; `A–Z` ve `2–9`, karışan `0 O 1 I L` yok, 6 karakter |
| `householdId` | string | |
| `createdBy` | string | kodu açan üye |
| `createdAt` | number | epoch ms |
| `expiresAt` | number | epoch ms, en çok 7 gün sonrası |

Kodu bilen her oturum açmış kullanıcı belgeyi tek tek okuyabilir (kodlar listelenemez). Kodu açan kişi ya da aile yöneticisi silebilir; süresi dolmuş kodu herkes silebilir.

### Aile ve hesap silme

Hesap silinirken, kişisel veriden **önce** aileden çıkılır: kullanıcı tek üyeyse aile silinir (önce `transactions`, `budget`, ailenin davet kodları, sonra `households/{hid}`); yöneticiyse yöneticilik en eski diğer üyeye devredilip ayrılınır; değilse yalnızca ayrılınır. Kullanıcının eklediği aile işlemleri ailede kalır (ortak kayıt oldukları için).

## Ortak market fiyatları

Kullanıcılar raf etiketinden ya da (izin verdilerse) taradıkları fişten ürün fiyatlarını **isimsiz** olarak ortak bir listeye ekler; herkes her ürünün market zincirlerindeki son fiyatını görür. Raf etiketinden kabul edilen her fiyat 1 fiş tarama hakkı kazandırır. Etiket ve fiş okuma telefonda (ML Kit / Vision) yapılır; fotoğraf sunucuya gönderilmez, yalnızca okunan ürün adı ve fiyat yazılır. Web fiyat yazmaz ve fiş taramaz: listeyi, ana sayfa kartını ve paylaşım ayarını gösterir; tarama hakkını göstermez.

Kurallar (Aralık 2026):
- Kabul edilen her etiket fiyatı = 1 fiş tarama hakkı. Etiket okunamazsa ekleme ve hak yoktur.
- Fiyat bilinen son fiyatın 0,5x–2x aralığı dışındaysa fiyat paylaşılır ama indeks güncellenmez ve hak verilmez.
- Aynı markette aynı ürün 7 gün içinde yeniden hak kazandırmaz (fiyat yine paylaşılır). Günde (UTC) en çok 10 etiketten hak.
- Ücretsiz aylık fiş taraması mobil istemcilerde tek sabittir: `FREE_MONTHLY_SCANS` (şimdilik 10; `null` = sınırsız). Tarama sınırı istemcide uygulanır; hak **kazanma** kurallarla sunucuda zorlanır.

### Kimlik ve kişisel veri

`prices` ve `priceIndex` belgelerinde kullanıcı kimliği (uid), ad, kart numarası, fiş numarası, adres, fiş toplamı ve ödeme yöntemi **yoktur**. Raporun sahibi yalnızca kullanıcının kendi ağacındaki `priceClaims` kaydından bilinir (silme ve "son paylaştıklarım" için); onu başkası okuyamaz. `city` kullanıcının şehir ayarıdır (`settings/preferences.city`, görünen ad) ya da `null`; konum izni istenmez.

### Anahtarlar

- `productKey(ad)` (üç platformda birebir aynı): Türkçe katlama (`İ→i`, `I→ı`, yerel ayarsız küçük harf, `ç ğ ı ö ş ü â î û` → `c g i o s u a i u`, NFD + birleşik işaretler silinir); rakam↔harf geçişine boşluk; `[a-z0-9]` dışı her karakter boşluk; birim eşleme (`lt, litre, liter → l`; `gr, gram, grm → g`; `kilo, kgm → kg`; `ad, adt → adet`; `lu, li → li`; `x` atılır); parçalar `-` ile birleşir, 80 karakteri aşarsa son tam parçada kesilir; boşsa geçersiz. Örnek: `"Pınar Süt 1,5 Lt"` → `pinar-sut-1-5-l`.
- `chain`: bilinen zincir kimliği (`bim, a101, sok, migros, carrefoursa, macrocenter, file, hakmar, tarim-kredi, bizim-toptan, metro, onur, mopas`) ya da "Diğer" için `x-` + `productKey(market adı)` (en çok 40 karakter).
- İndeks ve etiket anahtarı: `chain + "__" + productKey`.
- Rapor kimliği: 20 karakter `[A-Za-z0-9]` rastgele (Firestore otomatik kimliği gibi).

### `prices/{id}`

Herkese açık fiyat raporu. Oturum açmış herkes okur; yalnızca oluşturulur, güncellenmez. Yalnızca sahibi (`priceClaims` kaydı olan) silebilir.

| Alan | Tür | Not |
|---|---|---|
| `id` | string | belge kimliğiyle aynı |
| `productKey` | string | yukarıdaki algoritma, en çok 80 |
| `productName` | string | görünen ad, 1–80 karakter |
| `price` | number | > 0, < 1 000 000 |
| `currency` | string | ISO 4217 (`TRY`) |
| `chain` | string | zincir anahtarı, en çok 40 |
| `storeName` | string \| null | yalnızca "Diğer" seçildiyse kullanıcının yazdığı ad (≤ 60); bilinen zincirde `null` |
| `city` | string \| null | ≤ 40; kullanıcının şehir ayarı ya da `null` |
| `source` | string | `label` (raf etiketi), `receipt` (fiş), `voice` (sesle; hak kazandırmaz) ya da `site` (zincirin kendi sitesinden, yalnız sunucudaki toplayıcı yazar; bkz. `tools/prices/README.md`) |
| `observedAt` | int | epoch ms; en çok 60 gün önce, en çok 1 gün sonra |
| `createdAt` | timestamp | `serverTimestamp()` |
| `tokens` | list | zorunlu, 1–40 arama anahtarı: `priceTokens(productName, city, observedAt)` (bkz. "Ürün araması") |

Aynı yazımda `users/{uid}/priceClaims/{id}` oluşturulmalıdır (kurallar `getAfter` ile bakar).

`source: 'site'` raporları kullanıcıya ait değildir: `priceClaims` kaydı olmaz, `city` `null` olur ve Admin SDK ile yazıldıkları için kurallardan geçmezler. İstemciler bu değeri yazamaz (kurallar yalnız `label`, `receipt`, `voice` kabul eder).

### Ürün araması

- `searchWords(ad)`: `productKey`'in ilk üç adımıyla katlanır ve parçalanır; rakam içeren parçalar, birimler (`l ml cl g gr kg lt adet ad li lu x pk pkt`) ve 2 harften kısa parçalar atılır; tekrarsız, sıra korunur, en çok 8 kelime.
- `cityKey(şehir)` = `productKey(şehir)`; `monthKey(ms)` = UTC yıl*100+ay.
- `priceTokens(ad, şehir, observedAt)`: her kelimenin kökü (`≥ 3` harfse ilk 3 harf) için `"ay:kök"` ve şehir varsa `"ay:şehir:kök"`; tekrarsız, en çok 40. Örnek: `"PINAR SUT 1L YAGLI"`, `"İstanbul"`, Aralık 2026 → `202612:pin, 202612:istanbul:pin, 202612:sut, …`.
- Sorgu: en uzun kelimenin kökü, bu ay ve geçen ay için `prices where tokens array-contains-any [...] limit 300`; önce şehirli anahtarlarla, sonuç yoksa (ya da şehir yoksa) şehirsiz. İstemcide son 30 gün ve her sorgu kelimesi `matchWord` ile ürün adının bir kelimesine eşleşmeli; aynı `chain + productKey` için en yeni rapor; ucuzdan pahalıya, en çok 50 satır. Tek alanlı sorgu; dizin gerekmez.

### `users/{uid}/priceClaims/{id}`

| Alan | Tür | Not |
|---|---|---|
| `reportId` | string | `= id` |
| `source` | string | raporun `source` değeriyle aynı |
| `createdAt` | timestamp | `serverTimestamp()`; rapor da aynı yazımda oluşturulmuş olmalı |

Yalnızca kullanıcının kendisi okur; yalnızca hesap silinirken (`deletingAt` sonrası) silinir.

### `priceIndex/{chain__productKey}`

Zincir başına son kabul edilen fiyat. Ana sayfa kartı ve fiyat listesi bunu okur. Sorgular tek alanlıdır (`productKey ==` / `in`, `productKey` aralığı, `lastAt` sıralaması), `firestore.indexes.json` gerekmez.

| Alan | Tür | Not |
|---|---|---|
| `key` | string | belge kimliği, `chain + "__" + productKey` |
| `chain`, `productKey`, `productName`, `storeName`, `price`, `currency`, `observedAt` | | `lastReportId` raporundaki değerlerle **aynı** olmalı |
| `lastReportId` | string | aynı yazımda oluşturulan `prices` belgesi |
| `lastAt` | timestamp | `serverTimestamp()` |
| `count` | int | oluşturmada 1, her güncellemede +1 |

Güncelleme yalnızca aynı para biriminde ve fiyat eskinin 0,5x–2x aralığındaysa **ya da** eski kayıt (`lastAt`) 30 günden eskiyse kabul edilir. Aralık dışı fiyatta istemci indeksi güncellemez; yalnızca `prices` + `priceClaims` yazar.

### `users/{uid}/labelKeys/{chain__productKey}`

| Alan | Tür | Not |
|---|---|---|
| `reportId` | string | aynı yazımda oluşturulan `source: 'label'` raporu |
| `claimedAt` | timestamp | `serverTimestamp()` |

Yalnızca hak kazanılırken yazılır; önceki kayıt 7 günden yeniyse yazım reddedilir.

### `users/{uid}/scanCredits/state`

| Alan | Tür | Not |
|---|---|---|
| `earned` | int | kazanılan toplam hak |
| `spent` | int | harcanan kazanılmış hak, `spent ≤ earned` |
| `dayIndex` | int | `floor(utcMillis / 86 400 000)` |
| `dayLabels` | int | o gün hak kazandıran etiket sayısı, 0–10 |
| `monthKey` | int | `yıl*100 + ay` (UTC, ay 1–12; Aralık 2026 → `202612`) |
| `monthUsed` | int | `monthKey` ayında kullanılan ücretsiz tarama |
| `lastLabelKey` | string | son hak kazandıran etiket anahtarı (≤ 130) |
| `updatedAt`, `updatedBy` | | |

Kalan tarama = `max(0, FREE_MONTHLY_SCANS − monthUsed (yalnızca monthKey bu aysa)) + (earned − spent)`. Belge yoksa bütün sayaçlar 0 sayılır.

Kurallar üç tutarlı değişikliğe izin verir:
- **Kazanma:** `earned + 1`; `dayIndex` bugün; `dayLabels` aynı gündeyse +1, değilse 1 (≤ 10); `lastLabelKey` anahtarına ait `labelKeys` ve `priceIndex` belgeleri aynı yazımda bu rapora yazılmış olmalı.
- **Ücretsiz harcama:** yalnızca `monthKey`/`monthUsed` değişir (aynı ay +1, yeni ay 1).
- **Kazanılmış haktan harcama:** yalnızca `spent + 1`.

### `users/{uid}/settings/preferences.sharePrices`

`bool`, yoksa `false`. Fişten fiyat paylaşma onayı; cihazlar arasında ortaktır (Android/iOS ilk bilinen-zincir fişinde bir kez sorar, Ayarlar → Gizlilik'ten değiştirilir; web'de de aynı yerdedir).

### İstemci yazım sırası

Etiket paylaşımı (giriş yapmış kullanıcı):
1. Oku: `priceIndex/{key}`, `users/{uid}/labelKeys/{key}`, `users/{uid}/scanCredits/state`.
2. `inBand` = indeks yok **ya da** eski `lastAt` 30 günden eski **ya da** (aynı para birimi ve `0,5 × eski ≤ fiyat ≤ 2 × eski`). `dup` = `labelKey` var ve `claimedAt` son 7 gün içinde. `dailyFull` = `state.dayIndex` bugün (UTC) ve `dayLabels ≥ 10`.
3. `earn = inBand && !dup && !dailyFull`.
4. Tek batch: `prices` + `priceClaims` + (`inBand` ise `priceIndex`: yoksa `count = 1`, varsa `count = eski + 1`) + (`earn` ise `labelKeys` + `scanCredits/state`). `serverTimestamp()` alanları: `prices.createdAt`, `priceClaims.createdAt`, `priceIndex.lastAt`, `labelKeys.claimedAt`, `state.updatedAt`; `updatedBy` = `android` | `ios` | `web`.
5. `earn` varken `PERMISSION_DENIED` gelirse (saat farkı / yarış) bir kez `labelKeys` ve `state` olmadan tekrar denenir; sonuç "hak verilmedi" sayılır.

Fişten paylaşım: yalnızca `sharePrices == true` ve zincir biliniyorsa; her ürün için **ayrı** batch: `prices` (`source: 'receipt'`) + `priceClaims` + (`inBand` ise `priceIndex`). `labelKeys` ve `state` yazılmaz. Ürün adı `priceLabel ?: name`, fiyat `unitPrice ?: amount` (miktar > 1 ise birim fiyat); indirim ve depozito satırları paylaşılmaz; en çok 30 ürün; `observedAt` = fiş zamanı.

Fiş tarama hakkı: taramadan **önce** kalan > 0 mı bakılır (değilse "Tarama hakkın bitti" penceresi); OCR sonuç verdikten **sonra** harcanır: bu ayın `monthUsed < FREE` ise ücretsizden (`monthKey` bu ay; aynı ay +1, yeni ay 1), değilse `spent + 1`. `FREE_MONTHLY_SCANS` `null` ise sayaç yazılmaz. Giriş yapmamış kullanıcıda sayaç cihazda tutulur (yalnızca aylık ücretsiz). Harcama yazımı başarısız olursa tarama engellenmez.

### Gösterim

Ana sayfa kartı ve fiyat listesi `observedAt` değeri 90 günden eski fiyatları göstermez; bir üründe aynı para biriminde 3 ya da daha çok zincir varsa medyanın 0,5x–2x aralığı dışındaki fiyatlar elenir. Kart, kullanıcının son paylaştığı (en yeni `priceClaims` → `prices.productKey`) en çok 3 ürünün en ucuz zincirini gösterir; liste `productKey` ön ekiyle arar ve zincirleri ucuzdan pahalıya sıralar.

### Hesap silmede

`deletingAt` yazıldıktan sonra `priceClaims` listesindeki her `prices/{id}` silinir (hatalar yutulur; kurallar sahiplik kaydı dururken izin verir), ardından `priceClaims`, `labelKeys` ve `scanCredits` silinir. `priceIndex` kişisel veri içermediği için kalır; sonraki paylaşımlar onu günceller.

## Hesap silme

Uygulama mağazaları uygulama içinden hesap silmeyi zorunlu tutar. Her istemci aynı sırayı izler:

1. Kullanıcı yeniden kimlik doğrular (Firebase son girişin yakın zamanda olmasını ister).
2. `users/{uid}` belgesine `deletingAt: serverTimestamp()` yazılır. Kurallar varsayılan hesabı, `budget/current`, `settings/preferences` ve fiyat kayıtlarını (`priceClaims`, `labelKeys`, `scanCredits`) ancak bundan sonra sildirir.
3. Kullanıcının paylaştığı fiyatlar silinir: `priceClaims` listesindeki her `prices/{id}` (hatalar yutulur).
4. Bütün alt koleksiyonlar (`transactions`, `categories`, `subcategories`, `budget`, `savingsContributions`, `settings`, `accounts`, `assets`, `assetTrades`, `priceClaims`, `labelKeys`, `scanCredits`, `autoRecordDismissals`) 400'lük toplu silmelerle silinir.
5. `users/{uid}` silinir, ardından Firebase Auth kullanıcısı silinir ve cihazdaki yerel veri temizlenir.

Yarıda kesilirse aynı adımlar baştan çalıştırılabilir.

## Ana para birimi değişimi

Ana para birimi değişince limitler, birikim hedefi/mevcut tutar ve katkılar yeni para birimine çevrilir. Yarım kalmasın diye bu değişiklik **tek bir toplu yazımla** (`writeBatch`) yapılır: `settings/preferences.mainCurrency` + `budget/current` + bütün `savingsContributions`. İşlemler de kalıcı olarak çevrilecekse onlar da aynı ya da ardışık toplu yazımlara girer (bir toplu yazım en fazla 500 işlem içerir).

## Android'deki mevcut verinin ilk yüklenmesi

1. Kullanıcı yeni sürümle giriş yapar. `users/{uid}.cloudMigratedAt` yoksa yükleme başlar.
2. Room'daki bütün işlemler, özel kategoriler ve alt kategoriler; SharedPreferences'taki limitler, birikim ve katkılar; DataStore'daki ortak ayarlar 500'lük toplu yazımlarla Firestore'a yüklenir. Kimlikler aynı kaldığı için yarıda kesilip tekrar başlarsa çoğalma olmaz.
3. Bitince `cloudMigratedAt` yazılır. Bundan sonra uygulama Firestore'u dinler.
4. `cloudMigratedAt` zaten varsa (örneğin kullanıcı ikinci bir telefona giriş yaptıysa) yükleme yapılmaz, veriler buluttan iner.

## Eski web verisi

Eski `index.html` işlemleri farklı bir biçimde (`category` etiketi, `date` metni) yazıyordu. Bu kurallar yayına alındığında o biçimdeki yazımlar reddedilir. Bu yüzden kurallar **yeni web sürümüyle (Vite + React) birlikte** yayına alınmalıdır. Varsa eski biçimdeki kayıtlar yeni web sürümünde bir kez dönüştürülür.

## Kuralları test etmek ve yayına almak

```bash
cd tests/firestore-rules
npm install
npm test          # Firestore emülatörünü açar, kural testlerini çalıştırır (Java gerekir)
```

Yayına alma: `npx firebase deploy --only firestore:rules`. Kurallar eski istemcileri bozmaz (yalnızca yeni alan ve koleksiyonlara izin verir), bu yüzden telefon sürümlerinden önce yayına alınabilir.
