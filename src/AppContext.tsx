import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { useUserData, type UserData } from './hooks/useUserData'
import { convert, loadCachedRates, refreshRates, type Rates } from './lib/currency'
import { formatMoney } from './lib/format'
import type { Transaction } from './lib/model'

export interface DisplayTransaction extends Transaction {
  /** Ana para birimindeki tutar; kur yoksa null. */
  mainAmount: number | null
}

interface AppState extends UserData {
  user: User
  uid: string
  rates: Rates | null
  hideBalances: boolean
  setHideBalances: (v: boolean) => void
  display: DisplayTransaction[]
  unconvertedCount: number
  money: (amount: number, currency?: string) => string
}

const Ctx = createContext<AppState | null>(null)

const HIDE_KEY = 'flows_hide_balances'

export function AppProvider({ user, children }: { user: User; children: ReactNode }) {
  const data = useUserData(user.uid)
  const [rates, setRates] = useState<Rates | null>(() => loadCachedRates())
  // "Bakiyeleri gizle" uygulamadaki gibi cihaza özeldir.
  const [hideBalances, setHide] = useState(() => localStorage.getItem(HIDE_KEY) === '1')

  useEffect(() => {
    void refreshRates(loadCachedRates()).then(setRates)
  }, [])

  const main = data.settings.mainCurrency
  const display = useMemo(
    () => data.transactions.map((t) => ({ ...t, mainAmount: convert(t.amount, t.currencyCode, main, rates) })),
    [data.transactions, main, rates],
  )

  const value: AppState = {
    ...data,
    user,
    uid: user.uid,
    rates,
    hideBalances,
    setHideBalances: (v) => {
      localStorage.setItem(HIDE_KEY, v ? '1' : '0')
      setHide(v)
    },
    display,
    unconvertedCount: display.filter((t) => t.mainAmount === null).length,
    money: (amount, currency = main) => formatMoney(amount, currency, data.settings.country, hideBalances),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp(): AppState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp, AppProvider içinde kullanılmalı')
  return v
}
