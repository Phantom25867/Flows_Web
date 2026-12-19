// Yatırımlar: pozisyon hesabı, altın/gümüş kataloğu ve fiyat kaynakları (Android data/investments ile aynı kurallar).
import type { Asset, AssetSource, AssetTrade } from './model'

export interface Position {
  quantity: number
  averageCost: number
  realizedProfit: number
}

const EPSILON = 1e-9

/** Ortalama maliyet yöntemi: satış ortalamayı değiştirmez, kâr/zararı gerçekleştirir (Android Position.of). */
export function positionOf(trades: AssetTrade[]): Position {
  let quantity = 0
  let cost = 0
  let realized = 0
  for (const t of [...trades].sort((a, b) => a.timestamp - b.timestamp)) {
    if (!Number.isFinite(t.quantity) || t.quantity <= 0 || !Number.isFinite(t.unitPrice)) continue
    if (t.side === 'BUY') {
      quantity += t.quantity
      cost += t.quantity * t.unitPrice
      continue
    }
    const sold = Math.min(t.quantity, quantity)
    if (sold <= 0) continue
    const average = quantity > 0 ? cost / quantity : 0
    realized += sold * (t.unitPrice - average)
    quantity -= sold
    cost -= sold * average
    if (quantity < EPSILON) {
      quantity = 0
      cost = 0
    }
  }
  return { quantity, averageCost: quantity > 0 ? cost / quantity : 0, realizedProfit: realized }
}

export interface MetalProduct {
  id: string
  kind: 'GOLD' | 'SILVER'
  source: AssetSource
  code: string
  unit: 'GRAM' | 'OUNCE' | 'PIECE'
  /** Çeviri anahtarı (metal_gold_gram …). */
  nameKey: string
  /** Kaynak fiyatını ürün birimine çeviren çarpan (ons → gram). */
  factor: number
}

const GRAMS_PER_TROY_OUNCE = 31.1034768
const m = (id: string, kind: MetalProduct['kind'], source: AssetSource, code: string, unit: MetalProduct['unit'], nameKey: string, factor = 1): MetalProduct => ({
  id, kind, source, code, unit, nameKey, factor,
})

const TURKEY: MetalProduct[] = [
  m('tr_gram', 'GOLD', 'ALTINKAYNAK', 'GA', 'GRAM', 'metal_gold_gram'),
  m('tr_quarter', 'GOLD', 'ALTINKAYNAK', 'C', 'PIECE', 'metal_gold_quarter'),
  m('tr_half', 'GOLD', 'ALTINKAYNAK', 'Y', 'PIECE', 'metal_gold_half'),
  m('tr_full', 'GOLD', 'ALTINKAYNAK', 'T', 'PIECE', 'metal_gold_full'),
  m('tr_ata', 'GOLD', 'ALTINKAYNAK', 'PA', 'PIECE', 'metal_gold_ata'),
  m('tr_ata5', 'GOLD', 'ALTINKAYNAK', 'A5', 'PIECE', 'metal_gold_ata5'),
  m('tr_gremse', 'GOLD', 'ALTINKAYNAK', 'G', 'PIECE', 'metal_gold_gremse'),
  m('tr_22k', 'GOLD', 'ALTINKAYNAK', 'PB', 'GRAM', 'metal_gold_22k'),
  m('tr_18k', 'GOLD', 'ALTINKAYNAK', '18', 'GRAM', 'metal_gold_18k'),
  m('tr_14k', 'GOLD', 'ALTINKAYNAK', '14', 'GRAM', 'metal_gold_14k'),
  m('tr_silver_gram', 'SILVER', 'ALTINKAYNAK', 'AG_T', 'GRAM', 'metal_silver_gram'),
]
const GLOBAL: MetalProduct[] = [
  m('xau_gram', 'GOLD', 'GOLD_API', 'XAU', 'GRAM', 'metal_gold_gram', 1 / GRAMS_PER_TROY_OUNCE),
  m('xau_ounce', 'GOLD', 'GOLD_API', 'XAU', 'OUNCE', 'metal_gold_ounce'),
  m('xag_gram', 'SILVER', 'GOLD_API', 'XAG', 'GRAM', 'metal_silver_gram', 1 / GRAMS_PER_TROY_OUNCE),
  m('xag_ounce', 'SILVER', 'GOLD_API', 'XAG', 'OUNCE', 'metal_silver_ounce'),
]

/** Türkiye'de kuyumcu ürünleri ve ons; diğer ülkelerde ons fiyatından gram/ons (Android MetalCatalog.forCountry). */
export function metalsForCountry(country: string): MetalProduct[] {
  return country === 'tr-TR' ? [...TURKEY, ...GLOBAL.filter((p) => p.unit === 'OUNCE')] : GLOBAL
}

