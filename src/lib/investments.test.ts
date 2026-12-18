import { describe, expect, it } from 'vitest'
import type { AssetTrade } from './model'
import { metalsForCountry, parseTurkishNumber, parseYahooChart, positionOf, priceKey } from './investments'

const trade = (p: Partial<AssetTrade>): AssetTrade => ({
  id: Math.random().toString(36),
  assetId: 'a',
  side: 'BUY',
  quantity: 1,
  unitPrice: 1,
  timestamp: 0,
  accountId: null,
  cashAmount: null,
  note: '',
  ...p,
})

describe('positionOf', () => {
  it('ortalama maliyeti ve gerçekleşen kârı hesaplar', () => {
    const p = positionOf([
      trade({ quantity: 10, unitPrice: 100, timestamp: 1 }),
      trade({ quantity: 10, unitPrice: 200, timestamp: 2 }),
      trade({ side: 'SELL', quantity: 5, unitPrice: 300, timestamp: 3 }),
    ])
    expect(p.quantity).toBe(15)
    expect(p.averageCost).toBe(150)
    expect(p.realizedProfit).toBe(750)
  })

  it('eldekinden fazla satışı eldekiyle sınırlar ve pozisyonu kapatır', () => {
    const p = positionOf([trade({ quantity: 2, unitPrice: 10, timestamp: 1 }), trade({ side: 'SELL', quantity: 5, unitPrice: 15, timestamp: 2 })])
    expect(p.quantity).toBe(0)
    expect(p.averageCost).toBe(0)
    expect(p.realizedProfit).toBe(10)
  })

  it('sıralamayı tarihe göre yapar', () => {
    const p = positionOf([trade({ side: 'SELL', quantity: 1, unitPrice: 20, timestamp: 2 }), trade({ quantity: 1, unitPrice: 10, timestamp: 1 })])
    expect(p.realizedProfit).toBe(10)
  })
})

describe('fiyat yardımcıları', () => {
  it('Türkçe sayıları okur', () => {
    expect(parseTurkishNumber('6.152')).toBe(6152)
    expect(parseTurkishNumber('17.228,71')).toBe(17228.71)
    expect(parseTurkishNumber('')).toBeUndefined()
    expect(parseTurkishNumber(5)).toBeUndefined()
  })

  it('Türkiye ürünleri altinkaynak, diğerleri gold-api kullanır', () => {
    const tr = metalsForCountry('tr-TR')
    expect(tr.length).toBeGreaterThan(0)
    expect(priceKey({ source: 'ALTINKAYNAK', symbol: tr[0].id }).source).toBe('ALTINKAYNAK')
    const global = metalsForCountry('en-US')[0]
    const k = priceKey({ source: 'GOLD_API', symbol: global.id })
    expect(k.source).toBe('GOLD_API')
    expect(priceKey({ source: 'YAHOO', symbol: 'AAPL' })).toEqual({ source: 'YAHOO', symbol: 'AAPL', factor: 1 })
  })

  it('Yahoo yanıtını okur, peni fiyatını sterline çevirir', () => {
    expect(parseYahooChart({ chart: { result: [{ meta: { regularMarketPrice: 200, currency: 'USD', chartPreviousClose: 100 } }] } })).toEqual({
      price: 200,
      currency: 'USD',
      changePercent: 100,
    })
    expect(parseYahooChart({ chart: { result: [{ meta: { regularMarketPrice: 250, currency: 'GBp' } }] } })?.price).toBe(2.5)
    expect(parseYahooChart({})).toBeUndefined()
  })
})
