import { onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { type ProductPrices, type ScanCredits, groupByProduct } from '../lib/marketPrices'
import {
  myRecentProductKeys,
  priceIndexForProducts,
  recentClaimsQuery,
  recentPriceIndex,
  scanCreditsFromDoc,
  scanCreditsRef,
  searchPriceIndex,
} from '../lib/priceRepo'

/** Fiş tarama hakkı belgesini canlı dinler. undefined: yükleniyor, null: belge yok (sıfırdan). */
export function useScanCredits(uid: string): ScanCredits | null | undefined {
  const [state, setState] = useState<ScanCredits | null | undefined>(undefined)
  useEffect(
    () =>
      onSnapshot(
        scanCreditsRef(uid),
        (snap) => setState(scanCreditsFromDoc(snap.data())),
        (e) => {
          console.warn('[Flows] tarama hakkı okunamadı', e)
          setState(null)
        },
      ),
    [uid],
  )
  return state
}

export interface PricesState {
  /** undefined: yükleniyor. */
  products: ProductPrices[] | undefined
  error: boolean
}

/**
 * Ana sayfa kartı: kullanıcının son paylaştığı en çok 3 ürünün zincir fiyatları (priceIndex).
 * Sahiplik kayıtları canlı dinlenir; telefondan yeni etiket eklenince kart da yenilenir.
 */
export function useMyRecentPrices(uid: string, maxProducts = 3): PricesState {
  const [state, setState] = useState<PricesState>({ products: undefined, error: false })
  useEffect(() => {
    let alive = true
    let run = 0
    const unsub = onSnapshot(
      recentClaimsQuery(uid),
      (snap) => {
        const id = ++run
        const reportIds = snap.docs.map((d) => (typeof d.data().reportId === 'string' ? (d.data().reportId as string) : d.id))
        void (async () => {
          try {
            const keys = await myRecentProductKeys(reportIds, maxProducts)
            const entries = await priceIndexForProducts(keys)
            const groups = groupByProduct(entries, Date.now())
            // Kullanıcının paylaşım sırası korunur (en son paylaşılan en üstte).
            groups.sort((a, b) => keys.indexOf(a.productKey) - keys.indexOf(b.productKey))
            if (alive && id === run) setState({ products: groups, error: false })
          } catch (e) {
            console.warn('[Flows] fiyatlar okunamadı', e)
            if (alive && id === run) setState({ products: [], error: true })
          }
        })()
      },
      (e) => {
        console.warn('[Flows] paylaşılan fiyatlar okunamadı', e)
        if (alive) setState({ products: [], error: true })
      },
    )
    return () => {
      alive = false
      unsub()
    }
  }, [uid, maxProducts])
  return state
}

/** Fiyat listesi: ön ek verilirse ürün araması, verilmezse en son güncellenen fiyatlar. */
export function usePriceSearch(prefix: string | null): PricesState {
  const [state, setState] = useState<PricesState>({ products: undefined, error: false })
  useEffect(() => {
    let alive = true
    // Yazarken her tuşta sorgu atılmasın.
    const timer = setTimeout(() => {
      const load = prefix ? searchPriceIndex(prefix) : recentPriceIndex()
      load
        .then((entries) => {
          if (!alive) return
          const groups = groupByProduct(entries, Date.now())
          if (prefix) groups.sort((a, b) => a.productName.localeCompare(b.productName))
          setState({ products: groups, error: false })
        })
        .catch((e) => {
          console.warn('[Flows] fiyat listesi okunamadı', e)
          if (alive) setState({ products: [], error: true })
        })
    }, prefix ? 300 : 0)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [prefix])
  return state
}
