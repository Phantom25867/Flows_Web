import { describe, expect, it } from 'vitest'
import { CURRENCIES } from './currency'

describe('para birimi seçim sırası', () => {
  it('en çok kullanılandan en aza sıralıdır (Android ve iOS ile aynı)', () => {
    expect(CURRENCIES.map((c) => c.code)).toEqual([
      'USD', 'EUR', 'JPY', 'GBP', 'CNY', 'CHF', 'AUD', 'CAD', 'HKD', 'SGD',
      'INR', 'KRW', 'SEK', 'MXN', 'NZD', 'NOK', 'TWD', 'BRL', 'ZAR', 'PLN',
      'DKK', 'THB', 'ILS', 'IDR', 'AED', 'TRY', 'HUF', 'CLP', 'SAR', 'PHP',
      'MYR', 'COP', 'PEN', 'ARS', 'CZK', 'RON', 'KZT', 'UAH', 'MOP', 'GEL',
      'AZN',
    ])
  })
})
