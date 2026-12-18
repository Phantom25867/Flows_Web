// Hesap bakiyeleri: Android data/accounts/Accounts.kt (AccountBalances) ile aynı kurallar.
import { convert, currencyOf, type Rates } from './currency'
import { DEFAULT_ACCOUNT_ID, type Account, type AssetTrade, type Transaction } from './model'

export interface AccountBalance {
  /** Hesabın kendi para birimindeki bakiye. */
  balance: number
  /** Kur eksikliğinden tahmini. */
  approximate: boolean
}

/**
 * Buluttaki hesap listesi; varsayılan hesap henüz yazılmamışsa (yalnızca web kullanan hesap)
 * telefondaki gibi ana para biriminde boş bir varsayılan hesap eklenir. Bu sanal kayıt yazılmaz.
 */
export function withDefaultAccount(accounts: Account[], mainCurrency: string): Account[] {
  const list = accounts.some((a) => a.id === DEFAULT_ACCOUNT_ID)
    ? accounts
    : [
        {
          id: DEFAULT_ACCOUNT_ID,
          name: '',
          type: 'BANK' as const,
          currencyCode: mainCurrency,
          openingBalance: 0,
          colorHex: '#10B981',
          sortOrder: 0,
          isArchived: false,
          createdAt: 0,
        },
        ...accounts,
      ]
  return [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
}

/**
 * Her hesabın bakiyesi: açılış bakiyesi + gelirler − giderler ± transferler.
 * Hesabın biriminden farklı kayıtlar kurla çevrilir; kur yoksa tutar olduğu gibi eklenir ve
 * bakiye tahmini işaretlenir. Bilinmeyen hesaba ait kayıtlar yok sayılır.
 */
export function computeBalances(
  accounts: Account[],
  transactions: Transaction[],
  rates: Rates | null,
  trades: AssetTrade[] = [],
): Map<string, AccountBalance> {
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const totals = new Map(accounts.map((a) => [a.id, a.openingBalance]))
  const approximate = new Set<string>()

  const add = (accountId: string, amount: number, currency: string) => {
    const account = byId.get(accountId)
    if (!account) return
    const converted = convert(amount, currency, account.currencyCode, rates)
    if (converted === null) approximate.add(accountId)
    totals.set(accountId, (totals.get(accountId) ?? 0) + (converted ?? amount))
  }

  for (const t of transactions) {
    if (!Number.isFinite(t.amount)) continue
    const accountId = t.accountId || DEFAULT_ACCOUNT_ID
    if (t.type === 'INCOME') add(accountId, t.amount, t.currencyCode)
    else if (t.type === 'EXPENSE') add(accountId, -t.amount, t.currencyCode)
    else {
      add(accountId, -t.amount, t.currencyCode)
      const target = t.transferToAccountId ? byId.get(t.transferToAccountId) : undefined
      if (!target) continue
      const received = t.transferToAmount
      if (received != null && Number.isFinite(received)) totals.set(target.id, (totals.get(target.id) ?? 0) + received)
      else add(target.id, t.amount, t.currencyCode)
    }
  }
  // Yatırım alım/satımları yalnızca bağlı hesabın bakiyesini değiştirir; gelir/gider sayılmaz (Android tradeMovements).
  // cashAmount hesabın kendi birimindedir.
  for (const tr of trades) {
    const account = tr.accountId ? byId.get(tr.accountId) : undefined
    if (!account || tr.cashAmount == null || !Number.isFinite(tr.cashAmount)) continue
    totals.set(account.id, (totals.get(account.id) ?? 0) + (tr.side === 'SELL' ? tr.cashAmount : -tr.cashAmount))
  }
  return new Map([...totals].map(([id, balance]) => [id, { balance, approximate: approximate.has(id) }]))
}

/** Bakiyelerin ana para birimindeki toplamı; çevrilemeyen hesap varsa approximate true. */
export function totalBalance(
  accounts: Account[],
  balances: Map<string, AccountBalance>,
  mainCurrency: string,
  rates: Rates | null,
): { total: number; approximate: boolean } {
  let total = 0
  let approximate = false
  for (const a of accounts) {
    const b = balances.get(a.id)
    if (!b) continue
    if (b.approximate) approximate = true
    const converted = convert(b.balance, a.currencyCode, mainCurrency, rates)
    if (converted === null) approximate = true
    total += converted ?? b.balance
  }
  return { total, approximate }
}

/** Transferde alan hesaba geçecek tutarın önerisi: aynı birimde aynı tutar, farklı birimde güncel kurla. */
export function suggestTransferAmount(amount: number, from: string, to: string, rates: Rates | null): number | null {
  const converted = convert(amount, from, to, rates)
  if (converted === null) return null
  const digits = currencyOf(to).fractionDigits
  const f = 10 ** digits
  return Math.round(converted * f) / f
}

/** Hesabın görünen adı: varsayılan hesabın boş adı "Ana hesap" olur. */
export function accountName(a: Account, defaultName: string): string {
  return a.id === DEFAULT_ACCOUNT_ID && !a.name.trim() ? defaultName : a.name
}

/** Hesapta kayıt var mı (silinemez, birimi değişmez). */
export function accountHasRecords(accountId: string, transactions: Transaction[], trades: AssetTrade[] = []): boolean {
  return (
    transactions.some((t) => (t.accountId || DEFAULT_ACCOUNT_ID) === accountId || t.transferToAccountId === accountId) ||
    trades.some((tr) => tr.accountId === accountId)
  )
}
