import { beforeAll, describe, expect, it } from 'vitest'
import { setDictionary } from '../i18n'
import trDict from '../i18n/locales/tr.json'
import { mergeCategories, categoryIdByName } from './categories'
import { convert } from './currency'
import { parseAmount } from './format'
import {
  fullName,
  splitName,
  budgetFromDoc,
  budgetToDoc,
  cssColor,
  isLegacyWebDoc,
  legacyToTransaction,
  settingsFromDoc,
  settingsPatchToDoc,
  transactionFromDoc,
  transactionToDoc,
  type Transaction,
} from './model'
import { periodLabel, periodOf, periodRange, shift } from './period'
import { summarize } from './stats'

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: 't1', title: 'Market', amount: 145.5, currencyCode: 'TRY', type: 'EXPENSE', categoryId: 'exp_dining',
  subCategoryId: null, accountId: 'default', timestamp: new Date(2026, 11, 13, 10).getTime(), note: '',
  paymentMethod: 'CREDIT_CARD', isAiScanned: false, isRecurring: false, recurringPeriod: null,
  recurringDayOfWeek: 1, recurringDayOfMonth: 1, recurringId: null, ...over,
})

// Metin beklentileri Türkçe arayüze göre yazıldı.
beforeAll(() => setDictionary('tr', trDict))

describe('işlem dönüşümü', () => {
  it('Android ile aynı alanları yazar', () => {
    expect(Object.keys(transactionToDoc(tx())).sort()).toEqual([
      'accountId', 'amount', 'categoryId', 'currencyCode', 'id', 'isAiScanned', 'isRecurring', 'note', 'paymentMethod',
      'recurringDayOfMonth', 'recurringDayOfWeek', 'recurringId', 'recurringPeriod', 'subCategoryId', 'timestamp', 'title', 'transferToAccountId', 'transferToAmount', 'type', 'updatedBy',
    ])
    expect(transactionToDoc(tx()).updatedBy).toBe('web')
  })
  it('transferin alan hesabı ve tutarı korunur', () => {
    const t = tx({ type: 'TRANSFER', categoryId: 'transfer', transferToAccountId: 'acc_usd', transferToAmount: 12.5 })
    const d = transactionToDoc(t)
    expect(d.transferToAccountId).toBe('acc_usd')
    expect(transactionFromDoc('t1', d)).toEqual(t)
    expect(transactionToDoc(tx({ transferToAccountId: 'x', transferToAmount: 3 })).transferToAccountId).toBeNull()
  })
  it('gidiş-dönüşte aynı kalır', () => {
    const t = tx({ isRecurring: true, recurringPeriod: 'WEEKLY', recurringDayOfWeek: 3 })
    expect(transactionFromDoc('t1', transactionToDoc(t))).toEqual(t)
  })
  it('tekrarsız kayıtta dönemi null yapar, bozuk belgeyi atar', () => {
    expect(transactionToDoc(tx({ recurringPeriod: 'DAILY' })).recurringPeriod).toBeNull()
    expect(transactionFromDoc('x', { type: 'GIFT', amount: 1, categoryId: 'a', timestamp: 1 })).toBeNull()
    expect(transactionFromDoc('x', { type: 'EXPENSE', categoryId: 'a', timestamp: 1 })).toBeNull()
  })
  it('kuralların tamsayı beklediği alanlar tamsayı gider', () => {
    const d = transactionToDoc(tx({ timestamp: 1.7, recurringDayOfMonth: 4.4 }))
    expect(Number.isInteger(d.timestamp)).toBe(true)
    expect(d.recurringDayOfMonth).toBe(4)
  })
})

describe('eski web kayıtları', () => {
  const cats = mergeCategories([], [])
  it('tanınır ve yeni biçime çevrilir', () => {
    const legacy = { id: '2', type: 'EXPENSE', title: 'Market', category: 'Beslenme', amount: 1450, paymentMethod: 'Kredi Kartı', date: '2026-12-13' }
    expect(isLegacyWebDoc(legacy)).toBe(true)
    const t = legacyToTransaction('2', legacy, (n, ty) => categoryIdByName(cats, n, ty), 'TRY')!
    expect(t.categoryId).toBe('exp_dining')
    expect(t.paymentMethod).toBe('CREDIT_CARD')
    expect(t.currencyCode).toBe('TRY')
    expect(transactionFromDoc('2', transactionToDoc(t))).toEqual(t)
  })
  it('bilinmeyen kategori genel kategoriye düşer ve adı nota yazılır', () => {
    const t = legacyToTransaction('3', { type: 'INCOME', category: 'Maaşım', amount: 10, date: '2026-12-01' }, () => undefined, 'EUR')!
    expect(t.categoryId).toBe('inc_other')
    expect(t.note).toContain('Maaşım')
  })
})

