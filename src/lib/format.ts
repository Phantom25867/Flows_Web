import { uiLocale } from '../i18n'
import { currencyOf } from './currency'

/** Tutarı seçilen ülkenin sayı biçimi ve para birimiyle gösterir. */
export function formatMoney(amount: number, currency: string, locale: string, hidden = false): string {
  if (hidden) return '•••••'
  const cur = currencyOf(currency)
  const n = new Intl.NumberFormat(locale || 'tr-TR', {
    minimumFractionDigits: cur.fractionDigits,
    maximumFractionDigits: cur.fractionDigits,
  }).format(amount)
  return `${cur.symbol}${n}`
}

/** Tarih arayüz dilinde yazılır (Android: formatLocalized, Strings.locale); tutarlar ise ülkenin biçimindedir. */
export function formatDate(millis: number): string {
  return new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(millis)
}

/** <input type="date"> için yerel tarih (YYYY-MM-DD). */
export function toDateInput(millis: number): string {
  const d = new Date(millis)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Tarih girişini, mevcut saat korunarak zamana çevirir. */
export function fromDateInput(value: string, keepTimeOf: number): number {
  const [y, m, d] = value.split('-').map(Number)
  const t = new Date(keepTimeOf)
  return new Date(y, m - 1, d, t.getHours(), t.getMinutes(), t.getSeconds()).getTime()
}

/** "1.250,50", "1250.5", "12,5" gibi girişleri sayıya çevirir; geçersizse NaN. */
export function parseAmount(text: string): number {
  const cleaned = text
    .replace(/[\s₺$€£]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.')
  return cleaned ? Number(cleaned) : NaN
}
