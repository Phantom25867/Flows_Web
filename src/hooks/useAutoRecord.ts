import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { autoRecordEnabled, pendingRecurringOccurrences } from '../lib/autoRecord'
import { startOfDay } from '../lib/budget'
import type { Transaction } from '../lib/model'
import { saveTransactions } from '../lib/repo'
import { showToast } from '../lib/toast'

/**
 * Tekrarlayan ödemeler günü gelince kendiliğinden işlenir (Android GoFlowsMainScreen'deki gibi).
 * İşlemlerin sunucu görüntüsü ve bütün cihazlarda silinen otomatik kayıtlar gelmeden kayıt üretilmez;
 * açılışta, gün değişince ve silme listesi değişince bir kez bakılır.
 */
export function useAutoRecord(
  uid: string,
  transactions: Transaction[],
  startDay: number,
  ready: boolean,
  dismissed: Set<string> | null,
) {
  const [day, setDay] = useState(() => startOfDay(Date.now()))
  useEffect(() => {
    const timer = setInterval(() => setDay(startOfDay(Date.now())), 60 * 60 * 1000)
    return () => clearInterval(timer)
  }, [])

  // İşlem listesi her değiştiğinde değil, yalnızca yukarıdaki durumlar değişince bakılır (Android ile aynı).
  const latest = useRef(transactions)
  latest.current = transactions

  useEffect(() => {
    if (!ready || dismissed === null || !autoRecordEnabled()) return
    const all = latest.current
    const existing = new Set(all.map((x) => x.id))
    const pending = pendingRecurringOccurrences(all, Date.now(), startDay, dismissed).filter((x) => !existing.has(x.id))
    if (!pending.length) return
    void saveTransactions(uid, pending)
    showToast(t('tekrarlayan_otomatik_islendi', pending.length))
  }, [uid, ready, dismissed, day, startDay])
}
