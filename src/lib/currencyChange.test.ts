import { describe, expect, it } from 'vitest'
import { convertRecordsToCurrency } from './currencyChange'
import type { Rates } from './currency'
import type { Account, AssetTrade, Transaction } from './model'

const rates: Rates = { base: 'USD', rates: { TRY: 40, EUR: 0.8, USD: 1 }, updatedAt: 0 }

const account = (id: string, currencyCode: string, openingBalance = 0): Account => ({
  id, name: id, type: 'BANK', currencyCode, openingBalance, colorHex: '#10B981', sortOrder: 0, isArchived: false, createdAt: 0,
})

const tx = (id: string, accountId: string, amount: number, currencyCode: string, extra: Partial<Transaction> = {}): Transaction => ({
  id, title: id, amount, currencyCode, type: 'EXPENSE', categoryId: 'exp_general', subCategoryId: null, accountId, timestamp: 0, note: '',
  paymentMethod: 'CASH', isAiScanned: false, isRecurring: false, recurringPeriod: null, recurringDayOfWeek: 1, recurringDayOfMonth: 1, recurringId: null,
  ...extra,
})

describe('convertRecordsToCurrency', () => {
  it('yalnızca eski ana birimdeki hesaplar ve kayıtları çevrilir', () => {
    const out = convertRecordsToCurrency(
      [account('default', 'TRY', 4000), account('eur', 'EUR', 100)],
      [tx('a', 'default', 400, 'TRY'), tx('b', 'eur', 10, 'EUR'), tx('c', 'default', 8, 'EUR')],
      [],
      'TRY',
      'USD',
      rates,
    )
    expect(out.accounts).toEqual([account('default', 'USD', 100)])
    expect(out.transactions.map((t) => [t.id, t.amount, t.currencyCode])).toEqual([
      ['a', 10, 'USD'],
      ['c', 10, 'USD'],
    ])
  })

  it('transferin alan ucu da çevrilir', () => {
    const transfer = tx('t', 'eur', 10, 'EUR', { type: 'TRANSFER', transferToAccountId: 'default', transferToAmount: 500 })
    const out = convertRecordsToCurrency([account('default', 'TRY'), account('eur', 'EUR')], [transfer], [], 'TRY', 'USD', rates)
    expect(out.transactions).toEqual([{ ...transfer, transferToAmount: 12.5 }])
  })

  it('hesaba bağlı alım/satımın nakit tutarı çevrilir', () => {
    const trade: AssetTrade = { id: 'x', assetId: 'gold', side: 'BUY', quantity: 1, unitPrice: 4000, timestamp: 0, accountId: 'default', cashAmount: 4000, note: '' }
    const out = convertRecordsToCurrency([account('default', 'TRY')], [], [trade, { ...trade, id: 'y', accountId: null }], 'TRY', 'USD', rates)
    expect(out.trades).toEqual([{ ...trade, cashAmount: 100 }])
  })

  it('kur yoksa tutarlar olduğu gibi kalır', () => {
    const out = convertRecordsToCurrency([account('default', 'TRY', 50)], [tx('a', 'default', 1, 'TRY')], [], 'TRY', 'USD', null)
    expect(out.accounts[0].openingBalance).toBe(50)
    expect(out.transactions).toEqual([])
  })
})
