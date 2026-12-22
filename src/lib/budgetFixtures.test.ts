// Üç platformun ortak bütçe test verisi (testdata/budget-fixtures.json). Aynı dosya Android ve iOS
// testlerinde de okunur; bir platform farklı sonuç verirse bu gerçek bir uyumsuzluktur.
import { describe, expect, it } from 'vitest'
import raw from '../../testdata/budget-fixtures.json'
import { pendingRecurringOccurrences } from './autoRecord'
import { budgetSnapshot, upcomingPayments, type BudgetItem } from './budget'
import type { Contribution, RecurringPeriod, Transaction } from './model'
import { periodOf } from './period'

interface FixtureTx {
  id: string
  type: 'EXPENSE' | 'INCOME'
  amount: number
  timestamp: string
  isRecurring: boolean
  recurringPeriod: RecurringPeriod | null
  recurringDayOfWeek: number
  recurringDayOfMonth: number
  recurringId: string | null
  categoryId: string
}

interface FixtureCase {
  name: string
  budgetStartDay: number
  now: string
  horizonDays: number
  transactions: FixtureTx[]
  contributions: { id: string; amount: number; timestamp: string; fromBudget: boolean }[]
  expected: {
    snapshot: {
      income: number
      expense: number
      unpaidCount: number
      unpaidReserve: number
      savingsFromBudget: number
      safeToSpend: number
    }
    upcoming: { key: string; due: string }[]
    autoRecordIds: string[]
  }
}

const cases = (raw as unknown as { cases: FixtureCase[] }).cases

/** "yyyy-MM-dd HH:mm" → testi çalıştıran makinenin yerel saatiyle milisaniye. */
function local(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s)
  if (!m) throw new Error(`Geçersiz zaman: ${s}`)
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()
}

function ymd(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const toItem = (t: FixtureTx): BudgetItem => ({
  id: t.id,
  title: t.id,
  type: t.type,
  amount: t.amount,
  currencyCode: 'TRY',
  mainAmount: t.amount,
  categoryId: t.categoryId,
  timestamp: local(t.timestamp),
  isRecurring: t.isRecurring,
  recurringPeriod: t.recurringPeriod,
  recurringDayOfWeek: t.recurringDayOfWeek,
  recurringDayOfMonth: t.recurringDayOfMonth,
  recurringId: t.recurringId,
})

const toTransaction = (t: FixtureTx): Transaction => ({
  id: t.id,
  title: t.id,
  amount: t.amount,
  currencyCode: 'TRY',
  type: t.type,
  categoryId: t.categoryId,
  subCategoryId: null,
  accountId: 'acc',
  timestamp: local(t.timestamp),
  note: '',
  paymentMethod: 'CASH',
  isAiScanned: false,
  isRecurring: t.isRecurring,
  recurringPeriod: t.recurringPeriod,
  recurringDayOfWeek: t.recurringDayOfWeek,
  recurringDayOfMonth: t.recurringDayOfMonth,
  recurringId: t.recurringId,
})

describe('ortak bütçe test verisi', () => {
  it('en az 8 vaka içerir', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8)
  })

  for (const c of cases) {
    describe(c.name, () => {
      const now = local(c.now)
      const items = c.transactions.map(toItem)
      const contributions: Contribution[] = c.contributions.map((x) => ({
        id: x.id, amount: x.amount, timestamp: local(x.timestamp), fromBudget: x.fromBudget,
      }))

      it('bütçe özeti', () => {
        const s = budgetSnapshot(items, contributions, periodOf(now, c.budgetStartDay), c.budgetStartDay, now)
        const e = c.expected.snapshot
        expect(s.income).toBeCloseTo(e.income, 2)
        expect(s.fixedExpense + s.variableExpense).toBeCloseTo(e.expense, 2)
        expect(s.unpaidCount).toBe(e.unpaidCount)
        expect(s.unpaidReserve).toBeCloseTo(e.unpaidReserve, 2)
        expect(s.savingsAllocated).toBeCloseTo(e.savingsFromBudget, 2)
        expect(s.safeToSpend).toBeCloseTo(e.safeToSpend, 2)
      })

      it('yaklaşan ödemeler', () => {
        const up = upcomingPayments(items, c.horizonDays, now, c.budgetStartDay)
        expect(up.map((u) => ({ key: u.key, due: ymd(u.dueMillis) }))).toEqual(c.expected.upcoming)
      })

      it('otomatik tekrar kayıtları', () => {
        const ids = pendingRecurringOccurrences(c.transactions.map(toTransaction), now, c.budgetStartDay).map((t) => t.id)
        expect([...ids].sort()).toEqual([...c.expected.autoRecordIds].sort())
      })
    })
  }
})
