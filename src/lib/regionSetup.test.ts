import { describe, expect, it } from 'vitest'
import { CURRENCIES } from './currency'
import { needsRegionSetup, pinnedFirst } from './regionSetup'

describe('ilk açılış bölge sorusu', () => {
  it('ilk seçim en üste alınır, kalanı sırasını korur', () => {
    expect(pinnedFirst([1, 2, 3], 3)).toEqual([3, 1, 2])
    expect(pinnedFirst([1, 2, 3], 9)).toEqual([1, 2, 3])
    expect(pinnedFirst([1, 2, 3], null)).toEqual([1, 2, 3])
    const codes = pinnedFirst(CURRENCIES, { code: 'TRY' } as (typeof CURRENCIES)[number], (a, b) => a.code === b.code).map((c) => c.code)
    expect(codes[0]).toBe('TRY')
    expect(codes.slice(1)).toEqual(CURRENCIES.map((c) => c.code).filter((c) => c !== 'TRY'))
  })

  it('yalnızca hiç verisi ve ayarı olmayan hesaba sorulur', () => {
    const fresh = { settingsDocExists: false, loaded: true, transactionCount: 0, hasBudget: false, contributionCount: 0 }
    expect(needsRegionSetup(fresh)).toBe(true)
    // Sunucu yanıtı gelmeden (yalnızca önbellek) sorulmaz.
    expect(needsRegionSetup({ ...fresh, settingsDocExists: null })).toBe(false)
    expect(needsRegionSetup({ ...fresh, settingsDocExists: true })).toBe(false)
    expect(needsRegionSetup({ ...fresh, loaded: false })).toBe(false)
    expect(needsRegionSetup({ ...fresh, transactionCount: 3 })).toBe(false)
    expect(needsRegionSetup({ ...fresh, hasBudget: true })).toBe(false)
    expect(needsRegionSetup({ ...fresh, contributionCount: 1 })).toBe(false)
  })
})
