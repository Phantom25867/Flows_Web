# Web çevirileri (13 dil: Çince zh-Hans/zh-Hant ve Felemenkçe nl dahil)

Web, Android ve iOS ile **aynı çeviri anahtarlarını** kullanır; böylece üç uygulamada aynı metinler görünür.

- `tools/i18n/<dil>.tsv`: Android'deki `Flows_Android/tools/i18n/<dil>.tsv` dosyalarının birebir kopyası. Elle düzenleme;
  Android'de değişince buraya kopyala.
- `tools/i18n/web/<dil>.tsv`: yalnızca web'de gereken metinler. Anahtarlar `web_` önekiyle başlar (iOS'taki `ios_` gibi).
  Yeni bir metin önce Android/iOS'ta varsa onun anahtarı kullanılır.
- `npm run i18n`: ikisini birleştirip `src/i18n/locales/<dil>.json` dosyalarını yazar. Eksik/fazla anahtar ve
  `%1$s` belirteç uyuşmazlığında hata verir. CI `npm run i18n -- --check` ile json'ların güncel olduğunu denetler.

Kodda `t('anahtar', ...)` ve çoğul için `tp('anahtar', sayı, ...)` (`src/i18n`). Yerleşik kategorilerin adı kimlikleriyle
aynı anahtardadır (`t('exp_dining')`). Dil seçimi Ayarlar → Bu cihaz → Uygulama Dili'ndedir; cihaza özeldir (localStorage),
seçilmezse tarayıcı dili, desteklenmiyorsa İngilizce kullanılır. Tarihler arayüz dilinde, tutarlar ülkenin sayı biçimindedir.
