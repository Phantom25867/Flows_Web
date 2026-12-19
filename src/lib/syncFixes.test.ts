// Cihazlar arası eşitleme düzeltmeleri: bütçenin alan bazında yazılması ve kopya varlıklar
// (Android SyncFixesTest, iOS CloudSyncTests ile aynı kurallar).
import { describe, expect, it } from 'vitest'
import { canonicalAssets } from './investments'
import { budgetPatch, isDismissalId, type Asset, type AssetTrade, type Budget } from './model'

const base: Budget = { categoryLimits: { exp_dining: 500, exp_transport: 300 }, savingsTarget: 1000, savingsCurrent: 100, monthlyLimit: 5000 }

describe('budgetPatch', () => {
  it('yalnızca değişen limiti yazar', () => {
    expect(budgetPatch(base, { ...base, categoryLimits: { ...base.categoryLimits, exp_dining: 650 } })).toEqual({
      set: { 'categoryLimits.exp_dining': 650 },
      remove: [],
    })
  })

  it('kaldırılan limit ve sıfırlanan aylık sınır silinir', () => {
    const patch = budgetPatch(base, { ...base, categoryLimits: { exp_dining: 500, exp_health: 200 }, monthlyLimit: 0 })
    expect(patch).toEqual({ set: { 'categoryLimits.exp_health': 200 }, remove: ['categoryLimits.exp_transport', 'monthlyLimit'] })
  })

  it('değişiklik yoksa boş, güvensiz anahtarda null', () => {
    expect(budgetPatch(base, base)).toEqual({ set: {}, remove: [] })
    expect(budgetPatch(base, { ...base, categoryLimits: { ...base.categoryLimits, 'a.b': 5 } })).toBeNull()
  })
})

const asset = (id: string, createdAt: number, symbol = 'bitcoin', currencyCode = 'TRY'): Asset => ({
  id, kind: 'CRYPTO', source: 'COINGECKO', symbol, name: symbol, unit: 'COIN', currencyCode, sortOrder: 0, createdAt,
})
const trade = (id: string, assetId: string): AssetTrade => ({
  id, assetId, side: 'BUY', quantity: 1, unitPrice: 100, timestamp: 1, accountId: null, cashAmount: null, note: '',
})

describe('canonicalAssets', () => {
  it('kopya listeden çıkar, alım/satımları en eski varlığa bağlanır', () => {
    const r = canonicalAssets([asset('b', 200), asset('a', 100), asset('e', 50, 'ethereum')], [trade('t1', 'b'), trade('t2', 'a')])
    expect(r.assets.map((x) => x.id)).toEqual(['a', 'e'])
    expect(r.trades.map((x) => x.assetId)).toEqual(['a', 'a'])
    expect(r.aliases.get('b')).toBe('a')
  })

  it('eşit tarihte en küçük kimlik asıl, farklı birim kopya sayılmaz', () => {
    expect(canonicalAssets([asset('z', 1), asset('m', 1)], []).assets.map((x) => x.id)).toEqual(['m'])
    expect(canonicalAssets([asset('a', 1), asset('b', 2, 'bitcoin', 'USD')], []).assets).toHaveLength(2)
  })
})

describe('isDismissalId', () => {
  it('yalnızca otomatik kayıt kimlikleri', () => {
    expect(isDismissalId('auto_rent_20261201')).toBe(true)
    expect(isDismissalId('rent_20261201')).toBe(false)
    expect(isDismissalId('auto_a/b')).toBe(false)
  })
})
