import { describe, expect, it } from 'vitest'
import { COUNTRIES, countryForLanguages } from './countries'
import { amountInput, csvAmount, csvFormat, formatMoney, moneyInput, parseAmount, roundToCurrency } from './format'
import { browserDefaultSettings, settingsFromDoc } from './model'

// Intl boşluk olarak NBSP (U+00A0) kullanır; karşılaştırmada düz boşluğa çevrilir.
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('pazarlara göre tutar gösterimi', () => {
  it('sembolün yeri ve boşluğu ülkenin kuralına uyar', () => {
    expect(formatMoney(1234.56, 'TRY', 'tr-TR')).toBe('₺1.234,56')
    expect(plain(formatMoney(1234.56, 'BRL', 'pt-BR'))).toBe('R$ 1.234,56')
    expect(plain(formatMoney(1234.56, 'PLN', 'pl-PL'))).toBe('1 234,56 zł')
    expect(formatMoney(1234.56, 'GBP', 'en-GB')).toBe('£1,234.56')
    expect(formatMoney(1234.56, 'USD', 'en-US')).toBe('$1,234.56')
  })
  it('eksi tutar ve sıfır basamaklı birim', () => {
    expect(formatMoney(-1234.5, 'TRY', 'tr-TR')).toBe('-₺1.234,50')
    expect(formatMoney(1234.56, 'JPY', 'en-US')).toBe('¥1,235')
    expect(formatMoney(5, 'USD', 'en-US', true)).toBe('•••••')
  })
})

describe('pazarlara göre tutar girişi', () => {
  it('Türkiye, Brezilya ve Polonya biçimleri', () => {
    expect(parseAmount('1.234,56', 'tr-TR')).toBe(1234.56)
    expect(parseAmount('1.500', 'tr-TR')).toBe(1500)
    expect(parseAmount('R$ 1.234,56', 'pt-BR')).toBe(1234.56)
    expect(parseAmount('1.234.567,89', 'pt-BR')).toBe(1234567.89)
    expect(parseAmount('1 234,56', 'pl-PL')).toBe(1234.56)
    expect(parseAmount('1 234,56', 'pl-PL')).toBe(1234.56)
    expect(parseAmount('1 234,56 zł', 'pl-PL')).toBe(1234.56)
  })
  it('ABD ve İngiltere biçimleri ölçek kaymadan okunur', () => {
    expect(parseAmount('1,234.56', 'en-US')).toBe(1234.56)
    expect(parseAmount('£1,234.56', 'en-GB')).toBe(1234.56)
    expect(parseAmount('1,500', 'en-US')).toBe(1500)
    expect(parseAmount('1,234,567', 'en-GB')).toBe(1234567)
    expect(parseAmount('12.50', 'en-US')).toBe(12.5)
    // Ondalık ayırıcı olarak virgül de kabul edilir (binlik grubu değilse).
    expect(parseAmount('12,5', 'en-US')).toBe(12.5)
  })
  it('üç ondalıklı ya da sıfırla başlayan giriş binlik sayılmaz', () => {
    expect(parseAmount('0.125', 'tr-TR')).toBe(0.125)
    expect(parseAmount('0,125', 'en-US')).toBe(0.125)
  })
  it('geçersiz girişler', () => {
    expect(parseAmount('', 'en-US')).toBeNaN()
    expect(parseAmount('abc', 'pl-PL')).toBeNaN()
    expect(parseAmount('12a3', 'tr-TR')).toBeNaN()
  })
  it('düzenleme alanı ülkenin ayırıcılarıyla dolar ve geri okunur', () => {
    expect(amountInput(1250.5, 'en-US')).toBe('1,250.5')
    expect(amountInput(1250.5, 'pt-BR')).toBe('1.250,5')
    for (const loc of ['tr-TR', 'pt-BR', 'pl-PL', 'en-US', 'en-GB']) expect(parseAmount(amountInput(1250.75, loc), loc)).toBe(1250.75)
  })
  it('tutar alanı binlik ayırıcıyı korur (60.000,00 → 60000,00 hatası)', () => {
    expect(moneyInput(60000, 'tr-TR', 'TRY')).toBe('60.000,00')
    expect(moneyInput(60000, 'en-US', 'USD')).toBe('60,000.00')
    expect(moneyInput(60000, 'tr-TR', 'JPY')).toBe('60.000')
    expect(amountInput(60000, 'tr-TR')).toBe('60.000')
    expect(parseAmount('60.000,00', 'tr-TR')).toBe(60000)
    expect(parseAmount('60000,00', 'tr-TR')).toBe(60000)
    expect(parseAmount('60,000.00', 'tr-TR')).toBe(60000)
    expect(parseAmount('60,000.00', 'en-US')).toBe(60000)
    expect(parseAmount('60’000.50', 'de-CH')).toBe(60000.5)
  })
  it('biçimlenen tutar her ülkede aynı değere geri okunur', () => {
    const values = [0.5, 1, 12.34, 999.99, 1000, 1500, 60000, 60000.5, 1234567.89, 100000000]
    for (const { tag } of COUNTRIES) {
      for (const code of ['TRY', 'USD', 'EUR', 'JPY', 'KRW', 'INR', 'CHF']) {
        for (const v of values) {
          const expected = roundToCurrency(v, code)
          if (expected > 0) expect(parseAmount(moneyInput(v, tag, code), tag), `${tag} ${code} ${v}`).toBe(expected)
          expect(parseAmount(amountInput(v, tag), tag), `${tag} ${v}`).toBe(v)
        }
      }
    }
  })
  it('tutar para biriminin ondalığına yuvarlanır', () => {
    expect(roundToCurrency(1234.6, 'JPY')).toBe(1235)
    expect(roundToCurrency(1234.565, 'TRY')).toBe(1234.57)
    expect(roundToCurrency(0.1 + 0.2, 'USD')).toBe(0.3)
  })
  it('CSV ülkenin sayı biçimine uyar', () => {
    expect(csvFormat('tr-TR')).toEqual({ delimiter: ';', decimal: ',' })
    expect(csvFormat('en-US')).toEqual({ delimiter: ',', decimal: '.' })
    expect(csvAmount(1234.5, ',')).toBe('1234,50')
    expect(csvAmount(1e7, '.')).toBe('10000000.00')
  })
})

