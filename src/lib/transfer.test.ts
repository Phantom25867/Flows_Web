import { describe, expect, it } from 'vitest'
import { type Transaction, transactionToDoc, transferToAmountFor } from './model'

const base: Transaction = {
  id: 't1', title: 'Transfer', amount: 1000, currencyCode: 'TRY', type: 'TRANSFER', categoryId: 'transfer',
  subCategoryId: null, accountId: 'a', timestamp: 1, note: '', paymentMethod: 'DEBIT_CARD', isAiScanned: false,
  isRecurring: false, recurringPeriod: null, recurringDayOfWeek: 1, recurringDayOfMonth: 1, recurringId: null,
  transferToAccountId: 'b', transferToAmount: 1000,
}

describe('transfer düzenleme', () => {
  it('aynı birimde alan tutar gönderilenle birlikte değişir', () => {
    expect(transferToAmountFor(base, 2500)).toBe(2500)
  })
  it('farklı birimde aynı kurla ölçeklenir', () => {
    expect(transferToAmountFor({ ...base, transferToAmount: 25 }, 2000)).toBe(50)
  })
  it('eksik alan hesap ya da tutar kurallarca reddedilecek biçimde yazılmaz', () => {
    const d = transactionToDoc({ ...base, transferToAccountId: null, transferToAmount: null })
    expect(d.transferToAccountId).toBe('default')
    expect(d.transferToAmount).toBe(1000)
    const e = transactionToDoc({ ...base, type: 'EXPENSE' })
    expect(e.transferToAccountId).toBeNull()
    expect(e.transferToAmount).toBeNull()
  })
})