export const metalById = (id: string) => [...TURKEY, ...GLOBAL].find((p) => p.id === id)

/** Katalog ürünlerinde kaynak kodu ürün kimliğinden gelir; diğerlerinde sembolün kendisidir. */
export function priceKey(asset: Pick<Asset, 'source' | 'symbol'>): { source: AssetSource; symbol: string; factor: number } {
  const p = metalById(asset.symbol)
  return p ? { source: p.source, symbol: p.code, factor: p.factor } : { source: asset.source, symbol: asset.symbol, factor: 1 }
}

export interface Quote {
  price: number
  currency: string
  /** Kuyumcunun satış fiyatı (alım önerisi için), varsa. */
  ask?: number
  changePercent?: number
}

const quoteKey = (source: AssetSource, symbol: string, currency: string) =>
  source === 'GOLD_API' || source === 'COINGECKO' ? `${source}:${symbol}/${currency}` : `${source}:${symbol}`

export function quoteFor(quotes: Map<string, Quote>, asset: Asset, currency: string): Quote | undefined {
  const k = priceKey(asset)
  return quotes.get(quoteKey(k.source, k.symbol, currency))
}

/** "6.152" → 6152, "17.228,71" → 17228.71 (altinkaynak Türkçe sayı biçimi). */
export function parseTurkishNumber(raw: unknown): number | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined
  const n = Number(raw.trim().replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Varlıkların güncel fiyatlarını indirir. Tarayıcıdan erişilemeyen kaynaklar (CORS) sessizce atlanır;
 * dönen `failed` en az bir kaynağın alınamadığını söyler. İsteklerde kullanıcıya ait bilgi gitmez.
 */
export async function fetchQuotes(assets: Asset[], fallbackCurrency: string): Promise<{ quotes: Map<string, Quote>; failed: boolean }> {
  const quotes = new Map<string, Quote>()
  let failed = false
  const reqs = assets.map((a) => ({ ...priceKey(a), currency: a.currencyCode || fallbackCurrency }))
  const jobs: Promise<void>[] = []

  if (reqs.some((r) => r.source === 'ALTINKAYNAK')) {
    jobs.push(
      getJson('https://static.altinkaynak.com/public/Gold').then((data) => {
        for (const item of Array.isArray(data) ? data : []) {
          if (!isObj(item) || typeof item.Kod !== 'string') continue
          const bid = parseTurkishNumber(item.Alis)
          if (bid) quotes.set(`ALTINKAYNAK:${item.Kod.trim()}`, { price: bid, currency: item.Kod === 'XAUUSD' ? 'USD' : 'TRY', ask: parseTurkishNumber(item.Satis) })
        }
      }),
    )
  }
  for (const r of uniq(reqs.filter((x) => x.source === 'GOLD_API'), (x) => `${x.symbol}/${x.currency}`)) {
    jobs.push(
      getJson(`https://api.gold-api.com/price/${encodeURIComponent(r.symbol)}/${encodeURIComponent(r.currency)}`).then((d) => {
        if (isObj(d) && typeof d.price === 'number' && d.price > 0 && typeof d.currency === 'string') {
          quotes.set(quoteKey('GOLD_API', r.symbol, r.currency), { price: d.price, currency: d.currency.toUpperCase() })
        }
      }),
    )
  }
  const coins = reqs.filter((x) => x.source === 'COINGECKO')
  if (coins.length) {
    const ids = [...new Set(coins.map((c) => c.symbol))].join(',')
    const vs = [...new Set(coins.map((c) => c.currency.toLowerCase()))].join(',')
    jobs.push(
      getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=${encodeURIComponent(vs)}&include_24hr_change=true`).then((d) => {
        if (!isObj(d)) return
        for (const c of coins) {
          const row = d[c.symbol]
          const key = c.currency.toLowerCase()
          if (!isObj(row) || typeof row[key] !== 'number') continue
          const change = row[`${key}_24h_change`]
          quotes.set(quoteKey('COINGECKO', c.symbol, c.currency), { price: row[key] as number, currency: c.currency, changePercent: typeof change === 'number' ? change : undefined })
        }
      }),
    )
  }
  for (const r of uniq(reqs.filter((x) => x.source === 'YAHOO'), (x) => x.symbol)) {
    jobs.push(
      getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(r.symbol)}?range=1d&interval=1d`).then((d) => {
        const q = parseYahooChart(d)
        if (q) quotes.set(`YAHOO:${r.symbol}`, q)
      }),
    )
  }
  const results = await Promise.allSettled(jobs)
  failed = results.some((x) => x.status === 'rejected')
  return { quotes, failed }
}