describe('tarayıcı dilinden varsayılan ülke', () => {
  it('pazar ülkeleri doğru para birimiyle seçilir', () => {
    expect(countryForLanguages(['pt-BR', 'pt'])).toMatchObject({ tag: 'pt-BR', currency: 'BRL' })
    expect(countryForLanguages(['pt'])).toMatchObject({ tag: 'pt-BR', currency: 'BRL' })
    expect(countryForLanguages(['pl'])).toMatchObject({ tag: 'pl-PL', currency: 'PLN' })
    expect(countryForLanguages(['en-GB', 'en'])).toMatchObject({ tag: 'en-GB', currency: 'GBP' })
    expect(countryForLanguages(['en'])).toMatchObject({ tag: 'en-US', currency: 'USD' })
    expect(countryForLanguages(['tr'])).toMatchObject({ tag: 'tr-TR', currency: 'TRY' })
    expect(countryForLanguages(['xx', 'tlh'])).toMatchObject({ tag: 'en-US', currency: 'USD' })
  })
  it('bulutta ayar yoksa tarayıcı varsayılanı, varsa bulut geçerli', () => {
    const br = browserDefaultSettings(['pt-BR'])
    expect(settingsFromDoc(undefined, br)).toMatchObject({ country: 'pt-BR', mainCurrency: 'BRL' })
    expect(settingsFromDoc({ mainCurrency: 'TRY', country: 'tr-TR' }, br)).toMatchObject({ country: 'tr-TR', mainCurrency: 'TRY' })
  })
})

describe('İtalya', () => {
  it('euro sembolü sonda, nokta binlik, virgül ondalık', () => {
    expect(plain(formatMoney(1234.56, 'EUR', 'it-IT'))).toBe('1.234,56 €')
    expect(plain(formatMoney(12.5, 'EUR', 'it-IT'))).toBe('12,50 €')
  })

  it('İtalyan biçimli giriş ölçek kaymadan okunur', () => {
    expect(parseAmount('1.234,56 €', 'it-IT')).toBeCloseTo(1234.56)
    expect(parseAmount('1.500', 'it-IT')).toBe(1500)
    expect(parseAmount('12,5', 'it-IT')).toBeCloseTo(12.5)
    expect(parseAmount(amountInput(1250.5, 'it-IT'), 'it-IT')).toBeCloseTo(1250.5)
  })

  it('İtalyanca tarayıcı İtalya ve euro ile başlar', () => {
    expect(countryForLanguages(['it-IT'])?.tag).toBe('it-IT')
    expect(countryForLanguages(['it'])?.tag).toBe('it-IT')
  })
})
