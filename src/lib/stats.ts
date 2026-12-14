import { periodOf, samePeriod, type Period } from './period'
import type { TxType } from './model'

interface Item {
  type: TxType
  categoryId: string
  timestamp: number
  mainAmount: number | null
}

export interface PeriodSummary {
  income: number
  expense: number
  net: number
  /** Kategori kimliği → ana para birimindeki harcama (yalnızca giderler). */
  expenseByCategory: Record<string, number>
  incomeByCategory: Record<string, number>
  count: number
}

/** Bir bütçe dönemindeki toplamlar (ana para biriminde; kuru olmayan kayıtlar sayılmaz). */
export function summarize(items: Item[], period: Period, startDay: number): PeriodSummary {
  const s: PeriodSummary = { income: 0, expense: 0, net: 0, expenseByCategory: {}, incomeByCategory: {}, count: 0 }
  for (const t of items) {
    if (t.mainAmount === null || t.type === 'TRANSFER') continue
    if (!samePeriod(periodOf(t.timestamp, startDay), period)) continue
    s.count++
    if (t.type === 'INCOME') {
      s.income += t.mainAmount
      s.incomeByCategory[t.categoryId] = (s.incomeByCategory[t.categoryId] ?? 0) + t.mainAmount
    } else {
      s.expense += t.mainAmount
      s.expenseByCategory[t.categoryId] = (s.expenseByCategory[t.categoryId] ?? 0) + t.mainAmount
    }
  }
  s.net = s.income - s.expense
  return s
}

/**
 * Dönem içinde günlere göre birikimli harcama (ana para biriminde).
 * Dizinin i. elemanı, dönemin 1. gününden (i+1). gününün sonuna kadar harcanan toplamdır.
 * upToDay verilirse dizi o güne kadar kesilir (içinde bulunulan dönemde "bugün").
 */
export function cumulativeSpending(items: Item[], range: [number, number], days: number, upToDay = days): number[] {
  const [start, end] = range
  const perDay = new Array<number>(days).fill(0)
  for (const t of items) {
    if (t.type !== 'EXPENSE' || t.mainAmount === null) continue
    if (t.timestamp < start || t.timestamp >= end) continue
    const d = new Date(t.timestamp)
    d.setHours(0, 0, 0, 0)
    // Yaz saati geçişinde gün 23/25 saat sürebilir; yuvarlama bunu düzeltir.
    const idx = Math.min(days - 1, Math.max(0, Math.round((d.getTime() - start) / 86_400_000)))
    perDay[idx] += t.mainAmount
  }
  const out: number[] = []
  let sum = 0
  for (let i = 0; i < Math.min(days, Math.max(0, upToDay)); i++) {
    sum += perDay[i]
    out.push(sum)
  }
  return out
}