function uniq<T>(list: T[], key: (x: T) => string): T[] {
  const seen = new Set<string>()
  return list.filter((x) => !seen.has(key(x)) && !!seen.add(key(x)))
}

/** Yahoo grafik yanıtı; Londra peni (GBp) ve Johannesburg sent (ZAc) ana birime çevrilir. */
export function parseYahooChart(d: unknown): Quote | undefined {
  const result = isObj(d) && isObj(d.chart) && Array.isArray(d.chart.result) ? d.chart.result[0] : undefined
  const meta = isObj(result) && isObj(result.meta) ? result.meta : undefined
  if (!meta || typeof meta.regularMarketPrice !== 'number' || !(meta.regularMarketPrice > 0) || typeof meta.currency !== 'string') return undefined
  const sub = meta.currency === 'GBp' || meta.currency === 'GBX' ? 'GBP' : meta.currency === 'ZAc' || meta.currency === 'ZAC' ? 'ZAR' : undefined
  const price = sub ? meta.regularMarketPrice / 100 : meta.regularMarketPrice
  const prev = typeof meta.chartPreviousClose === 'number' ? meta.chartPreviousClose : undefined
  return { price, currency: sub ?? meta.currency.toUpperCase(), changePercent: prev && prev > 0 ? ((meta.regularMarketPrice - prev) / prev) * 100 : undefined }
}

export interface SearchResult {
  symbol: string
  name: string
  exchange: string
}

/** CoinGecko kripto araması (tarayıcıdan erişilebilir). */
export async function searchCrypto(query: string): Promise<SearchResult[]> {
  const d = await getJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(query.trim())}`)
  const coins = isObj(d) && Array.isArray(d.coins) ? d.coins : []
  return coins
    .filter(isObj)
    .filter((c) => typeof c.id === 'string')
    .slice(0, 15)
    .map((c) => ({ symbol: c.id as string, name: typeof c.name === 'string' ? c.name : (c.id as string), exchange: typeof c.symbol === 'string' ? c.symbol.toUpperCase() : '' }))
}

/** Yahoo hisse araması; tarayıcı erişimi engellenirse hata fırlatır (çağıran elle sembol girmeyi önerir). */
export async function searchStocks(query: string): Promise<SearchResult[]> {
  const d = await getJson(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query.trim())}&quotesCount=15&newsCount=0`)
  const allowed = new Set(['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX'])
  const list = isObj(d) && Array.isArray(d.quotes) ? d.quotes : []
  return list
    .filter(isObj)
    .filter((q) => typeof q.symbol === 'string' && allowed.has(String(q.quoteType)))
    .map((q) => ({
      symbol: q.symbol as string,
      name: String(q.longname ?? q.shortname ?? q.symbol).trim(),
      exchange: String(q.exchDisp ?? q.exchange ?? ''),
    }))
}

/**
 * Aynı varlığın (kaynak + sembol + birim) iki cihazda ayrı kimlikle eklenmesi (Android/iOS `AssetDedup`
 * ile aynı kural): en erken `createdAt`, eşitse en küçük kimlik asıldır. Kopyalar listeden çıkar ve
 * alım/satımları asıla bağlanır; telefonlar buluttaki kopyayı aynı kuralla birleştirene kadar web aynı
 * varlığı iki satır göstermez. `aliases` kopya kimlik → asıl kimlik.
 */
export function canonicalAssets(assets: Asset[], trades: AssetTrade[]): { assets: Asset[]; trades: AssetTrade[]; aliases: Map<string, string> } {
  const groups = new Map<string, Asset[]>()
  for (const a of assets) {
    const key = `${a.source}\u0000${a.symbol}\u0000${a.currencyCode}`
    groups.set(key, [...(groups.get(key) ?? []), a])
  }
  const aliases = new Map<string, string>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const canonical = group.reduce((best, a) => (a.createdAt < best.createdAt || (a.createdAt === best.createdAt && a.id < best.id) ? a : best))
    for (const a of group) if (a.id !== canonical.id) aliases.set(a.id, canonical.id)
  }
  if (!aliases.size) return { assets, trades, aliases }
  return {
    assets: assets.filter((a) => !aliases.has(a.id)),
    trades: trades.map((t) => (aliases.has(t.assetId) ? { ...t, assetId: aliases.get(t.assetId)! } : t)),
    aliases,
  }
}
