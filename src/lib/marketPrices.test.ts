import { describe, expect, it } from 'vitest'
import {
  type PriceEntry,
  type PriceReport,
  cityKey,
  filterSearchResults,
  matchWord,
  monthKey,
  priceTokens,
  searchMonths,
  searchPlan,
  searchWords,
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

describe('searchWords (spec EK 2)', () => {
  it.each([
    ['PINAR SUT 1L YAGLI', ['pinar', 'sut', 'yagli']],
    ['Süt', ['sut']],
    ["Yumurta 10'lu", ['yumurta']],
    ['Ekmek 350 gr', ['ekmek']],
    ['Su 5 L', ['su']],
    ['ZEYTİNYAĞI 2L', ['zeytinyagi']],
    ['süt SÜT ayran', ['sut', 'ayran']],
    ['a 6x pk pkt adet ml cl kg lu li', []],
    ['  ', []],
  ])('%s → %j', (name, words) => {
    expect(searchWords(name)).toEqual(words)
  })

  it('en çok 8 kelime', () => {
    expect(searchWords('aa bb cc dd ee ff gg hh ii jj')).toEqual(['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg', 'hh'])
  })
})

describe('cityKey ve monthKey', () => {
  it('şehir anahtarı productKey ile aynı; boş → null', () => {
    expect(cityKey('İstanbul')).toBe('istanbul')
    expect(cityKey('Şanlıurfa')).toBe('sanliurfa')
    expect(cityKey('')).toBeNull()
    expect(cityKey('  ')).toBeNull()
    expect(cityKey(null)).toBeNull()
    expect(cityKey(undefined)).toBeNull()
  })

  it('UTC yıl*100+ay', () => {
    expect(monthKey(Date.UTC(2026, 11, 17))).toBe(202612)
    expect(monthKey(Date.UTC(2027, 0, 1))).toBe(202701)
    expect(searchMonths(Date.UTC(2027, 0, 15))).toEqual([202701, 202612])
    expect(searchMonths(Date.UTC(2026, 11, 31, 23))).toEqual([202612, 202611])
  })
})

describe('priceTokens (spec örneği)', () => {
  const dec = Date.UTC(2026, 11, 17, 10)

  it('şehirli', () => {
    expect(priceTokens('PINAR SUT 1L YAGLI', 'İstanbul', dec)).toEqual([
      '202612:pin', '202612:istanbul:pin',
      '202612:sut', '202612:istanbul:sut',
      '202612:yag', '202612:istanbul:yag',
    ])
  })

  it('şehirsiz, kısa kelimenin kökü kendisi, tekrarlar atılır', () => {
    expect(priceTokens('Su 5 L', null, dec)).toEqual(['202612:su'])
    expect(priceTokens('Süt', '', dec)).toEqual(['202612:sut'])
    expect(priceTokens('Yoğurt yoğun', null, dec)).toEqual(['202612:yog'])
  })

  it('ay observedAt’in UTC ayı; en çok 40', () => {
    expect(priceTokens('Süt', null, Date.UTC(2026, 10, 30, 23, 30))).toEqual(['202611:sut'])
    const many = Array.from({ length: 8 }, (_, i) => `kelime${String.fromCharCode(97 + i)}x`).join(' ')
    expect(priceTokens(many, 'Ankara', dec).length).toBeLessThanOrEqual(40)
  })
})

describe('matchWord (spec testleri)', () => {
  it.each([
    ['sut', 'sut', true],
    ['yogurt', 'yogrt', true],
    ['yog', 'yogurt', true],
    ['sut', 'sucuk', false],
    ['peynir', 'pynr', true],
    ['su', 'sut', true],
    ['sutlac', 'sut', true],
    ['ekmek', 'sut', false],
    ['yogrt', 'yogurt', true],
    ['kr', 'kasar', false],
  ])('matchWord(%s, %s) = %s', (qw, dw, ok) => {
    expect(matchWord(qw, dw)).toBe(ok)
  })
})

describe('searchPlan', () => {
  const now = Date.UTC(2026, 11, 17)

  it('ana kelime en uzun kelime; bu ay ve geçen ay', () => {
    expect(searchPlan('süt yağlı', 'İstanbul', now)).toEqual({
      words: ['sut', 'yagli'],
      cityTokens: ['202612:istanbul:yag', '202611:istanbul:yag'],
      globalTokens: ['202612:yag', '202611:yag'],
    })
  })

  it('şehir yoksa yalnız genel sorgu; kelime yoksa null', () => {
    expect(searchPlan('Süt 1 L', null, now)).toEqual({
      words: ['sut'],
      cityTokens: null,
      globalTokens: ['202612:sut', '202611:sut'],
    })
    expect(searchPlan('1 L', 'Ankara', now)).toBeNull()
    expect(searchPlan('', 'Ankara', now)).toBeNull()
  })
})

describe('filterSearchResults', () => {
  const now = Date.UTC(2026, 11, 17, 12)
  const day = 86_400_000
  const r = (id: string, over: Partial<PriceReport>): PriceReport => ({
    id,
    productKey: 'pinar-sut-1-l-yagli',
    productName: 'PINAR SUT 1L YAGLI',
    price: 50,
    currency: 'TRY',
    chain: 'migros',
    storeName: null,
    city: null,
    source: 'receipt',
    observedAt: now - day,
    ...over,
  })

  it('30 günden eskiler ve eşleşmeyenler atılır; zincir+ürün başına en yeni; ucuzdan pahalıya', () => {
    const out = filterSearchResults(
      [
        r('a', { price: 55, observedAt: now - 3 * day }),
        r('b', { price: 60, observedAt: now - day }), // aynı zincir+ürün, daha yeni → bu kalır
        r('c', { chain: 'bim', price: 48 }),
        r('d', { chain: 'a101', price: 30, observedAt: now - 31 * day }), // eski
        r('e', { chain: 'sok', productKey: 'sucuk', productName: 'Sucuk 250 g', price: 10 }), // eşleşmez
      ],
      ['sut'],
      now,
    )
    expect(out.map((x) => x.id)).toEqual(['c', 'b'])
  })

  it('sorgunun her kelimesi eşleşmeli (kısaltmalar dahil)', () => {
    const reports = [r('a', {}), r('b', { chain: 'bim', productKey: 'sut-yarim', productName: 'Süt yarım yağlı' })]
    expect(filterSearchResults(reports, ['sut', 'yagli'], now).map((x) => x.id)).toEqual(['a', 'b'])
    expect(filterSearchResults(reports, ['sut', 'yarim'], now).map((x) => x.id)).toEqual(['b'])
    expect(filterSearchResults([r('y', { productName: 'YOGRT 500G', productKey: 'yogrt-500-g' })], ['yogurt'], now)).toHaveLength(1)
  })

  it('en çok 50 satır', () => {
    const many = Array.from({ length: 70 }, (_, i) => r(`r${i}`, { chain: `x-m${i}`, price: 100 - i }))
    const out = filterSearchResults(many, ['sut'], now)
    expect(out).toHaveLength(50)
    expect(out[0]!.price).toBe(31)
  })
})
