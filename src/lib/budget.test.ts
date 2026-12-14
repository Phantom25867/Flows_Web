import { describe, expect, it } from 'vitest'
import { budgetSnapshot, expectedOccurrences, upcomingPayments, type BudgetItem } from './budget'

const at = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime()
const item = (over: Partial<BudgetItem>): BudgetItem => ({
  id: 'x', title: 'Kira', type: 'EXPENSE', amount: 100, currencyCode: 'TRY', mainAmount: 100,
  categoryId: 'exp_home', timestamp: at(2026, 11, 5), isRecurring: false, recurringPeriod: null,
  recurringDayOfWeek: 1, recurringDayOfMonth: 1, recurringId: null, ...over,
})

describe('yaklaşan ödemeler', () => {
  it('aylık plan: bu ay ödendiyse bir sonraki aya kayar, ufuk dışındaysa gösterilmez', () => {
    const rent = item({ isRecurring: true, recurringPeriod: 'MONTHLY', recurringDayOfMonth: 15, timestamp: at(2026, 10, 15), recurringId: 'r1' })
    const now = at(2026, 11, 13)
    const up = upcomingPayments([rent], 7, now)
    expect(up).toHaveLength(1)
    expect(up[0].daysLeft).toBe(2)
    const paid = item({ ...rent, id: 'y', timestamp: at(2026, 11, 1) })
    expect(upcomingPayments([rent, paid], 7, now)).toHaveLength(0)
  })
  it('kısa ayda 31 ayın son gününe çekilir; gelirler sayılmaz', () => {
    const t = item({ isRecurring: true, recurringPeriod: 'MONTHLY', recurringDayOfMonth: 31, timestamp: at(2027, 0, 31) })
    const up = upcomingPayments([t, item({ type: 'INCOME', isRecurring: true, recurringPeriod: 'DAILY' })], 10, at(2027, 1, 20))
    expect(up.map((u) => new Date(u.dueMillis).getDate())).toEqual([28])
  })
})

describe('bütçe özeti', () => {
  it('harcanabilir tutardan ödenmemiş tekrar ve birikim düşülür', () => {
    const p = { year: 2026, month: 11 }
    const now = at(2026, 11, 13)
    const items = [
      item({ id: 'i', type: 'INCOME', amount: 1000, mainAmount: 1000, timestamp: at(2026, 11, 1) }),
      item({ id: 'v', amount: 200, mainAmount: 200, timestamp: at(2026, 11, 3) }),
      item({ id: 'r', isRecurring: true, recurringPeriod: 'MONTHLY', recurringDayOfMonth: 20, amount: 300, mainAmount: 300, timestamp: at(2026, 10, 20) }),
    ]
    const s = budgetSnapshot(items, [{ id: 'k', amount: 50, timestamp: at(2026, 11, 2) }], p, 1, now)
    expect(s.unpaidCount).toBe(1)
    expect(s.safeToSpend).toBe(1000 - 200 - 300 - 50)
    expect(s.remainingDays).toBe(19)
  })
  it('haftalık plan dönem içindeki gün sayısı kadar beklenir', () => {
    // Aralık 2026: Pazartesiler 7, 14, 21, 28 → 4 (Android: 2 = Pazartesi)
    const t = item({ isRecurring: true, recurringPeriod: 'WEEKLY', recurringDayOfWeek: 2, timestamp: at(2026, 10, 2) })
    expect(expectedOccurrences(t, { year: 2026, month: 11 }, 1)).toBe(4)
  })
})
