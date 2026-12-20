// "Tüm kayıtları çevir" (Android applyMainCurrencyChange, convertRecords = true): eski ana birimdeki
// hesaplar yeni birime geçer; döviz hesapları (ör. € hesabı) ve onlardaki kayıtlar kendi biriminde kalır.
// Transferde iki uç ayrı ayrı ele alınır. Yalnızca değişen kayıtlar döner.
import { convert, type Rates } from './currency'
import { roundToCurrency } from './format'
import type { Account, AssetTrade, Transaction } from './model'

export interface ConvertedRecords {
  accounts: Account[]
  transactions: Transaction[]
  trades: AssetTrade[]
}

export function convertRecordsToCurrency(
  accounts: Account[],
  transactions: Transaction[],
  trades: AssetTrade[],
  from: string,
  to: string,
  rates: Rates | null,
): ConvertedRecords {
  const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase()
  const moving = accounts.filter((a) => same(a.currencyCode, from))
  const ids = new Set(moving.map((a) => a.id))
  const round = (v: number) => roundToCurrency(v, to)

  const convertedAccounts = moving.map((a) => {
    const opening = convert(a.openingBalance, from, to, rates)
    return { ...a, currencyCode: to, openingBalance: opening === null ? a.openingBalance : round(opening) }
  })

  const convertedTx: Transaction[] = []
  for (const original of transactions) {
    let t = original
    if (ids.has(t.accountId || 'default') && !same(t.currencyCode, to)) {
      const c = convert(t.amount, t.currencyCode, to, rates)
      if (c !== null) t = { ...t, amount: round(c), currencyCode: to }
    }
    if (t.type === 'TRANSFER' && t.transferToAccountId && ids.has(t.transferToAccountId) && t.transferToAmount != null) {
      const c = convert(t.transferToAmount, from, to, rates)
      if (c !== null) t = { ...t, transferToAmount: round(c) }
    }
    if (t !== original) convertedTx.push(t)
  }

  const convertedTrades = trades
    .filter((tr) => tr.accountId && ids.has(tr.accountId) && tr.cashAmount != null)
    .map((tr) => {
      const c = convert(tr.cashAmount ?? 0, from, to, rates)
      return { ...tr, cashAmount: c === null ? tr.cashAmount : round(c) }
    })

  return { accounts: convertedAccounts, transactions: convertedTx, trades: convertedTrades }
}
