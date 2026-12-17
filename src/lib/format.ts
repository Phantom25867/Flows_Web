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

/**
 * Düzenleme alanına yazılacak tutar: ülkenin binlik ve ondalık ayırıcısıyla, gereksiz sıfırlar atılmış
 * ("60.000", "1.250,5" / "1,250.5"). Eskiden binlik ayırıcı atılıyordu ve "60.000,00" girilen tutar
 * düzenlemede "60000" görünüyordu. [fractionDigits] verilirse ondalık o sayıda sabitlenir.
 */
export function amountInput(value: number, locale: string, fractionDigits?: number): string {
  const digits =
    fractionDigits === undefined
      ? { minimumFractionDigits: 0, maximumFractionDigits: 2 }
      : { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }
  const safe = Number.isFinite(value) ? value : 0
  try {
    return new Intl.NumberFormat(locale || 'tr-TR', { useGrouping: true, ...digits }).format(safe)
  } catch {
    return String(safe).replace('.', decimalSeparator(locale))
  }
}

/** İşlem tutarı alanı: binlik ayırıcılı ve para biriminin ondalığıyla ("60.000,00"; JPY "60.000"). */
export function moneyInput(value: number, locale: string, currency: string): string {
  return amountInput(value, locale, currencyOf(currency).fractionDigits)
}

/** Tutarı para biriminin ondalık basamağına yuvarlar (JPY/KRW tam sayı, diğerleri 2 basamak). */
export function roundToCurrency(value: number, currency: string): number {
  const d = currencyOf(currency).fractionDigits
  // Ondalık kaydırma metinle yapılır: 1234.565 * 100 ikilik sistemde 123456.4999… çıkıp aşağı yuvarlanırdı.
  const shifted = Number(`${value}e${d}`)
  const rounded = Number.isFinite(shifted) ? Math.round(shifted) : Math.round(value * 10 ** d)
  return Number(`${rounded}e-${d}`)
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

/**
 * CSV ayraçları ülkenin sayı biçimine göre (Android CsvFormat ile aynı): ondalığı virgül olan
 * ülkelerde ";" ve ",", nokta olanlarda "," ve ".". Eskiden her ülkede ";" ve virgül yazılıyordu;
 * ABD/İngiltere Excel'inde tutarlar metin sayılıyordu.
 */
export function csvFormat(locale: string): { delimiter: string; decimal: string } {
  return decimalSeparator(locale) === ',' ? { delimiter: ';', decimal: ',' } : { delimiter: ',', decimal: '.' }
}

/** CSV tutarı: iki ondalıklı, binlik ayırıcısız, bilimsel gösterimsiz ("1234,50"). */
export function csvAmount(value: number, decimal: string): string {
  return (Number.isFinite(value) ? value : 0).toFixed(2).replace('.', decimal)
}
