// ŞOK Market (www.sokmarket.com.tr) fiyat toplayıcısının saf parçaları: liste sayfası ayrıştırma,
// robots.txt denetimi ve Flows fiyat yapısına (prices + priceIndex) eşleme. Ağa ve Firestore'a
// dokunmaz; vitest ile test edilir. Çalıştırıcı: tools/prices/run-sok.ts. Ayrıntılar: README.md.

import { indexKey, priceTokens, productKey } from '../../src/lib/marketPrices.ts'

export const SOK_ORIGIN = 'https://www.sokmarket.com.tr'
/** Gıda ve market ürünlerinin kök kategorisi; "ekstra" (gıda dışı) ayrı köktür ve toplanmaz. */
export const SOK_ROOT_CATEGORY = 'market-c-10'
export const SOK_CHAIN = 'sok'
/** prices.source: fiyat zincirin kendi sitesinden okundu (kullanıcı raporu değil). */
export const SITE_SOURCE = 'site'
/** Fiyat değişmese de bu kadar gün sonra yeni rapor yazılır (arama son 30 günü gösterir). */
export const REFRESH_DAYS = 7
const DAY_MS = 86_400_000
const PRODUCT_NAME_MAX = 80

/** Kategori liste sayfasının adresi; sayfalar 1'den başlar (sitedeki "?page=2" ikinci sayfadır). */
export function listingUrl(page: number, category: string = SOK_ROOT_CATEGORY): string {
  return `${SOK_ORIGIN}/${category}${page > 1 ? `?page=${page}` : ''}`
}

// ---------- robots.txt ----------

/** robots.txt'de "User-agent: *" grubunun Disallow yolları. */
export function disallowedPaths(robots: string): string[] {
  const out: string[] = []
  let inStar = false
  let groupHasRules = false
  for (const raw of robots.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (!m) continue
    const field = m[1]!.toLowerCase()
    const value = m[2]!.trim()
    if (field === 'user-agent') {
      // Kurallardan sonra gelen User-agent yeni grup başlatır.
      if (groupHasRules) {
        inStar = false
        groupHasRules = false
      }
      if (value === '*') inStar = true
    } else if (field === 'disallow' || field === 'allow') {
      groupHasRules = true
      if (inStar && field === 'disallow' && value) out.push(value)
    }
  }
  return out
}

/** Yol (sorgu dahil) robots.txt'de kapalı mı: önek eşleşmesi, "*" joker ve sondaki "$" desteklenir. */
export function isDisallowed(pathAndQuery: string, disallow: string[]): boolean {
  return disallow.some((rule) => {
    const anchored = rule.endsWith('$')
    const body = (anchored ? rule.slice(0, -1) : rule)
      .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
    return new RegExp(`^${body}${anchored ? '$' : ''}`).test(pathAndQuery)
  })
}

// ---------- Sayfa ayrıştırma ----------

/**
 * Sayfa bot denetimi ya da erişim engeli gösteriyor mu. Gösteriyorsa toplayıcı durur; aşmaya
 * çalışmaz. Normal sayfaların yapılandırmasında da "recaptcha" anahtarı geçtiği için yalnız
 * engel sayfasına özgü işaretlere bakılır (başlık, denetim formu, bilinen denetim betikleri).
 */
export function looksBlocked(html: string): boolean {
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? ''
  if (/just a moment|attention required|access denied|erişim engellendi|captcha|robot/i.test(title)) return true
  return /cf-chl-|\/cdn-cgi\/challenge-platform\/|class="g-recaptcha"|class="h-captcha"|verify you are human|robot olmadığınızı doğrulayın/i.test(
    html,
  )
}

/** "1.249,90 ₺", "17,95₺", "17.95", 17.95 → sayı. Anlamsızsa null. */
export function parsePrice(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 && v < 1_000_000 ? round2(v) : null
  if (typeof v !== 'string') return null
  let s = v.replace(/[^\d.,]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.') // Türkçe biçim: 1.249,90
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '') // 1.250 (binlik ayraç)
  const n = Number(s)
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? round2(n) : null
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Sayfanın gömülü Next.js verisi: `self.__next_f.push([1,"…"])` parçalarının birleştirilmiş metni.
 * ŞOK sayfalarında (Aralık 2026) JSON-LD ve fiyat meta etiketi yok; ürün listesi bu akışta.
 */
export function flightText(html: string): string {
  let out = ''
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try {
      out += JSON.parse(`"${m[1]!}"`) as string
    } catch {
      // Bozuk parça: atla.
    }
  }
  return out
}

/** text[start]'tan başlayan dengeli JSON nesnesini ayrıştırır; olmazsa null. */
function balancedJson(text: string, start: number): unknown {
  if (text[start] !== '{') return null
  let depth = 0
  let inStr = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inStr) {
      if (c === '\\') i++
      else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1))
      } catch {
        return null
      }
    }
  }
  return null
}

/** "$1e" gibi başvuruyu akıştaki "1e:{…}" satırının nesnesine çevirir; başvuru değilse değerin kendisi. */
function resolveRef(text: string, v: unknown): unknown {
  if (typeof v !== 'string') return v
  const ref = v.match(/^\$([0-9a-f]+)$/)?.[1]
  if (!ref) return v
  const m = new RegExp(`(?:^|\\n)${ref}:\\{`).exec(text)
  return m ? balancedJson(text, m.index + m[0].length - 1) : null
}

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

