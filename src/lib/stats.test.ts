import { describe, expect, it } from 'vitest'
import { periodRange } from './period'
import { cumulativeSpending } from './stats'

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime()
const tx = (ts: number, amount: number | null, type: 'EXPENSE' | 'INCOME' | 'TRANSFER' = 'EXPENSE') => ({
  type, categoryId: 'c', timestamp: ts, mainAmount: amount,
})

describe('birikimli harcama', () => {
  const range = periodRange({ year: 2026, month: 11 }, 1)

  it('günlere göre toplar; gelir, transfer ve kuru olmayan kayıtları saymaz', () => {
    const items = [
      tx(at(2026, 11, 1), 100), tx(at(2026, 11, 1, 23), 50), tx(at(2026, 11, 3), 25),
      tx(at(2026, 11, 2), 999, 'INCOME'), tx(at(2026, 11, 2), 999, 'TRANSFER'), tx(at(2026, 11, 2), null),
      tx(at(2026, 10, 30), 999), tx(at(2027, 0, 1, 0), 999),
    ]
    const c = cumulativeSpending(items, range, 31)
    expect(c).toHaveLength(31)
    expect(c.slice(0, 4)).toEqual([150, 150, 175, 175])
    expect(c[30]).toBe(175)
  })

  it('upToDay ile içinde bulunulan güne kadar keser', () => {
    expect(cumulativeSpending([tx(at(2026, 11, 2), 10)], range, 31, 5)).toEqual([0, 10, 10, 10, 10])
  })

  it('başlangıç günü 15 olan dönemde ilk gün 15. gündür', () => {
    const r = periodRange({ year: 2026, month: 11 }, 15)
    const c = cumulativeSpending([tx(at(2026, 11, 15), 5), tx(at(2027, 0, 14), 7)], r, 31)
    expect(c[0]).toBe(5)
    expect(c[30]).toBe(12)
  })
})
