import { describe, expect, it } from 'vitest'
import {
  type SokProduct,
  REFRESH_DAYS,
  disallowedPaths,
  flightText,
  isDisallowed,
  listingUrl,
  looksBlocked,
  newReportId,
  parseListingPage,
  parsePrice,
  shouldWrite,
  toPriceDocs,
} from './sok'

const DAY = 86_400_000

/** ŞOK sayfalarındaki gibi: Next.js akışı birkaç push parçasına bölünmüş. */
function page(flight: string, title = 'Market - ŞOK'): string {
  const mid = Math.floor(flight.length / 2)
  const push = (s: string) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`
  return `<html><head><title>${title}</title></head><body><h1>Market</h1>${push(flight.slice(0, mid))}${push(
    flight.slice(mid),
  )}</body></html>`
}

const item = (id: string, name: string, discounted: number, original: number, extra: object = {}) => ({
  id: `${id}.1.1.13412`,
  product: {
    id,
    name,
    brand: { id: 1, code: 'x', name: 'MİS' },
    path: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-p-${id}`,
    stockUnit: 'EACH',
  },
  hasStock: true,
  prices: {
    discounted: { value: discounted, text: String(discounted), currency: 'TRY', symbol: '₺' },
    original: { value: original, text: String(original), currency: 'TRY', symbol: '₺' },
  },
  ...extra,
})

const listing = (results: unknown[], pageInfo = { size: 20, totalElements: 41, totalPages: 3, number: 1 }) =>
  `0:["$","div",null,{}]\nd:["$","$L1b","cat=10",{"initialSearchResult":${JSON.stringify({
    skuGroup: null,
    results,
    facets: [],
    page: pageInfo,
  })}}]\n`

describe('parseListingPage', () => {
  it('ürünleri, fiyatı, indirimi ve sayfa bilgisini çıkarır', () => {
    const html = page(
      listing([
        item('6044', 'Mis Sut 1 L', 65, 65),
        item('8739', 'Peki Kek 200 g', 29.5, 35),
        item('9', 'Bitmis Urun', 10, 10, { hasStock: false }),
      ]),
    )
    const r = parseListingPage(html)!
    expect(r.page).toBe(2)
    expect(r.totalPages).toBe(3)
    expect(r.totalElements).toBe(41)
    expect(r.products).toHaveLength(3)
    expect(r.products[0]).toEqual({
      id: '6044',
      url: 'https://www.sokmarket.com.tr/mis-sut-1-l-p-6044',
      name: 'Mis Sut 1 L',
      brand: 'MİS',
      price: 65,
      regularPrice: null,
      currency: 'TRY',
      inStock: true,
    })
    expect(r.products[1]).toMatchObject({ price: 29.5, regularPrice: 35 })
    expect(r.products[2]!.inStock).toBe(false)
  })

  it('akıştaki "$1e" başvurularını çözer', () => {
    const it0 = item('6044', 'Mis Sut 1 L', 65, 65)
    const withRefs = { ...it0, prices: '$1e', product: { ...it0.product, brand: '$2a' } }
    const flight =
      listing([withRefs]) +
      '1e:{"discounted":{"value":62.5,"currency":"TRY"},"original":"$1f"}\n' +
      '1f:{"value":65,"currency":"TRY"}\n' +
      '2a:{"id":6,"code":"mis","name":"MİS"}\n'
    const p = parseListingPage(page(flight))!.products[0]!
    expect(p).toMatchObject({ price: 62.5, regularPrice: 65, brand: 'MİS' })
  })

  it('fiyatı ya da adı olmayan kaydı atlar', () => {
    const bad = { ...item('1', 'Ad', 5, 5), prices: { discounted: { value: 0 }, original: {} } }
    const noName = { ...item('2', 'X', 5, 5), product: { path: 'x-p-2' } }
    const r = parseListingPage(page(listing([bad, noName, item('3', 'Iyi Urun', 5, 5)])))!
    expect(r.products.map((p) => p.id)).toEqual(['3'])
  })

  it('ürün verisi yoksa null (site değişmiş)', () => {
    expect(parseListingPage(page('0:["$","div",null,{}]\n'))).toBeNull()
    expect(parseListingPage('<html><body>boş</body></html>')).toBeNull()
  })

  it('akış metnini parçalardan birleştirir', () => {
    expect(flightText(page('abc"def\\ghi'))).toBe('abc"def\\ghi')
  })
})