export interface SokProduct {
  /** ŞOK ürün kodu (adresteki "-p-<sayı>"). */
  id: string
  url: string
  name: string
  brand: string | null
  /** Satış fiyatı (indirim varsa indirimli fiyat). */
  price: number
  /** İndirimden önceki fiyat; indirim yoksa null. */
  regularPrice: number | null
  currency: string
  inStock: boolean | null
}

export interface ListingPage {
  /** 1'den başlayan sayfa numarası. */
  page: number
  totalPages: number
  totalElements: number
  products: SokProduct[]
}

/**
 * Kategori liste sayfası: `initialSearchResult` içindeki ürünler ve sayfa bilgisi.
 * Beklenen veri yoksa (site değiştiyse) null; çalıştırıcı bunu hata sayıp durur.
 */
export function parseListingPage(html: string): ListingPage | null {
  const text = flightText(html)
  const key = '"initialSearchResult":'
  const at = text.indexOf(key)
  if (at < 0) return null
  const result = obj(balancedJson(text, at + key.length))
  const pageInfo = obj(resolveRef(text, result?.page))
  const results = resolveRef(text, result?.results)
  if (!pageInfo || !Array.isArray(results)) return null
  const products: SokProduct[] = []
  for (const raw of results) {
    const p = toProduct(text, obj(resolveRef(text, raw)))
    if (p) products.push(p)
  }
  return {
    page: Number(pageInfo.number ?? 0) + 1,
    totalPages: Number(pageInfo.totalPages ?? 0),
    totalElements: Number(pageInfo.totalElements ?? 0),
    products,
  }
}

function toProduct(text: string, item: Record<string, unknown> | null): SokProduct | null {
  if (!item) return null
  const product = obj(resolveRef(text, item.product))
  const prices = obj(resolveRef(text, item.prices))
  if (!product || !prices) return null
  const discounted = obj(resolveRef(text, prices.discounted))
  const original = obj(resolveRef(text, prices.original))
  const price = parsePrice(discounted?.value ?? original?.value)
  const name = cleanName(typeof product.name === 'string' ? product.name : null)
  const path = typeof product.path === 'string' ? product.path : ''
  const id = path.match(/-p-(\d+)$/)?.[1] ?? (typeof product.id === 'string' ? product.id : null)
  if (price === null || !name || !id) return null
  const before = parsePrice(original?.value)
  const brand = obj(resolveRef(text, product.brand))?.name
  const currency = typeof discounted?.currency === 'string' ? discounted.currency.toUpperCase() : 'TRY'
  return {
    id,
    url: /^[a-z0-9-]+-p-\d+$/.test(path) ? `${SOK_ORIGIN}/${path}` : '',
    name,
    brand: typeof brand === 'string' && brand.trim() ? brand.trim() : null,
    price,
    regularPrice: before !== null && before > price ? before : null,
    currency,
    inStock: typeof item.hasStock === 'boolean' ? item.hasStock : null,
  }
}

/** Ürün adını düzeltir: fazla boşluklar; 80 karakter sınırı. */
function cleanName(raw: string | null): string | null {
  const s = raw?.replace(/\s+/g, ' ').trim()
  if (!s) return null
  return s.length > PRODUCT_NAME_MAX ? s.slice(0, PRODUCT_NAME_MAX).trim() : s
}

// ---------- Flows fiyat yapısına eşleme ----------

/** priceIndex'teki önceki kayıt (yalnız karar için gereken alanlar). */
export interface IndexSnapshot {
  price: number
  currency: string
  observedAt: number
}

/** Yeni rapor yazılmalı mı: kayıt yok, fiyat ya da birim değişti, ya da son rapor 7 günden eski. */
export function shouldWrite(prev: IndexSnapshot | null, product: SokProduct, now: number): boolean {
  if (!prev) return true
  if (prev.currency !== product.currency || prev.price !== product.price) return true
  return now - prev.observedAt >= REFRESH_DAYS * DAY_MS
}

/** prices belgesi (createdAt sunucu zamanıyla eklenir). */
export interface SitePriceDoc {
  id: string
  productKey: string
  productName: string
  price: number
  currency: string
  chain: string
  storeName: null
  city: null
  source: string
  observedAt: number
  tokens: string[]
}

/** priceIndex belgesi (lastAt sunucu zamanı, count artırma ile eklenir). */
export interface SiteIndexDoc {
  key: string
  chain: string
  productKey: string
  productName: string
  storeName: null
  price: number
  currency: string
  observedAt: number
  lastReportId: string
}

/**
 * Ürünü Flows belgelerine çevirir: chain "sok", şehir yok (site fiyatı ülke geneli sayılır),
 * source "site". Ürün anahtarı ya da arama anahtarı üretilemezse null.
 */
export function toPriceDocs(
  product: SokProduct,
  now: number,
  reportId: string,
): { report: SitePriceDoc; index: SiteIndexDoc } | null {
  const key = productKey(product.name)
  const tokens = priceTokens(product.name, null, now)
  if (!key || !tokens.length) return null
  const common = {
    productKey: key,
    productName: product.name,
    price: product.price,
    currency: product.currency,
    chain: SOK_CHAIN,
    storeName: null,
    observedAt: now,
  } as const
  return {
    report: { id: reportId, ...common, city: null, source: SITE_SOURCE, tokens },
    index: { key: indexKey(SOK_CHAIN, key), ...common, lastReportId: reportId },
  }
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** 20 karakter rastgele rapor kimliği (Firestore otomatik kimliği gibi). */
export function newReportId(random: () => number = Math.random): string {
  let s = ''
  for (let i = 0; i < 20; i++) s += ID_CHARS[Math.floor(random() * ID_CHARS.length)]
  return s
}
