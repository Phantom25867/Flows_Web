// Web arayüz dili. Metinler tools/i18n/*.tsv'den üretilen locales/<dil>.json dosyalarındadır
// (Android ve iOS ile aynı anahtarlar; web'e özgü olanlar `web_` önekli).
// Dil seçimi Android'deki gibi cihaza özeldir (localStorage). Değişince sayfa yeniden yüklenir;
// böylece modül düzeyindeki metinler (menü, kategori adları) de yeni dille kurulur.
import { format, pluralKey } from './format'

export const LANGUAGES = ['en', 'tr', 'de', 'fr', 'es', 'pt', 'it', 'pl', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'nl'] as const
export type Language = (typeof LANGUAGES)[number]

const STORAGE_KEY = 'flows_language'
/** Dil kodu → Intl için yerel ayar (Portekizce Brezilya için yazıldı). */
const LOCALE_TAG: Record<Language, string> = {
  en: 'en', tr: 'tr', de: 'de', fr: 'fr', es: 'es', pt: 'pt-BR', it: 'it', pl: 'pl', ja: 'ja', ko: 'ko',
  'zh-Hans': 'zh-Hans', 'zh-Hant': 'zh-Hant', nl: 'nl',
}

const loaders = import.meta.glob<{ default: Record<string, string> }>('./locales/*.json')

let lang: Language = 'en'
let dict: Record<string, string> = {}

const isLanguage = (v: string | null): v is Language => !!v && (LANGUAGES as readonly string[]).includes(v)

/** Tarayıcı dillerinden desteklenen ilkini seçer; yoksa İngilizce (Android: values/ varsayılanı). */
export function deviceLanguage(): Language {
  const list = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const tag of list) {
    const chinese = chineseVariant(tag)
    if (chinese) return chinese
    const code = tag?.toLowerCase().split('-')[0] ?? ''
    if (isLanguage(code)) return code
  }
  return 'en'
}

/** Çince etiketin yazı sistemi (Android AppLanguage.fromTag): Hant ya da TW/HK/MO geleneksel, diğerleri basitleştirilmiş. */
export function chineseVariant(tag: string | undefined): Language | null {
  const parts = tag?.toLowerCase().split(/[-_]/) ?? []
  if (parts[0] !== 'zh') return null
  if (parts.includes('hant')) return 'zh-Hant'
  if (parts.includes('hans')) return 'zh-Hans'
  return parts.some((p) => p === 'tw' || p === 'hk' || p === 'mo') ? 'zh-Hant' : 'zh-Hans'
}

/** Kayıtlı seçim: bir dil kodu ya da null (cihaz dili). */
export function languageSetting(): Language | null {
  const v = localStorage.getItem(STORAGE_KEY)
  return isLanguage(v) ? v : null
}

export function setLanguageSetting(v: Language | null) {
  if (v) localStorage.setItem(STORAGE_KEY, v)
  else localStorage.removeItem(STORAGE_KEY)
  location.reload()
}

export async function initI18n(): Promise<void> {
  lang = languageSetting() ?? deviceLanguage()
  dict = (await loaders[`./locales/${lang}.json`]()).default
  document.documentElement.lang = LOCALE_TAG[lang]
}

/** Test ve araçlar için: sözlüğü doğrudan kurar. */
export function setDictionary(language: Language, d: Record<string, string>) {
  lang = language
  dict = d
}

export const currentLanguage = (): Language => lang
export const uiLocale = (): string => LOCALE_TAG[lang]

/** Dilin kendi dilindeki adı (Android: Locale.getDisplayName). */
export function languageName(code: Language): string {
  const tag = LOCALE_TAG[code]
  const name = new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? code
  return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1)
}

/** Metni döndürür; %1$s / %1$d belirteçleri sırayla args ile doldurulur. */
export function t(key: string, ...args: (string | number)[]): string {
  const text = dict[key]
  if (text === undefined) {
    if (import.meta.env.DEV) console.warn(`i18n: eksik anahtar ${key}`)
    return key
  }
  return format(text, args)
}

/** Çoğul metin (Android: txtPlural). Sayı ayrıca belirteç olarak verilmelidir. */
export function tp(key: string, count: number, ...args: (string | number)[]): string {
  return format(dict[pluralKey(dict, key, count, uiLocale())] ?? key, args)
}

/** Anahtar sözlükte var mı (yerleşik kategori adı gibi kimlikten türeyen anahtarlar için). */
export const hasKey = (key: string): boolean => key in dict

/** Yüzde (0..100) arayüz dilinin biçimiyle: "%40", "40 %", "40%". Android: formatPercent. */
export function formatPercent(value: number): string {
  return new Intl.NumberFormat(uiLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(value / 100)
}

/** Kısa gün + ay: "14 Ara", "Dec 14". */
export function formatDayMonth(millis: number): string {
  return new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(millis)
}

/** Kısa ay adı: "Ara", "Dec". */
export function formatShortMonth(year: number, month: number): string {
  return new Intl.DateTimeFormat(uiLocale(), { month: 'short' }).format(new Date(year, month, 1))
}

/** İlk harfi büyütür (ör. "yarın" → "Yarın"). */
export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(uiLocale()) + text.slice(1)
}

/** Haftanın günü adı; day Android/Calendar düzeninde: 1 = Pazar … 7 = Cumartesi. */
export function weekdayName(day: number): string {
  // 2023-01-01 bir pazardı.
  return new Intl.DateTimeFormat(uiLocale(), { weekday: 'long' }).format(new Date(2023, 0, day))
}
