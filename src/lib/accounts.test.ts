import { describe, expect, it } from 'vitest'
import { accountHasRecords, computeBalances, suggestTransferAmount, totalBalance, withDefaultAccount } from './accounts'
import type { Rates } from './currency'
import { accountFromDoc, accountToDoc, type Account, type Transaction } from './model'
import { newTransaction } from '../components/TransactionDialog'

const rates: Rates = { base: 'USD', rates: { TRY: 40, EUR: 0.8 }, updatedAt: 0 }
const acc = (over: Partial<Account>): Account => ({
  id: 'default', name: '', type: 'BANK', currencyCode: 'TRY', openingBalance: 0, colorHex: '#10B981', sortOrder: 0, isArchived: false, createdAt: 0, ...over,
})
const tx = (over: Partial<Transaction>): Transaction => ({ ...newTransaction('EXPENSE', 'TRY'), ...over })

describe('hesap bakiyeleri (Android AccountBalances ile aynı)', () => {
  it('açılış + gelir − gider, farklı birim kurla çevrilir', () => {
    const accounts = [acc({ openingBalance: 1000 })]
    const b = computeBalances(accounts, [
      tx({ type: 'INCOME', amount: 500 }),
      tx({ type: 'EXPENSE', amount: 200 }),
      tx({ type: 'EXPENSE', amount: 10, currencyCode: 'USD' }),
    ], rates)
    expect(b.get('default')).toEqual({ balance: 1000 + 500 - 200 - 400, approximate: false })
  })

  it('transfer: gönderen azalır, alan hesaba transferToAmount girer', () => {
    const accounts = [acc({}), acc({ id: 'eur', currencyCode: 'EUR' })]
    const b = computeBalances(accounts, [
      tx({ type: 'TRANSFER', amount: 4000, accountId: 'default', transferToAccountId: 'eur', transferToAmount: 80 }),
    ], rates)
    expect(b.get('default')?.balance).toBe(-4000)
    expect(b.get('eur')?.balance).toBe(80)
  })

  it('kur yoksa tutar olduğu gibi eklenir ve tahmini işaretlenir; toplam da tahmini olur', () => {
    const accounts = [acc({})]
    const b = computeBalances(accounts, [tx({ type: 'EXPENSE', amount: 5, currencyCode: 'GBP' })], rates)
    expect(b.get('default')).toEqual({ balance: -5, approximate: true })
    expect(totalBalance(accounts, b, 'TRY', rates).approximate).toBe(true)
  })

  it('bilinmeyen hesaba ait kayıt yok sayılır; toplam ana birimde', () => {
    const accounts = [acc({ openingBalance: 400 }), acc({ id: 'usd', currencyCode: 'USD', openingBalance: 10 })]
    const b = computeBalances(accounts, [tx({ accountId: 'yok', amount: 99 })], rates)
    expect(totalBalance(accounts, b, 'TRY', rates)).toEqual({ total: 800, approximate: false })
  })

  it('varsayılan hesap yoksa ana birimde eklenir; varsa dokunulmaz', () => {
    expect(withDefaultAccount([], 'EUR')[0]).toMatchObject({ id: 'default', currencyCode: 'EUR' })
    const existing = [acc({ currencyCode: 'USD' })]
    expect(withDefaultAccount(existing, 'EUR')).toHaveLength(1)
  })

  it('transfer önerisi hedef birimin basamağına yuvarlanır', () => {
    expect(suggestTransferAmount(100, 'TRY', 'EUR', rates)).toBe(2)
    expect(suggestTransferAmount(1, 'USD', 'TRY', null)).toBeNull()
  })

  it('kaydı olan hesap (alan taraf dahil) tespit edilir', () => {
    expect(accountHasRecords('eur', [tx({ type: 'TRANSFER', transferToAccountId: 'eur' })])).toBe(true)
    expect(accountHasRecords('eur', [tx({})])).toBe(false)
  })

  it('Firestore belgesine kurallardaki alanlarla yazılır, varsayılan hesap arşivlenmez', () => {
    const d = accountToDoc(acc({ isArchived: true, openingBalance: -250.5 }))
    expect(Object.keys(d).sort()).toEqual(['colorHex', 'createdAt', 'currencyCode', 'id', 'isArchived', 'name', 'openingBalance', 'sortOrder', 'type', 'updatedBy'])
    expect(d.isArchived).toBe(false)
    expect(d.openingBalance).toBe(-250.5)
    expect(accountFromDoc('x', { currencyCode: 'EUR', type: 'CASH', name: 'Cüzdan' })).toMatchObject({ id: 'x', type: 'CASH', name: 'Cüzdan' })
    expect(accountFromDoc('x', { currencyCode: 'euro' })).toBeNull()
  })
})

describe('yatırım alım/satımı bakiyede', () => {
  it('alım bağlı hesaptan düşer, satım ekler; hesapsız kayıt etkilemez (Android tradeMovements)', () => {
    const acc = { id: 'b', name: 'Banka', type: 'BANK' as const, currencyCode: 'TRY', openingBalance: 1000, colorHex: '#38BDF8', sortOrder: 0, isArchived: false, createdAt: 0 }
    const trade = (side: 'BUY' | 'SELL', cash: number | null, accountId: string | null = 'b') => ({
      id: `${side}${cash}`, assetId: 'x', side, quantity: 1, unitPrice: 1, timestamp: 0, accountId, cashAmount: cash, note: '',
    })
    const balances = computeBalances([acc], [], null, [trade('BUY', 300), trade('SELL', 50), trade('BUY', 999, null), trade('BUY', null)])
    expect(balances.get('b')?.balance).toBe(750)
  })
})
