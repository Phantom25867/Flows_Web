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
  it('aylık planda ödendi sayma bütçe dönemine göredir (Android UpcomingPayments)', () => {
    // Dönem 15'inde başlar: 20 Kasım'daki ödeme 15 Kas–14 Ara dönemindedir, 5 Aralık vadesini karşılar.
    const plan = (id: string, ts: number) =>
      item({ id, isRecurring: true, recurringPeriod: 'MONTHLY', recurringDayOfMonth: 5, recurringId: 'r1', timestamp: ts })
    const list = [plan('a', at(2026, 9, 5)), plan('b', at(2026, 10, 20))]
    expect(upcomingPayments(list, 7, at(2026, 11, 1), 15)).toHaveLength(0)
    // Takvim ayına göre (başlangıç günü 1) Kasım'daki ödeme Aralık vadesini karşılamaz.
    expect(upcomingPayments(list, 7, at(2026, 11, 1), 1).map((u) => new Date(u.dueMillis).getDate())).toEqual([5])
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
    const s = budgetSnapshot(items, [{ id: 'k', amount: 50, timestamp: at(2026, 11, 2), fromBudget: true }], p, 1, now)
    expect(s.unpaidCount).toBe(1)
    expect(s.safeToSpend).toBe(1000 - 200 - 300 - 50)
    expect(s.remainingDays).toBe(19)
  })
  it('bütçe dışından eklenen birikim (fromBudget false) harcanabilir tutardan düşmez', () => {
    const p = { year: 2026, month: 11 }
    const items = [item({ id: 'i', type: 'INCOME', amount: 1000, mainAmount: 1000, timestamp: at(2026, 11, 1) })]
    const s = budgetSnapshot(
      items,
      [
        { id: 'a', amount: 100, timestamp: at(2026, 11, 2), fromBudget: true },
        { id: 'b', amount: 400, timestamp: at(2026, 11, 3), fromBudget: false },
      ],
      p, 1, at(2026, 11, 13),
    )
    expect(s.savingsAllocated).toBe(100)
    expect(s.safeToSpend).toBe(900)
  })
  it('beklenen ödeme sayısı planın en eski kaydından sayılır (Android recurringPlanStarts)', () => {
    // Ekim'den beri günlük plan; Aralık'ın 1–10'u ödendi. 13 Aralık'ta 31 − 10 = 21 ödeme ayrılmalı
    // (en yeni kayıttan, 10 Aralık'tan sayılsaydı 22 − 10 = 12 çıkardı).
    const daily = (id: string, ts: number) =>
      item({ id, isRecurring: true, recurringPeriod: 'DAILY', recurringId: 'd1', amount: 10, mainAmount: 10, timestamp: ts })
    const items = [daily('first', at(2026, 9, 5)), ...Array.from({ length: 10 }, (_, i) => daily(`p${i}`, at(2026, 11, i + 1)))]
    const s = budgetSnapshot(items, [], { year: 2026, month: 11 }, 1, at(2026, 11, 13))
    expect(s.unpaidCount).toBe(21)
    expect(s.unpaidReserve).toBe(210)
  })
  it('haftalık plan dönem içindeki gün sayısı kadar beklenir', () => {
    // Aralık 2026: Pazartesiler 7, 14, 21, 28 → 4 (Android: 2 = Pazartesi)
    const t = item({ isRecurring: true, recurringPeriod: 'WEEKLY', recurringDayOfWeek: 2, timestamp: at(2026, 10, 2) })
    expect(expectedOccurrences(t, { year: 2026, month: 11 }, 1)).toBe(4)
  })
})
