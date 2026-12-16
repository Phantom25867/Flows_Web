import { uiLocale } from '../i18n'
import { currencyOf } from './currency'

/**
 * Tutarı seçilen ülkenin sayı biçimi ve para birimiyle gösterir. Sembolün yeri ve boşluğu
 * ülkenin kuralına göredir (Android formatCurrency ile aynı): "₺1.234,56", "R$ 1.234,56",
 * "1 234,56 zł", "£1,234.56", "$1,234.56". Sembol uygulamanın kendi sembolüdür.
 */
export function formatMoney(amount: number, currency: string, locale: string, hidden = false): string {
  if (hidden) return '•••••'
  const cur = currencyOf(currency)
  const loc = locale || 'tr-TR'
  const digits = { minimumFractionDigits: cur.fractionDigits, maximumFractionDigits: cur.fractionDigits }
  try {
    return new Intl.NumberFormat(loc, {
      style: 'currency',
      currency: cur.code,
      currencyDisplay: 'narrowSymbol',
      // Android gibi 4 basamaklı tutarlarda da binlik ayırıcı ("1 234,56 zł").
      useGrouping: true,
      ...digits,
    })
      .formatToParts(amount)
      .map((p) => (p.type === 'currency' ? cur.symbol : p.value))
      .join('')
  } catch {
    // Intl'in tanımadığı bir kod: sembol başta, yalnızca sayı biçimi ülkeden.
    return `${cur.symbol}${new Intl.NumberFormat(loc, digits).format(amount)}`
  }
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

/** Ülkenin ondalık ayırıcısı: tr-TR, pt-BR, pl-PL "," · en-US, en-GB ".". */
export function decimalSeparator(locale: string): string {
  try {
    return new Intl.NumberFormat(locale || 'tr-TR').formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? ','
  } catch {
    return ','
  }
}

/** Düzenleme alanına yazılacak tutar: binlik ayırıcısız, ülkenin ondalık ayırıcısıyla ("1250,5" / "1250.5"). */
export function amountInput(value: number, locale: string): string {
  return String(value).replace('.', decimalSeparator(locale))
}

/**
 * Tutar girişini sayıya çevirir; geçersizse NaN. Android parseMoneyInput ile aynı kural:
 * - Boşluklar (NBSP ve dar NBSP dahil), kesme işareti ve baştaki/sondaki para sembolü atılır ("R$ 1.234,56", "1 234,56 zł").
 * - İki ayırıcı birlikteyse sondaki ondalıktır ("1.234,56", "1,234.56").
 * - Aynı ayırıcı birden çok kez geçiyorsa binliktir ("1.234.567", "1,234,567").
 * - Tek ayırıcı bir kez geçiyorsa: ülkenin ondalık ayırıcısıysa ondalıktır; değilse ve ardından tam 3 rakam,
 *   önünde 1–3 rakam varsa binliktir (Türkiye'de "1.500" → 1500, ABD'de "1,500" → 1500); aksi hâlde ondalıktır.
 */
export function parseAmount(text: string, locale = 'tr-TR'): number {
  const cleaned = text
    .replace(/[\s'’]/g, '')
    .replace(/^[^\d.,-]+/, '')
    .replace(/[^\d.,]+$/, '')
  if (!cleaned) return NaN
  const comma = cleaned.lastIndexOf(',')
  const dot = cleaned.lastIndexOf('.')
  let normalized = cleaned
  if (comma >= 0 && dot >= 0) {
    normalized = comma > dot ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned.replace(/,/g, '')
  } else if (comma >= 0 || dot >= 0) {
    const sep = comma >= 0 ? ',' : '.'
    const parts = cleaned.split(sep)
    const grouping =
      parts.length > 2 ||
      (sep !== decimalSeparator(locale) && /^\d{3}$/.test(parts[1]!) && /^[1-9]\d{0,2}$/.test(parts[0]!))
    normalized = grouping ? parts.join('') : parts.join('.')
  }
  return /^-?\d*\.?\d+$/.test(normalized) ? Number(normalized) : NaN
}