describe('bütçe ve ayarlar', () => {
  it('sıfır limitleri atar', () => {
    const d = budgetToDoc({ categoryLimits: { exp_dining: 500, exp_health: 0 }, savingsTarget: 10, savingsCurrent: NaN })
    expect(d.categoryLimits).toEqual({ exp_dining: 500 })
    expect(budgetFromDoc(d)).toEqual({ categoryLimits: { exp_dining: 500 }, savingsTarget: 10, savingsCurrent: 0, monthlyLimit: 0 })
    expect('monthlyLimit' in d).toBe(false)
  })
  it('aylık toplam bütçe yalnızca konduysa yazılır ve geri okunur', () => {
    const d = budgetToDoc({ categoryLimits: {}, savingsTarget: 0, savingsCurrent: 0, monthlyLimit: 25000 })
    expect(d.monthlyLimit).toBe(25000)
    expect(budgetFromDoc(d).monthlyLimit).toBe(25000)
  })
  it('ayarlar sınırlanır, kısmi yazımda yalnızca verilen alan gider', () => {
    expect(settingsFromDoc({ budgetStartDay: 40, mainCurrency: 'eur' }).budgetStartDay).toBe(28)
    expect(settingsFromDoc({ mainCurrency: 'eur' }).mainCurrency).toBe('TRY')
    expect(settingsPatchToDoc({ budgetStartDay: 15 })).toEqual({ updatedBy: 'web', budgetStartDay: 15 })
    // Şehir: boşluklar toparlanır, ≤ 40; boş → null.
    expect(settingsFromDoc({ city: '  İstanbul ' }).city).toBe('İstanbul')
    expect(settingsFromDoc({ city: 42 }).city).toBeNull()
    expect(settingsFromDoc({}).city).toBeNull()
    expect(settingsPatchToDoc({ city: '  Ankara   Merkez ' })).toEqual({ updatedBy: 'web', city: 'Ankara Merkez' })
    expect(settingsPatchToDoc({ city: '   ' })).toEqual({ updatedBy: 'web', city: null })
    expect(settingsPatchToDoc({ city: null })).toEqual({ updatedBy: 'web', city: null })
    expect((settingsPatchToDoc({ city: 'x'.repeat(60) }).city as string).length).toBe(40)
  })
})

describe('dönem, para, biçim', () => {
  it('başlangıç günü 15 ise 10 Aralık kasım dönemindedir', () => {
    expect(periodOf(new Date(2026, 11, 10).getTime(), 15)).toEqual({ year: 2026, month: 10 })
    expect(periodOf(new Date(2026, 11, 15).getTime(), 15)).toEqual({ year: 2026, month: 11 })
    expect(shift({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 })
    const [s, e] = periodRange({ year: 2026, month: 10 }, 15)
    expect(new Date(s).getDate()).toBe(15)
    expect(new Date(e).getMonth()).toBe(11)
    expect(periodLabel({ year: 2026, month: 11 }, 1)).toBe('Aralık 2026')
  })
  it('çapraz kurla çevirir', () => {
    const rates = { base: 'USD', rates: { TRY: 40, EUR: 0.8 }, updatedAt: 0 }
    expect(convert(80, 'TRY', 'EUR', rates)).toBeCloseTo(1.6)
    expect(convert(5, 'TRY', 'TRY', null)).toBe(5)
    expect(convert(5, 'TRY', 'XXX', rates)).toBeNull()
  })
  it('tutar girişlerini okur', () => {
    expect(parseAmount('1.250,50')).toBe(1250.5)
    expect(parseAmount('12,5')).toBe(12.5)
    expect(parseAmount('12.5')).toBe(12.5)
    expect(parseAmount('₺ 3.000')).toBe(3000)
    expect(parseAmount('abc')).toBeNaN()
  })
  it('Android renk biçimini CSS rengine çevirir', () => {
    expect(cssColor('#FF10B981')).toBe('#10B981FF')
    expect(cssColor('#D97A66')).toBe('#D97A66')
  })
  it('dönem özeti transferleri ve kuru olmayanları saymaz', () => {
    const base = { categoryId: 'exp_dining', timestamp: new Date(2026, 11, 13).getTime() }
    const s = summarize(
      [
        { ...base, type: 'EXPENSE', mainAmount: 100 },
        { ...base, type: 'INCOME', categoryId: 'inc_salary', mainAmount: 1000 },
        { ...base, type: 'TRANSFER', mainAmount: 50 },
        { ...base, type: 'EXPENSE', mainAmount: null },
        { ...base, type: 'EXPENSE', mainAmount: 7, timestamp: new Date(2026, 10, 1).getTime() },
      ],
      { year: 2026, month: 11 },
      1,
    )
    expect(s).toMatchObject({ income: 1000, expense: 100, net: 900, count: 2, expenseByCategory: { exp_dining: 100 } })
  })
})

describe('profil adı', () => {
  it('ad ve soyaddan görünen ad', () => {
    expect(fullName('  Gökhan ', ' Sanay')).toBe('Gökhan Sanay')
    expect(fullName('Ali  Can', '')).toBe('Ali Can')
  })
  it('eski görünen adı ayırır', () => {
    expect(splitName('Ali Can Yılmaz')).toEqual({ firstName: 'Ali Can', lastName: 'Yılmaz' })
    expect(splitName('Ayşe')).toEqual({ firstName: 'Ayşe', lastName: '' })
    expect(splitName('')).toEqual({ firstName: '', lastName: '' })
  })
})
