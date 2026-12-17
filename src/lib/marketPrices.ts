// Ortak market fiyatları ve fiş tarama hakkı: saf yardımcılar (Firestore'a bağlı değil; vitest ile test edilir).
// Ürün ve zincir anahtarı Android ve iOS ile birebir aynı algoritmayla üretilir (spec: "Ürün anahtarı").
// Ayrıntılar: docs/veri-modeli.md → "Ortak market fiyatları".

/** Ayda ücretsiz fiş taraması. null = sınırsız. Değer değişebilir; tek yerde durur. */
export const FREE_MONTHLY_SCANS: number | null = 10

/** Kart ve listede bundan eski fiyat gösterilmez. */
export const PRICE_MAX_AGE_DAYS = 90
const DAY_MS = 86_400_000

const PRODUCT_KEY_MAX = 80
const CHAIN_KEY_MAX = 40

const TR_FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }
const UNIT: Record<string, string> = {
  lt: 'l', litre: 'l', liter: 'l',
  gr: 'g', gram: 'g', grm: 'g',
  kilo: 'kg', kgm: 'kg',
  ad: 'adet', adt: 'adet',
  lu: 'li', li: 'li',
}

/** Parçaları "-" ile birleştirir; uzunluk sınırını aşarsa son tam parçada keser. */
function joinLimited(tokens: string[], max: number): string | null {
  let out = ''
  for (const tok of tokens) {
    const next = out ? `${out}-${tok}` : tok
    if (next.length > max) break
    out = next
  }
  // İlk parça tek başına sınırı aşıyorsa (çok uzun tek kelime) o parça kırpılır.
  if (!out && tokens.length) out = tokens[0]!.slice(0, max)
  return out || null
}

/**
 * Ürün adından ürün anahtarı ("SÜT 1 LT" → "sut-1-l"). Geçersizse (boş) null.
 * 1. Türkçe katlama, yerel ayarsız küçük harf, aksan silme  2. rakam↔harf geçişine boşluk
 * 3. [a-z0-9] dışı boşluk  4. birim eşleme, "x" atılır  5. "-" ile birleştir, en çok 80 karakter.
 */
export function productKey(name: string): string | null {
  const folded = name
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/[çğıöşüâîû]/g, (c) => TR_FOLD[c]!)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
  const spaced = folded.replace(/(\d)(?=[a-z])/g, '$1 ').replace(/([a-z])(?=\d)/g, '$1 ')
  const tokens = spaced
    .replace(/[^a-z0-9]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((tok) => UNIT[tok] ?? tok)
    .filter((tok) => tok !== 'x')
  return joinLimited(tokens, PRODUCT_KEY_MAX)
}

/** Seçicide gösterilen Türkiye zincirleri (kimlik → görünen ad; marka adları çevrilmez). */
export const CHAINS: { id: string; name: string }[] = [
  { id: 'bim', name: 'BİM' },
  { id: 'a101', name: 'A101' },
  { id: 'sok', name: 'ŞOK' },
  { id: 'migros', name: 'Migros' },
  { id: 'carrefoursa', name: 'CarrefourSA' },
  { id: 'macrocenter', name: 'Macrocenter' },
  { id: 'file', name: 'File' },
  { id: 'hakmar', name: 'Hakmar' },
  { id: 'tarim-kredi', name: 'Tarım Kredi' },
  { id: 'bizim-toptan', name: 'Bizim Toptan' },
  { id: 'metro', name: 'Metro' },
  { id: 'onur', name: 'Onur Market' },
  { id: 'mopas', name: 'Mopaş' },
]
const CHAIN_NAMES = new Map(CHAINS.map((c) => [c.id, c.name]))

/** Bilinen zincir kimliği ya da "Diğer" için "x-" + productKey(mağaza adı) (en çok 40 karakter). Geçersizse null. */
export function chainKey(chainId: string | null, storeName?: string | null): string | null {
  if (chainId && CHAIN_NAMES.has(chainId)) return chainId
  const key = productKey(storeName ?? '')
  if (!key) return null
  return `x-${joinLimited(key.split('-'), CHAIN_KEY_MAX - 2)}`
}

/** Zincirin görünen adı; bilinmeyen ("x-…") zincirde mağaza adı, o da yoksa null (arayüz "Diğer market" yazar). */
export function chainDisplayName(chain: string, storeName: string | null): string | null {
  return CHAIN_NAMES.get(chain) ?? (storeName?.trim() || null)
}

