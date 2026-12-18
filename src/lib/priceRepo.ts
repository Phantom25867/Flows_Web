// Ortak market fiyatları: Firestore okumaları ve hesap silmedeki temizlik.
// Web fiyat yazmaz (etiket/fiş/ses telefonda); yalnızca ürün aramasını, tarama hakkını ve paylaşım/şehir ayarını gösterir.
// Paylaşım ve şehir ayarı (settings/preferences.sharePrices, .city) diğer ayarlar gibi repo.saveSettings ile yazılır.
// Ayrıntılar: docs/veri-modeli.md → "Ortak market fiyatları".
import {
  type DocumentData,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  where,
} from 'firebase/firestore'
import { db } from './firebase'
import { type PriceReport, SEARCH_QUERY_LIMIT } from './marketPrices'

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** prices belgesi (havuzdaki tek rapor); eksik ya da bozuksa null. */
export function priceReportFromDoc(id: string, d: DocumentData | undefined): PriceReport | null {
  if (!d) return null
  const chain = str(d.chain)
  const productKey = str(d.productKey)
  const price = num(d.price)
  const currency = str(d.currency)
  const observedAt = num(d.observedAt)
  if (!chain || !productKey || price === undefined || price <= 0 || !currency || observedAt === undefined) return null
  return {
    id,
    productKey,
    productName: str(d.productName) || productKey,
    price,
    currency,
    chain,
    storeName: str(d.storeName) ?? null,
    city: str(d.city) ?? null,
    source: str(d.source) ?? 'receipt',
    observedAt,
  }
}

export const priceClaimsCol = (uid: string) => collection(db, 'users', uid, 'priceClaims')

/**
 * Ürün araması: `tokens` alanında verilen anahtarlardan biri olan raporlar (array-contains-any, en çok 300).
 * Tek alanlı sorgu; bileşik dizin gerekmez. Süzme ve sıralama istemcide (filterSearchResults).
 */
export async function searchPriceReports(tokens: string[], max = SEARCH_QUERY_LIMIT): Promise<PriceReport[]> {
  if (!tokens.length) return []
  const snap = await getDocs(query(collection(db, 'prices'), where('tokens', 'array-contains-any', tokens.slice(0, 30)), limit(max)))
  return snap.docs.map((d) => priceReportFromDoc(d.id, d.data())).filter((r): r is PriceReport => r !== null)
}

/**
 * Hesap silme: kullanıcının paylaştığı her prices/{id} silinir (kurallar sahiplik kaydı dururken
 * izin verir; hata yutulur). Sahiplik kayıtları, etiket anahtarları ve tarama hakkı ardından
 * USER_COLLECTIONS döngüsünde silinir. deletingAt yazıldıktan sonra çağrılmalı.
 */
export async function deleteSharedPrices(uid: string) {
  const claims = await getDocsFromServer(priceClaimsCol(uid))
  const ids = claims.docs.map((d) => str(d.data().reportId) ?? d.id)
  for (let i = 0; i < ids.length; i += 50) {
    await Promise.all(ids.slice(i, i + 50).map((id) => deleteDoc(doc(db, 'prices', id)).catch(() => undefined)))
  }
}
