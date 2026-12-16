import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { type FamilyTransaction, type Household, familyTransactionFromDoc, householdFromDoc } from '../lib/family'
import { t } from '../i18n'
import { db } from '../lib/firebase'
import { type Budget, EMPTY_BUDGET, budgetFromDoc } from '../lib/model'

export interface FamilyData {
  /** undefined: yükleniyor, null: aile yok. */
  household: Household | null | undefined
  transactions: FamilyTransaction[]
  budget: Budget
  error: string | null
}

/** Kullanıcının ailesini (en çok bir tane) ve aile kayıtlarını canlı dinler. */
export function useFamily(uid: string): FamilyData {
  const [household, setHousehold] = useState<Household | null | undefined>(undefined)
  const [transactions, setTransactions] = useState<FamilyTransaction[]>([])
  const [budget, setBudget] = useState<Budget>(EMPTY_BUDGET)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'households'), where('memberUids', 'array-contains', uid)),
      (snap) => {
        const list = snap.docs.map((d) => householdFromDoc(d.id, d.data())).filter((h): h is Household => h !== null)
        list.sort((a, b) => a.createdAt - b.createdAt)
        setHousehold(list[0] ?? null)
        setError(null)
      },
      (e) => {
        console.warn('[Flows] aile dinleyicisi', e)
        // Okunamadıysa "aile yok" denmez: kullanıcı ailesi varken ikinci bir aile kurmasın.
        setError((e as { code?: string }).code === 'permission-denied' ? t('fam_err_denied') : t('fam_err_offline'))
      },
    )
  }, [uid])

  const hid = household?.id
  useEffect(() => {
    if (!hid) {
      setTransactions([])
      setBudget(EMPTY_BUDGET)
      return
    }
    const u1 = onSnapshot(
      collection(db, 'households', hid, 'transactions'),
      (snap) => {
        const list = snap.docs.map((d) => familyTransactionFromDoc(d.id, d.data())).filter((t): t is FamilyTransaction => t !== null)
        list.sort((a, b) => b.timestamp - a.timestamp)
        setTransactions(list)
      },
      (e) => console.warn('[Flows] aile kayıtları', e),
    )
    const u2 = onSnapshot(
      doc(db, 'households', hid, 'budget', 'current'),
      (snap) => setBudget(budgetFromDoc(snap.data())),
      (e) => console.warn('[Flows] aile limitleri', e),
    )
    return () => {
      u1()
      u2()
    }
  }, [hid])

  return { household, transactions, budget, error }
}