describe('listingUrl', () => {
  it('ilk sayfada sorgu yok, sonrakilerde ?page=N', () => {
    expect(listingUrl(1)).toBe('https://www.sokmarket.com.tr/market-c-10')
    expect(listingUrl(2)).toBe('https://www.sokmarket.com.tr/market-c-10?page=2')
  })
})

describe('robots.txt', () => {
  const robots = 'User-agent: *\nDisallow: /arama\n\nUser-agent: BadBot\nDisallow: /\nSitemap: https://x/s.xml\n'
  it('yalnız * grubunun yasaklarını alır', () => {
    expect(disallowedPaths(robots)).toEqual(['/arama'])
  })
  it('önek, joker ve $ eşleşmesi', () => {
    expect(isDisallowed('/arama?q=sut', ['/arama'])).toBe(true)
    expect(isDisallowed('/market-c-10?page=2', ['/arama'])).toBe(false)
    expect(isDisallowed('/x?sort=a', ['/*?sort='])).toBe(true)
    expect(isDisallowed('/a.pdf', ['/*.pdf$'])).toBe(true)
    expect(isDisallowed('/a.pdf?x', ['/*.pdf$'])).toBe(false)
  })
})

describe('looksBlocked', () => {
  it('normal sayfadaki recaptcha anahtarını engel saymaz', () => {
    expect(looksBlocked(page('{"GOOGLE_RECAPTCHA_API_KEY_V3":"abc"}'))).toBe(false)
  })
  it('denetim sayfalarını tanır', () => {
    expect(looksBlocked('<title>Just a moment...</title>')).toBe(true)
    expect(looksBlocked('<div class="g-recaptcha" data-sitekey="x"></div>')).toBe(true)
    expect(looksBlocked('<script src="/cdn-cgi/challenge-platform/h/b/orchestrate"></script>')).toBe(true)
  })
})

describe('parsePrice', () => {
  it.each([
    ['17,95₺', 17.95],
    ['1.249,90 ₺', 1249.9],
    ['1.250', 1250],
    ['17.95', 17.95],
    [65, 65],
    [0, null],
    ['', null],
    [null, null],
  ])('%s → %s', (v, want) => expect(parsePrice(v)).toBe(want))
})

const product: SokProduct = {
  id: '6044',
  url: 'https://www.sokmarket.com.tr/mis-sut-1-l-p-6044',
  name: 'Mis Pastörize Doğal İçme Sütü 1 L',
  brand: 'MİS',
  price: 65,
  regularPrice: null,
  currency: 'TRY',
  inStock: true,
}

describe('toPriceDocs', () => {
  it('Flows prices + priceIndex belgelerine eşler', () => {
    const now = Date.UTC(2026, 11, 18, 6)
    const { report, index } = toPriceDocs(product, now, 'R'.repeat(20))!
    expect(report).toEqual({
      id: 'R'.repeat(20),
      productKey: 'mis-pastorize-dogal-icme-sutu-1-l',
      productName: 'Mis Pastörize Doğal İçme Sütü 1 L',
      price: 65,
      currency: 'TRY',
      chain: 'sok',
      storeName: null,
      city: null,
      source: 'site',
      observedAt: now,
      tokens: ['202612:mis', '202612:pas', '202612:dog', '202612:icm', '202612:sut'],
    })
    expect(index).toEqual({
      key: 'sok__mis-pastorize-dogal-icme-sutu-1-l',
      productKey: 'mis-pastorize-dogal-icme-sutu-1-l',
      productName: 'Mis Pastörize Doğal İçme Sütü 1 L',
      price: 65,
      currency: 'TRY',
      chain: 'sok',
      storeName: null,
      observedAt: now,
      lastReportId: 'R'.repeat(20),
    })
  })
})

describe('shouldWrite', () => {
  const now = Date.UTC(2026, 11, 18)
  it('kayıt yoksa, fiyat değiştiyse ya da kayıt eskiyse yazar', () => {
    expect(shouldWrite(null, product, now)).toBe(true)
    expect(shouldWrite({ price: 60, currency: 'TRY', observedAt: now - DAY }, product, now)).toBe(true)
    expect(shouldWrite({ price: 65, currency: 'TRY', observedAt: now - REFRESH_DAYS * DAY }, product, now)).toBe(true)
  })
  it('fiyat aynı ve kayıt yeniyse yazmaz', () => {
    expect(shouldWrite({ price: 65, currency: 'TRY', observedAt: now - DAY }, product, now)).toBe(false)
  })
})

describe('newReportId', () => {
  it('20 karakter [A-Za-z0-9]', () => {
    expect(newReportId()).toMatch(/^[A-Za-z0-9]{20}$/)
  })
})
