// Ortak market fiyatları: Firestore okumaları ve hesap silmedeki temizlik.
// Web fiyat yazmaz (etiket/fiş okuma telefonda); yalnızca listeyi, tarama hakkını ve paylaşım ayarını gösterir.
// Paylaşım ayarı (settings/preferences.sharePrices) diğer ayarlar gibi repo.saveSettings ile yazılır.
// Ayrıntılar: docs/veri-modeli.md → "Ortak market fiyatları".
import {
  type DocumentData,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore'
import { db } from './firebase'
import type { PriceEntry, ScanCredits } from './marketPrices'

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const count = (v: unknown) => Math.max(0, Math.floor(num(v) ?? 0))

/** priceIndex belgesi; eksik ya da bozuksa null. */
export function priceEntryFromDoc(id: string, d: DocumentData | undefined): PriceEntry | null {
  if (!d) return null
  const chain = str(d.chain)
  const productKey = str(d.productKey)
  const price = num(d.price)
  const currency = str(d.currency)
  const observedAt = num(d.observedAt)
  if (!chain || !productKey || price === undefined || price <= 0 || !currency || observedAt === undefined) return null
  return {
    key: id,
    chain,
    productKey,
    productName: str(d.productName) || productKey,
    storeName: str(d.storeName) ?? null,
    price,
    currency,
    observedAt,
    count: count(d.count),
  }
}

/** users/{uid}/scanCredits/state; belge yoksa null (sayaçlar sıfırdan başlar). */
export function scanCreditsFromDoc(d: DocumentData | undefined): ScanCredits | null {
  if (!d) return null
  return {
    earned: count(d.earned),
    spent: count(d.spent),
    dayIndex: count(d.dayIndex),
    dayLabels: count(d.dayLabels),
    monthKey: count(d.monthKey),
    monthUsed: count(d.monthUsed),
  }
}

const indexCol = () => collection(db, 'priceIndex')
const toEntries = (docs: { id: string; data: () => DocumentData }[]) =>
  docs.map((d) => priceEntryFromDoc(d.id, d.data())).filter((e): e is PriceEntry => e !== null)

export const scanCreditsRef = (uid: string) => doc(db, 'users', uid, 'scanCredits', 'state')
export const priceClaimsCol = (uid: string) => collection(db, 'users', uid, 'priceClaims')

/** productKey ön ekiyle arama (tek alan aralığı; bileşik dizin gerekmez). */
export async function searchPriceIndex(prefix: string, max = 120): Promise<PriceEntry[]> {
  const snap = await getDocs(
    query(indexCol(), where('productKey', '>=', prefix), where('productKey', '<=', `${prefix}\uf8ff`), orderBy('productKey'), limit(max)),
  )
  return toEntries(snap.docs)
}

/** Arama yokken: en son güncellenen indeks kayıtları (tek alan sıralaması). */
export async function recentPriceIndex(max = 80): Promise<PriceEntry[]> {
  const snap = await getDocs(query(indexCol(), orderBy('lastAt', 'desc'), limit(max)))
  return toEntries(snap.docs)
}

/** Verilen ürünlerin bütün zincirlerdeki son fiyatları (productKey ==, en çok 30 ürün). */
export async function priceIndexForProducts(productKeys: string[]): Promise<PriceEntry[]> {
  const keys = [...new Set(productKeys)].slice(0, 30)
  if (!keys.length) return []
  const snap = await getDocs(query(indexCol(), where('productKey', 'in', keys)))
  return toEntries(snap.docs)
}

/**
 * Kullanıcının son paylaştığı farklı ürünlerin anahtarları (yeniden eskiye, en çok [maxProducts]).
 * priceClaims yalnızca rapor kimliğini tutar; ürün anahtarı herkese açık prices belgesinden okunur.
 */
export async function myRecentProductKeys(reportIds: string[], maxProducts = 3): Promise<string[]> {
  const keys: string[] = []
  for (const id of reportIds) {
    if (keys.length >= maxProducts) break
    const snap = await getDoc(doc(db, 'prices', id)).catch(() => null)
    const key = str(snap?.data()?.productKey)
    if (key && !keys.includes(key)) keys.push(key)
  }
  return keys
}

/** Son paylaşımlar sorgusu (sahiplik kayıtları, yeniden eskiye). */
export const recentClaimsQuery = (uid: string, max = 20) => query(priceClaimsCol(uid), orderBy('createdAt', 'desc'), limit(max))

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
