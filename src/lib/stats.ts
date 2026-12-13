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
