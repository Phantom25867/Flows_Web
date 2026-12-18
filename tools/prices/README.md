# Zincir sitelerinden fiyat toplayıcı (ŞOK)

ŞOK Market'in kendi sitesindeki (www.sokmarket.com.tr) **Market** kategorisini sayfa sayfa okur,
her ürünün adını, markasını, satış fiyatını ve indirimden önceki fiyatını çıkarır ve Flows'un ortak
fiyat listesine (`prices` + `priceIndex`, bkz. `docs/veri-modeli.md` → "Ortak market fiyatları")
yazar. Gıda dışı "Ekstra" bölümü toplanmaz.

## Neden yalnız ŞOK

18 Aralık 2026'da okunan kullanım şartlarına göre Migros, A101, BİM ve CarrefourSA fiyatları
kopyalamayı ya da otomatik toplamayı yasaklıyor. ŞOK'un kullanım koşullarında böyle bir hüküm yok,
robots.txt de yalnız `/arama` yolunu kapatıyor. Bu, izin anlamına gelmez: büyük bir kısmı
kopyalanan bir veri tabanı için FSEK Ek md. 8 (veri tabanı hakkı) riski sürer. ŞOK itiraz ederse
ya da şartlarını değiştirirse toplayıcı kapatılır.

## Nezaket kuralları

- Her çalıştırmada önce robots.txt okunur; kapalı bir adres istenmez.
- Tek bağlantı, istekler arasında en az 3 saniye (`--delay-ms` ile artırılabilir, azaltılamaz).
- Açık User-Agent: `FlowsFiyatBot/0.1`; `COLLECTOR_CONTACT` ortam değişkeni verilirse yanına eklenir.
- Günde bir tur yeter (Aralık 2026'da 161 sayfa, 3.210 ürün).
- Site 403, 429 ya da 5xx döner, başka adrese yönlendirir ya da bot denetimi gösterirse toplayıcı
  **durur**. Engeli aşmaya çalışmaz, yeniden denemez.

## Çalıştırma

Node 22.18 ya da üstü gerekir (TypeScript dosyası doğrudan çalışır).

```sh
# Deneme: Firestore'a yazmaz, ürünleri out/sok-YYYY-MM-DD.jsonl dosyasına yazar
node tools/prices/run-sok.ts

# Yalnız ilk 3 sayfa
node tools/prices/run-sok.ts --pages 3
```

Firestore'a yazmak için (yalnız Gökhan'ın onayıyla):

```sh
npm ci --prefix tools/prices
export GOOGLE_APPLICATION_CREDENTIALS=/yol/servis-hesabi.json   # flowsbudget projesinin servis hesabı
node tools/prices/run-sok.ts --write

# Ya da siteye yeniden gitmeden, bir denemenin dosyasından
node tools/prices/run-sok.ts --write --from out/sok-2026-12-18.jsonl
```

Ağ vekil sunucusu arkasında Node'un `fetch`'i vekili okumaz; `NODE_USE_ENV_PROXY=1` ekleyin.

## Firestore'a ne yazılır

Her ürün için, **fiyat değiştiyse ya da son rapor 7 günden eskiyse**:

- `prices/{id}`: `chain: "sok"`, `storeName: null`, `city: null` (site fiyatı ülke geneli sayılır),
  `source: "site"`, `observedAt` çalıştırma anı, `tokens = priceTokens(ad, null, observedAt)`.
- `priceIndex/sok__{productKey}`: aynı değerler, `lastReportId`, `lastAt` sunucu zamanı, `count` +1.

Fiyatı değişmeyen ürün için yazım yapılmaz; böylece günde yaklaşık 3.200 ürün yerine yalnız
değişenler yazılır. Stokta olmayan ürünler ve aynı ürün anahtarına düşen ikinci kayıt atlanır.
Yazım Admin SDK ile yapılır, güvenlik kurallarından geçmez; istemciler `source: "site"` yazamaz.

## Günlük çalıştırma (GitHub Actions)

`.github/workflows/prices-sok.yml` her gün 04:00 UTC'de (07:00 TR) çalışır ve `--write` ile
yazar. Elle de çalıştırılabilir: Actions > ŞOK fiyat toplayıcı > Run workflow
(`write` kapalıysa yalnız deneme; `pages` ile sayfa sayısı sınırlanır).

Gereken tek gizli değişken `FIREBASE_SERVICE_ACCOUNT`: `flowsbudget` projesinde yalnız
**Cloud Datastore User** rolü olan ayrı bir servis hesabının JSON anahtarı. Depo >
Settings > Secrets and variables > Actions > New repository secret ile eklenir.
İsteğe bağlı `COLLECTOR_CONTACT` (aynı sayfanın Variables sekmesinde) User-Agent'a iletişim
bilgisi ekler.

Çıktı dosyası her çalıştırmada `sok-fiyatlari` adıyla 14 gün saklanır. Durdurmak için
Actions > ŞOK fiyat toplayıcı > ... > Disable workflow.

## Bilinen sınırlar

- Ürün anahtarı ŞOK'un uzun adından üretilir ("Mis Pastörize Doğal İçme Sütü 1 L" →
  `mis-pastorize-dogal-icme-sutu-1-l`); fişteki kısa adla ("MIS SUT 1L" → `mis-sut-1-l`) aynı
  anahtara düşmez. Ürün araması kelime eşleşmesiyle ikisini de bulur; ana sayfa kartında ayrı
  satır olarak görünürler.
- Sitedeki fiyat adres seçilmeden gösterilen fiyattır; mağazaya göre değişebilir.
- Sayfa yapısı Next.js'in gömülü verisine (`initialSearchResult`) dayanır. Site değişirse
  toplayıcı "ürün verisi bulunamadı" diyerek durur; sessizce yanlış veri yazmaz.
