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
- Çakışma politikası: **belge bazında son yazan kazanır.** Aynı işlem iki cihazda aynı anda düzenlenirse sonraki kayıt geçerli olur.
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

Aynı `source` + `symbol` + `currencyCode` için tek varlık olmalıdır. İki cihaz aynı varlığı farklı kimlikle eklerse telefon ikincisini yerelde atlar.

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

## Hesap silme

Uygulama mağazaları uygulama içinden hesap silmeyi zorunlu tutar. Her istemci aynı sırayı izler:

1. Kullanıcı yeniden kimlik doğrular (Firebase son girişin yakın zamanda olmasını ister).
2. `users/{uid}` belgesine `deletingAt: serverTimestamp()` yazılır. Kurallar varsayılan hesabı, `budget/current` ve `settings/preferences` belgelerini ancak bundan sonra sildirir.
3. Bütün alt koleksiyonlar (`transactions`, `categories`, `subcategories`, `budget`, `savingsContributions`, `settings`, `accounts`, `assets`, `assetTrades`) 400'lük toplu silmelerle silinir.
4. `users/{uid}` silinir, ardından Firebase Auth kullanıcısı silinir ve cihazdaki yerel veri temizlenir.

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
