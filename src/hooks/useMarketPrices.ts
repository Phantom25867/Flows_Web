import { onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { type PriceReport, type ScanCredits, filterSearchResults, searchPlan } from '../lib/marketPrices'
import { scanCreditsFromDoc, scanCreditsRef, searchPriceReports } from '../lib/priceRepo'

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

export type ProductSearchState =
  /** Sorguda aranacak kelime yok (başlangıç ekranı). */
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  /** allCities: sonuçlar şehir süzgeci olmadan (şehir yok ya da şehirde sonuç çıkmadı). */
  | { status: 'done'; results: PriceReport[]; allCities: boolean }

/**
 * Ürün araması (spec EK 2 "Arama sorgusu ve eşleşme"): şehir varsa önce şehirli anahtarlarla,
 * 30 gün ve kelime süzgecinden sonra sonuç yoksa tüm şehirlerle sorgulanır.
 */
export function useProductSearch(text: string, city: string | null): ProductSearchState {
  const [state, setState] = useState<ProductSearchState>({ status: 'idle' })
  useEffect(() => {
    const plan = searchPlan(text, city, Date.now())
    if (!plan) {
      setState({ status: 'idle' })
      return
    }
    let alive = true
    setState({ status: 'loading' })
    // Yazarken her tuşta sorgu atılmasın.
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (plan.cityTokens) {
            const local = filterSearchResults(await searchPriceReports(plan.cityTokens), plan.words, Date.now())
            if (local.length) {
              if (alive) setState({ status: 'done', results: local, allCities: false })
              return
            }
          }
          const all = filterSearchResults(await searchPriceReports(plan.globalTokens), plan.words, Date.now())
          if (alive) setState({ status: 'done', results: all, allCities: true })
        } catch (e) {
          console.warn('[Flows] ürün araması yapılamadı', e)
          if (alive) setState({ status: 'error' })
        }
      })()
    }, 300)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [text, city])
  return state
}
