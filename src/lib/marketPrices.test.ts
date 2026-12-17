import { describe, expect, it } from 'vitest'
import {
  type PriceEntry,
  CHAINS,
  chainDisplayName,
  chainKey,
  dayIndexOf,
  daysAgo,
  groupByProduct,
  indexKey,
  monthKeyOf,
  productKey,
  scanAllowance,
  searchPrefix,
  visiblePrices,
} from './marketPrices'

describe('productKey (spec deneme vektörleri)', () => {
  it.each([
    ['SÜT 1 LT', 'sut-1-l'],
    ['Süt 1L', 'sut-1-l'],
    ['YUMURTA 10LU', 'yumurta-10-li'],
    ["Yumurta 10'lu", 'yumurta-10-li'],
    ['ZEYTİNYAĞI 2L', 'zeytinyagi-2-l'],
    ['Çay 1000 gr', 'cay-1000-g'],
    ['IRMIK', 'irmik'],
    ['Pınar Süt 1,5 Lt', 'pinar-sut-1-5-l'],
  ])('%s → %s', (name, key) => {
    expect(productKey(name)).toBe(key)
  })

  it('boş ad geçersiz', () => {
    expect(productKey('  ')).toBeNull()
    expect(productKey('')).toBeNull()
    expect(productKey('!!')).toBeNull()
  })

  it('birim eşleme ve x parçası', () => {
    expect(productKey('Un 5 KİLO')).toBe('un-5-kg')
    expect(productKey('Peçete 3 x 100 AD')).toBe('pecete-3-100-adet')
    expect(productKey('Makarna 500GRAM')).toBe('makarna-500-g')
  })

  it('80 karakteri aşınca son tam parçada keser', () => {
    const key = productKey('cikolata '.repeat(12))!
    expect(key.length).toBeLessThanOrEqual(80)
    expect(key.endsWith('-')).toBe(false)
    expect(key.split('-').every((p) => p === 'cikolata')).toBe(true)
  })
})

describe('zincir', () => {
  it('bilinen zincir kimliği aynen', () => {
    expect(chainKey('migros', null)).toBe('migros')
    expect(chainKey('tarim-kredi')).toBe('tarim-kredi')
  })

  it('diğer market: x- + ad anahtarı, en çok 40 karakter', () => {
    expect(chainKey(null, 'Köşe Bakkalı')).toBe('x-kose-bakkali')
    const long = chainKey(null, 'Çok Uzun Adlı Mahalle Marketi Ve Şarküteri Ltd')!
    expect(long.length).toBeLessThanOrEqual(40)
    expect(long.startsWith('x-')).toBe(true)
    expect(long.endsWith('-')).toBe(false)
    expect(chainKey(null, '  ')).toBeNull()
  })

  it('görünen adlar', () => {
    expect(CHAINS).toHaveLength(13)
    expect(chainDisplayName('bim', null)).toBe('BİM')
    expect(chainDisplayName('sok', null)).toBe('ŞOK')
    expect(chainDisplayName('mopas', null)).toBe('Mopaş')
    expect(chainDisplayName('onur', null)).toBe('Onur Market')
    expect(chainDisplayName('x-kose-bakkali', 'Köşe Bakkalı')).toBe('Köşe Bakkalı')
    expect(chainDisplayName('x-kose-bakkali', null)).toBeNull()
  })

  it('indeks anahtarı', () => {
    expect(indexKey('bim', 'sut-1-l')).toBe('bim__sut-1-l')
  })
})

