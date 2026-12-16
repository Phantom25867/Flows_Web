import { uiLocale } from '../i18n'

// Para birimleri ve döviz çevirisi. Android: data/currency/CurrencyModels.kt + ExchangeRateRepository.kt

export interface Currency {
  code: string
  symbol: string
  name: string
  fractionDigits: number
}

const c = (code: string, symbol: string, name: string, fractionDigits = 2): Currency => ({ code, symbol, name, fractionDigits })

export const CURRENCIES: Currency[] = [
  c('TRY', '₺', 'Türk Lirası'),
  c('USD', '$', 'Amerikan Doları'),
  c('EUR', '€', 'Euro'),
  c('GBP', '£', 'İngiliz Sterlini'),
  c('JPY', '¥', 'Japon Yeni', 0),
  c('KRW', '₩', 'Güney Kore Wonu', 0),
  c('CHF', 'CHF', 'İsviçre Frangı'),
  c('CAD', 'C$', 'Kanada Doları'),
  c('AUD', 'A$', 'Avustralya Doları'),
  c('NZD', 'NZ$', 'Yeni Zelanda Doları'),
  c('BRL', 'R$', 'Brezilya Reali'),
  c('MXN', 'MX$', 'Meksika Pesosu'),
  c('PLN', 'zł', 'Polonya Zlotisi'),
  c('CZK', 'Kč', 'Çek Korunası'),
  c('HUF', 'Ft', 'Macar Forinti'),
  c('RON', 'lei', 'Rumen Leyi'),
  c('SEK', 'SEK', 'İsveç Kronu'),
  c('NOK', 'NOK', 'Norveç Kronu'),
  c('DKK', 'DKK', 'Danimarka Kronu'),
  c('INR', '₹', 'Hindistan Rupisi'),
  c('CNY', 'CN¥', 'Çin Yuanı'),
  c('HKD', 'HK$', 'Hong Kong Doları'),
  c('TWD', 'NT$', 'Yeni Tayvan Doları'),
  c('SGD', 'S$', 'Singapur Doları'),
  c('ZAR', 'R', 'Güney Afrika Randı'),
  c('AZN', '₼', 'Azerbaycan Manatı'),
]

export function currencyOf(code: string): Currency {
  return CURRENCIES.find((x) => x.code === code.toUpperCase()) ?? c(code.toUpperCase(), code.toUpperCase(), code.toUpperCase())
}

export interface Rates {
  base: string
  rates: Record<string, number>
  updatedAt: number
}

/** Çapraz kurla çevirir (taban üzerinden). Kur yoksa null. */
export function convert(amount: number, from: string, to: string, rates: Rates | null): number | null {
  if (from.toUpperCase() === to.toUpperCase()) return amount
  if (!rates) return null
  const rateOf = (code: string) =>
    code.toUpperCase() === rates.base ? 1 : rates.rates[code.toUpperCase()]
  const f = rateOf(from)
  const t = rateOf(to)
  if (!f || !t || !Number.isFinite(f) || !Number.isFinite(t)) return null
  return (amount / f) * t
}

// Uygulamayla aynı kaynak: open.er-api.com (anahtarsız; atıf "ExchangeRate-API").
const ENDPOINT = 'https://open.er-api.com/v6/latest/USD'
const CACHE_KEY = 'flows_rates_v1'
const MAX_AGE = 12 * 3_600_000

export function loadCachedRates(): Rates | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as Rates) : null
  } catch {
    return null
  }
}

/** Kurlar 12 saatten eskiyse internetten yeniler; başarısızsa önbellekteki kalır. */
export async function refreshRates(current: Rates | null): Promise<Rates | null> {
  if (current && Date.now() - current.updatedAt < MAX_AGE) return current
  try {
    const res = await fetch(ENDPOINT)
    if (!res.ok) return current
    const json = (await res.json()) as { result?: string; base_code?: string; rates?: Record<string, number> }
    if (json.result !== 'success' || !json.rates) return current
    const rates: Rates = { base: json.base_code ?? 'USD', rates: json.rates, updatedAt: Date.now() }
    localStorage.setItem(CACHE_KEY, JSON.stringify(rates))
    return rates
  } catch {
    return current
  }
}

/** Para biriminin adı arayüz dilinde (Android: java.util.Currency.getDisplayName). */
export function currencyName(code: string): string {
  try {
    const name = new Intl.DisplayNames([uiLocale()], { type: 'currency' }).of(code) ?? code
    return name.charAt(0).toLocaleUpperCase(uiLocale()) + name.slice(1)
  } catch {
    return currencyOf(code).name
  }
}