/** İndeks ve etiket anahtarı: zincir + "__" + ürün anahtarı. */
export const indexKey = (chain: string, product: string) => `${chain}__${product}`

// ---------- Fiş tarama hakkı ----------

export interface ScanCredits {
  earned: number
  spent: number
  dayIndex: number
  dayLabels: number
  monthKey: number
  monthUsed: number
}

/** UTC ay anahtarı: yıl*100 + ay (Aralık 2026 → 202612). */
export function monthKeyOf(millis: number): number {
  const d = new Date(millis)
  return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1
}

/** UTC gün sırası: floor(ms / 86 400 000). */
export const dayIndexOf = (millis: number) => Math.floor(millis / DAY_MS)

export type ScanAllowance =
  | { unlimited: true }
  | { unlimited: false; free: number; earned: number; total: number }

/** Kalan = max(0, ücretsiz − bu ay kullanılan) + (kazanılan − harcanan). Belge yoksa sıfırlarla başlar. */
export function scanAllowance(state: ScanCredits | null, now: number, free: number | null = FREE_MONTHLY_SCANS): ScanAllowance {
  if (free === null) return { unlimited: true }
  const used = state && state.monthKey === monthKeyOf(now) ? state.monthUsed : 0
  const freeLeft = Math.max(0, free - used)
  const earnedLeft = state ? Math.max(0, state.earned - state.spent) : 0
  return { unlimited: false, free: freeLeft, earned: earnedLeft, total: freeLeft + earnedLeft }
}

// ---------- Fiyat listesi ----------

export interface PriceEntry {
  key: string
  chain: string
  productKey: string
  productName: string
  storeName: string | null
  price: number
  currency: string
  observedAt: number
  count: number
}

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/**
 * Bir ürünün zincir fiyatları, gösterilecek hâlde: 90 günden eskiler gizlenir; aynı para biriminde
 * 3 ya da daha çok zincir varsa medyanın 0,5x–2x aralığı dışındakiler elenir; ucuzdan pahalıya sıralanır.
 */
export function visiblePrices(entries: PriceEntry[], now: number): PriceEntry[] {
  const fresh = entries.filter((e) => e.observedAt >= now - PRICE_MAX_AGE_DAYS * DAY_MS)
  const byCurrency = new Map<string, PriceEntry[]>()
  for (const e of fresh) byCurrency.set(e.currency, [...(byCurrency.get(e.currency) ?? []), e])
  const kept: PriceEntry[] = []
  for (const group of byCurrency.values()) {
    if (group.length < 3) {
      kept.push(...group)
      continue
    }
    const m = median(group.map((e) => e.price))
    kept.push(...group.filter((e) => e.price >= m * 0.5 && e.price <= m * 2))
  }
  return kept.sort((a, b) => a.price - b.price || b.observedAt - a.observedAt)
}

export interface ProductPrices {
  productKey: string
  productName: string
  prices: PriceEntry[]
}

/** İndeks kayıtlarını ürüne göre toplar; her ürünün görünür fiyatları ucuzdan pahalıya. Fiyatı kalmayan ürün atılır. */
export function groupByProduct(entries: PriceEntry[], now: number): ProductPrices[] {
  const map = new Map<string, PriceEntry[]>()
  for (const e of entries) map.set(e.productKey, [...(map.get(e.productKey) ?? []), e])
  const out: ProductPrices[] = []
  for (const [key, list] of map) {
    const prices = visiblePrices(list, now)
    if (!prices.length) continue
    // Ad: en yeni kaydınki.
    const newest = [...list].sort((a, b) => b.observedAt - a.observedAt)[0]!
    out.push({ productKey: key, productName: newest.productName, prices })
  }
  return out
}

/** Fiyat tarihinin kaç takvim günü önce olduğu (yerel saat; 0 = bugün, gelecek tarih de 0). */
export function daysAgo(observedAt: number, now: number): number {
  const start = (ms: number) => {
    const d = new Date(ms)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  return Math.max(0, Math.round((start(now) - start(observedAt)) / DAY_MS))
}

/** Arama metninden productKey ön eki; anlamlı değilse (2 karakterden kısa) null. */
export function searchPrefix(text: string): string | null {
  const key = productKey(text)
  return key && key.length >= 2 ? key : null
}