describe('tarama hakkı', () => {
  const dec = Date.UTC(2026, 11, 17, 12)
  const base = { earned: 0, spent: 0, dayIndex: 0, dayLabels: 0, monthKey: 0, monthUsed: 0 }

  it('ay anahtarı UTC yıl*100+ay', () => {
    expect(monthKeyOf(dec)).toBe(202612)
    expect(monthKeyOf(Date.UTC(2027, 0, 1, 0, 0))).toBe(202701)
    // UTC'de hâlâ 31 Aralık.
    expect(monthKeyOf(Date.UTC(2026, 11, 31, 23, 59))).toBe(202612)
    expect(dayIndexOf(Date.UTC(1970, 0, 2, 5))).toBe(1)
  })

  it('belge yoksa tam ücretsiz hak', () => {
    expect(scanAllowance(null, dec, 10)).toEqual({ unlimited: false, free: 10, earned: 0, total: 10 })
  })

  it('bu ayın kullanımı ve kazanılan haklar', () => {
    const s = { ...base, monthKey: 202612, monthUsed: 3, earned: 5, spent: 2 }
    expect(scanAllowance(s, dec, 10)).toEqual({ unlimited: false, free: 7, earned: 3, total: 10 })
  })

  it('geçen ayın kullanımı sayılmaz; ücretsiz eksiye düşmez', () => {
    expect(scanAllowance({ ...base, monthKey: 202611, monthUsed: 10 }, dec, 10)).toMatchObject({ free: 10, total: 10 })
    expect(scanAllowance({ ...base, monthKey: 202612, monthUsed: 12, earned: 1 }, dec, 10)).toMatchObject({ free: 0, earned: 1, total: 1 })
  })

  it('null sınırsız', () => {
    expect(scanAllowance({ ...base, monthKey: 202612, monthUsed: 99 }, dec, null)).toEqual({ unlimited: true })
  })
})

describe('fiyat listesi', () => {
  const now = Date.UTC(2026, 11, 17, 12)
  const day = 86_400_000
  const entry = (chain: string, price: number, ageDays = 1, extra: Partial<PriceEntry> = {}): PriceEntry => ({
    key: `${chain}__sut-1-l`,
    chain,
    productKey: 'sut-1-l',
    productName: 'Süt 1 L',
    storeName: null,
    price,
    currency: 'TRY',
    observedAt: now - ageDays * day,
    count: 1,
    ...extra,
  })

  it('ucuzdan pahalıya sıralar', () => {
    expect(visiblePrices([entry('bim', 32), entry('a101', 29.5), entry('migros', 34)], now).map((e) => e.chain)).toEqual(['a101', 'bim', 'migros'])
  })

  it('3+ zincirde medyanın 0,5x–2x dışını eler', () => {
    const list = [entry('bim', 30), entry('a101', 32), entry('migros', 34), entry('sok', 3.2), entry('file', 90)]
    expect(visiblePrices(list, now).map((e) => e.chain)).toEqual(['bim', 'a101', 'migros'])
  })

  it('2 zincirde eleme yapılmaz', () => {
    expect(visiblePrices([entry('bim', 30), entry('sok', 3)], now)).toHaveLength(2)
  })

  it('90 günden eski kaydı gizler', () => {
    const list = [entry('bim', 30, 91), entry('a101', 31, 89)]
    expect(visiblePrices(list, now).map((e) => e.chain)).toEqual(['a101'])
  })

  it('eski kayıt medyana katılmaz', () => {
    // Eski iki kayıt atılınca 2 zincir kalır, eleme yapılmaz.
    const list = [entry('bim', 30, 100), entry('a101', 31, 100), entry('migros', 32), entry('sok', 100)]
    expect(visiblePrices(list, now).map((e) => e.chain)).toEqual(['migros', 'sok'])
  })

  it('ürüne göre toplar, fiyatı kalmayan ürünü atar', () => {
    const list = [
      entry('bim', 30),
      entry('a101', 28),
      entry('bim', 50, 120, { key: 'bim__cay-1000-g', productKey: 'cay-1000-g', productName: 'Çay 1000 g' }),
    ]
    const groups = groupByProduct(list, now)
    expect(groups).toHaveLength(1)
    expect(groups[0]!.prices[0]!.chain).toBe('a101')
  })

  it('gün farkı yerel takvime göre', () => {
    const n = new Date(2026, 11, 17, 9).getTime()
    expect(daysAgo(new Date(2026, 11, 17, 1).getTime(), n)).toBe(0)
    expect(daysAgo(new Date(2026, 11, 16, 23).getTime(), n)).toBe(1)
    expect(daysAgo(new Date(2026, 11, 14, 12).getTime(), n)).toBe(3)
    expect(daysAgo(n + day, n)).toBe(0)
  })

  it('arama ön eki', () => {
    expect(searchPrefix('Süt 1')).toBe('sut-1')
    expect(searchPrefix('s')).toBeNull()
    expect(searchPrefix('  ')).toBeNull()
  })
})
