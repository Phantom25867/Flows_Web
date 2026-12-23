import { uiLocale } from '../i18n'

// Ülkeler (Android: AppCountry). country alanı dil etiketidir (tr-TR); sayı biçimini belirler.
export const COUNTRIES: { tag: string; name: string; currency: string }[] = [
  { tag: 'tr-TR', name: 'Türkiye', currency: 'TRY' },
  { tag: 'en-US', name: 'Amerika Birleşik Devletleri', currency: 'USD' },
  { tag: 'en-GB', name: 'İngiltere', currency: 'GBP' },
  { tag: 'en-IE', name: 'İrlanda', currency: 'EUR' },
  { tag: 'en-CA', name: 'Kanada', currency: 'CAD' },
  { tag: 'en-AU', name: 'Avustralya', currency: 'AUD' },
  { tag: 'en-NZ', name: 'Yeni Zelanda', currency: 'NZD' },
  { tag: 'de-DE', name: 'Almanya', currency: 'EUR' },
  { tag: 'de-AT', name: 'Avusturya', currency: 'EUR' },
  { tag: 'de-CH', name: 'İsviçre', currency: 'CHF' },
  { tag: 'fr-FR', name: 'Fransa', currency: 'EUR' },
  { tag: 'fr-BE', name: 'Belçika', currency: 'EUR' },
  { tag: 'nl-NL', name: 'Hollanda', currency: 'EUR' },
  { tag: 'it-IT', name: 'İtalya', currency: 'EUR' },
  { tag: 'es-ES', name: 'İspanya', currency: 'EUR' },
  { tag: 'pt-PT', name: 'Portekiz', currency: 'EUR' },
  { tag: 'pt-BR', name: 'Brezilya', currency: 'BRL' },
  { tag: 'es-MX', name: 'Meksika', currency: 'MXN' },
  { tag: 'pl-PL', name: 'Polonya', currency: 'PLN' },
  { tag: 'cs-CZ', name: 'Çekya', currency: 'CZK' },
  { tag: 'hu-HU', name: 'Macaristan', currency: 'HUF' },
  { tag: 'ro-RO', name: 'Romanya', currency: 'RON' },
  { tag: 'el-GR', name: 'Yunanistan', currency: 'EUR' },
  { tag: 'sv-SE', name: 'İsveç', currency: 'SEK' },
  { tag: 'nb-NO', name: 'Norveç', currency: 'NOK' },
  { tag: 'da-DK', name: 'Danimarka', currency: 'DKK' },
  { tag: 'fi-FI', name: 'Finlandiya', currency: 'EUR' },
  { tag: 'ja-JP', name: 'Japonya', currency: 'JPY' },
  { tag: 'ko-KR', name: 'Güney Kore', currency: 'KRW' },
  { tag: 'zh-CN', name: 'Çin', currency: 'CNY' },
  { tag: 'zh-HK', name: 'Hong Kong', currency: 'HKD' },
  { tag: 'zh-TW', name: 'Tayvan', currency: 'TWD' },
  { tag: 'en-SG', name: 'Singapur', currency: 'SGD' },
  { tag: 'en-IN', name: 'Hindistan', currency: 'INR' },
  { tag: 'en-ZA', name: 'Güney Afrika', currency: 'ZAR' },
  { tag: 'az-AZ', name: 'Azerbaycan', currency: 'AZN' },
  // Aralık 2026'da eklenenler (Android AppCountry ile aynı sıra). Bulgaristan 1 Ocak 2026'da avroya geçti;
  // BAE, Suudi Arabistan ve İsrail'de tutarlar Latin rakamlarıyla kalsın diye İngilizce yerel ayar kullanılır.
  { tag: 'fr-LU', name: 'Lüksemburg', currency: 'EUR' },
  { tag: 'sk-SK', name: 'Slovakya', currency: 'EUR' },
  { tag: 'sl-SI', name: 'Slovenya', currency: 'EUR' },
  { tag: 'hr-HR', name: 'Hırvatistan', currency: 'EUR' },
  { tag: 'et-EE', name: 'Estonya', currency: 'EUR' },
  { tag: 'lv-LV', name: 'Letonya', currency: 'EUR' },
  { tag: 'lt-LT', name: 'Litvanya', currency: 'EUR' },
  { tag: 'el-CY', name: 'Kıbrıs', currency: 'EUR' },
  { tag: 'en-MT', name: 'Malta', currency: 'EUR' },
  { tag: 'bg-BG', name: 'Bulgaristan', currency: 'EUR' },
  { tag: 'es-AR', name: 'Arjantin', currency: 'ARS' },
  { tag: 'es-CL', name: 'Şili', currency: 'CLP' },
  { tag: 'es-CO', name: 'Kolombiya', currency: 'COP' },
  { tag: 'es-PE', name: 'Peru', currency: 'PEN' },
  { tag: 'en-AE', name: 'Birleşik Arap Emirlikleri', currency: 'AED' },
  { tag: 'en-SA', name: 'Suudi Arabistan', currency: 'SAR' },
  { tag: 'en-IL', name: 'İsrail', currency: 'ILS' },
  { tag: 'th-TH', name: 'Tayland', currency: 'THB' },
  { tag: 'ms-MY', name: 'Malezya', currency: 'MYR' },
  { tag: 'id-ID', name: 'Endonezya', currency: 'IDR' },
  { tag: 'en-PH', name: 'Filipinler', currency: 'PHP' },
  { tag: 'zh-MO', name: 'Makao', currency: 'MOP' },
  { tag: 'kk-KZ', name: 'Kazakistan', currency: 'KZT' },
  { tag: 'uk-UA', name: 'Ukrayna', currency: 'UAH' },
  { tag: 'ka-GE', name: 'Gürcistan', currency: 'GEL' },
]

/** Ülke adı arayüz dilinde (Android: Locale.getDisplayCountry). */
export function countryName(tag: string): string {
  const region = tag.split('-')[1] ?? tag
  try {
    return new Intl.DisplayNames([uiLocale()], { type: 'region' }).of(region) ?? region
  } catch {
    return COUNTRIES.find((c) => c.tag === tag)?.name ?? region
  }
}

const regionOf = (tag: string): string | undefined => {
  try {
    const loc = new Intl.Locale(tag)
    return loc.region ?? loc.maximize().region
  } catch {
    return undefined
  }
}

/**
 * Tarayıcı dillerine uyan ülke (Android AppCountry.deviceDefault gibi bölgeye bakar):
 * "pt-BR" ve bölgesiz "pt" → Brezilya, "pl" → Polonya, "en-GB" → İngiltere, "en" → ABD, "tr" → Türkiye.
 * Hiçbiri desteklenmiyorsa Android'deki gibi ABD.
 */
export function countryForLanguages(languages: readonly string[]): { tag: string; currency: string } {
  for (const lang of languages) {
    const exact = COUNTRIES.find((c) => c.tag.toLowerCase() === lang.toLowerCase())
    if (exact) return exact
    const region = regionOf(lang)
    const byRegion = region && COUNTRIES.find((c) => c.tag.endsWith(`-${region.toUpperCase()}`))
    if (byRegion) return byRegion
  }
  return COUNTRIES.find((c) => c.tag === 'en-US')!
}
