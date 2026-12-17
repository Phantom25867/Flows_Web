import { describe, expect, it } from 'vitest'
import { computeSuggestion, savingsReserve, type SuggestionInput } from './suggestion'

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m, d, h).getTime()
/** Takvim ayı dönemleri (başlangıç günü 1). */
const monthStart = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

const compute = (over: Partial<SuggestionInput> = {}) =>
  computeSuggestion({
    variableExpenses: [],
    income: 30_000,
    safeToSpend: 20_000,
    variableExpense: 5_000,
    savingsAllocated: 0,
    remainingDays: 10,
    savingsTarget: 0,
    savingsCurrent: 0,
    now: at(2026, 11, 17),
    periodStartOf: monthStart,
    ...over,
  })

describe('harcama önerisi', () => {
  it('hedef yoksa limitler harcanabilir tutardan çıkar', () => {
    const s = compute()
    expect(s.goalNote).toBe('NO_GOAL')
    expect(s.savingsReserve).toBe(0)
    expect(s.dailyLimit).toBeCloseTo(2_000)
    expect(s.weeklyLimit).toBeCloseTo(14_000)
    expect(s.periodBudget).toBeCloseTo(25_000)
  })

  it('birikim hedefi gelirin yüzde yirmisini ayırır', () => {
    // 30.000 gelirin %20'si = 6.000; hedefe 50.000 kaldı.
    const s = compute({ savingsTarget: 60_000, savingsCurrent: 10_000 })
    expect(s.goalNote).toBe('RESERVED')
    expect(s.savingsReserve).toBeCloseTo(6_000)
    expect(s.dailyLimit).toBeCloseTo(1_400)
    expect(s.weekReference).toBeCloseTo(9_800)
    expect(s.periodBudget).toBeCloseTo(19_000)
  })

  it('bu dönem kumbaraya konan katkı ve hedefe kalan tutar payı sınırlar', () => {
    expect(savingsReserve(30_000, 4_000, 60_000, 10_000)).toBeCloseTo(2_000)
    expect(savingsReserve(30_000, 0, 11_500, 10_000)).toBeCloseTo(1_500)
    expect(compute({ savingsAllocated: 6_000, savingsTarget: 60_000, savingsCurrent: 10_000 }).goalNote).toBe('ALREADY_SAVED')
    expect(compute({ savingsTarget: 5_000, savingsCurrent: 5_000 }).goalNote).toBe('GOAL_REACHED')
  })

  it('ayrılan pay harcanabilir tutarı aşamaz', () => {
    const s = compute({ safeToSpend: 1_000, savingsTarget: 60_000 })
    expect(s.savingsReserve).toBeCloseTo(1_000)
    expect(s.spendable).toBe(0)
    expect(s.dailyLimit).toBe(0)
  })

  it('gelir yoksa öneri sıfırdır', () => {
    const s = compute({ income: 0, safeToSpend: -2_000, savingsTarget: 10_000 })
    expect(s.dailyLimit).toBe(0)
    expect(s.periodBudget).toBe(0)
  })

  it('çubuklar günlere, haftalara ve dönemlere dağılır', () => {
    const expenses = [
      { timestamp: at(2026, 11, 17, 9), amount: 100 }, // bugün
      { timestamp: at(2026, 11, 16), amount: 50 }, // dün
      { timestamp: at(2026, 11, 10), amount: 70 }, // geçen hafta
      { timestamp: at(2026, 10, 3), amount: 400 }, // geçen ay
      { timestamp: at(2026, 4, 3), amount: 999 }, // 6 dönemden eski
    ]
    const s = compute({ variableExpenses: expenses, now: at(2026, 11, 17, 15) })
    const sum = (bars: { spent: number }[]) => bars.reduce((a, b) => a + b.spent, 0)

    expect(s.days).toHaveLength(7)
    expect(s.days[6].spent).toBe(100)
    expect(s.days[6].isCurrent).toBe(true)
    expect(s.days[5].spent).toBe(50)
    expect(sum(s.days)).toBe(150)

    expect(s.weeks).toHaveLength(5)
    expect(s.weeks[4].spent).toBe(150)
    expect(s.weeks[3].spent).toBe(70)

    expect(s.months).toHaveLength(6)
    expect(s.months[5].spent).toBe(220)
    expect(s.months[4].spent).toBe(400)
    expect(s.months[0].start).toBe(at(2026, 6, 1, 0))
    expect(sum(s.months)).toBe(620)
  })
})
