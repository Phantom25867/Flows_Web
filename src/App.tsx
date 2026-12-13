import { ChevronLeft, ChevronRight, Eye, EyeOff, Menu, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AppProvider, useApp, type DisplayTransaction } from './AppContext'
import { AuthScreen } from './components/AuthScreen'
import { Logo } from './components/Logo'
import { ALL_PAGES, Sidebar, type Page } from './components/Sidebar'
import { TransactionDialog, newTransaction } from './components/TransactionDialog'
import { useAuth } from './hooks/useAuth'
import type { Transaction } from './lib/model'
import { periodLabel, periodOf, samePeriod, shift } from './lib/period'
import { Budget } from './pages/Budget'
import { Categories } from './pages/Categories'
import { Dashboard } from './pages/Dashboard'
import { Profile } from './pages/Profile'
import { Reports } from './pages/Reports'
import { Savings } from './pages/Savings'
import { Settings } from './pages/Settings'
import { Transactions } from './pages/Transactions'
import { Upcoming } from './pages/Upcoming'

const COLLAPSE_KEY = 'flows_sidebar_collapsed'
const PERIOD_PAGES: Page[] = ['dashboard', 'transactions', 'budget', 'reports']
const isPage = (v: string): v is Page => ALL_PAGES.some((p) => p.id === v)

export default function App() {
  const { user, ready } = useAuth()
  if (!ready) return <Splash />
  if (!user) return <AuthScreen />
  return (
    // Hesap değişince bütün durum sıfırlansın.
    <AppProvider key={user.uid} user={user}>
      <Shell />
    </AppProvider>
  )
}

function Splash() {
  return (
    <div className="min-h-screen grid place-items-center">
      <Logo className="w-16 h-16 animate-pulse" />
    </div>
  )
}

function Shell() {
  const { settings, loaded, hideBalances, setHideBalances } = useApp()
  const [page, setPage] = useState<Page>(() => {
    const h = location.hash.slice(1)
    return isPage(h) ? h : 'dashboard'
  })
  const [period, setPeriod] = useState(() => periodOf(Date.now(), settings.budgetStartDay))
  const [editing, setEditing] = useState<{ t: Transaction; isNew: boolean } | null>(null)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1')
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    history.replaceState(null, '', `#${page}`)
    window.scrollTo(0, 0)
  }, [page])

  // Tarayıcının geri/ileri tuşları ve elle yazılan #adres de sayfayı değiştirsin.
  useEffect(() => {
    const onHash = () => {
      const h = location.hash.slice(1)
      if (isPage(h)) setPage(h)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Başlangıç günü telefondan değişirse içinde bulunulan dönem yeniden hesaplanır.
  useEffect(() => {
    setPeriod(periodOf(Date.now(), settings.budgetStartDay))
  }, [settings.budgetStartDay])

  const navigate = useCallback((p: Page) => {
    setPage(p)
    setMobileOpen(false)
  }, [])
  const closeMobile = useCallback(() => setMobileOpen(false), [])

  const current = periodOf(Date.now(), settings.budgetStartDay)
  const isCurrent = samePeriod(period, current)
  const meta = ALL_PAGES.find((p) => p.id === page)!
  const edit = (t: DisplayTransaction) => {
    const { mainAmount: _ignored, ...plain } = t
    void _ignored
    setEditing({ t: plain, isNew: false })
  }

  return (
    <div className="min-h-dvh md:flex">
      <Sidebar
        page={page}
        onNavigate={navigate}
        collapsed={collapsed}
        onToggleCollapsed={() => {
          localStorage.setItem(COLLAPSE_KEY, collapsed ? '0' : '1')
          setCollapsed(!collapsed)
        }}
        mobileOpen={mobileOpen}
        onCloseMobile={closeMobile}
      />

      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pb-8">
        <header className="flex flex-wrap items-center gap-2 sm:gap-3 py-4 mb-2">
          <button type="button" className="md:hidden btn-ghost p-2" onClick={() => setMobileOpen(true)} aria-label="Menüyü aç">
            <Menu size={18} />
          </button>
          <div className="mr-auto min-w-0">
            <h1 className="text-lg font-bold leading-tight">{meta.label}</h1>
            <p className="hidden sm:block text-xs text-gf-secondary">{meta.description}</p>
          </div>

          {PERIOD_PAGES.includes(page) && (
            <div className="flex items-center gap-1 card px-1.5 py-1 order-last sm:order-none w-full sm:w-auto justify-between">
              <button type="button" aria-label="Önceki dönem" className="p-1.5 text-gf-secondary hover:text-white" onClick={() => setPeriod((p) => shift(p, -1))}>
                <ChevronLeft size={16} />
              </button>
              <button type="button" className="text-sm font-semibold px-1 min-w-36" onClick={() => setPeriod(current)} title="Bu döneme dön">
                {periodLabel(period, settings.budgetStartDay)}
              </button>
              <button
                type="button"
                aria-label="Sonraki dönem"
                disabled={isCurrent}
                className="p-1.5 text-gf-secondary hover:text-white disabled:opacity-30"
                onClick={() => setPeriod((p) => shift(p, 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          <button
            type="button"
            className="btn-ghost p-2"
            aria-label={hideBalances ? 'Bakiyeleri göster' : 'Bakiyeleri gizle'}
            title={hideBalances ? 'Bakiyeleri göster' : 'Bakiyeleri gizle'}
            onClick={() => setHideBalances(!hideBalances)}
          >
            {hideBalances ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-sm font-bold bg-gf-green text-[#04140d] hover:brightness-110"
            onClick={() => setEditing({ t: newTransaction('INCOME', settings.mainCurrency), isNew: true })}
          >
            <Plus size={16} /> Gelir
          </button>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-sm font-bold bg-gf-red text-white hover:brightness-110"
            onClick={() => setEditing({ t: newTransaction('EXPENSE', settings.mainCurrency), isNew: true })}
          >
            <Minus size={16} /> Gider
          </button>
        </header>

        {!loaded ? (
          <div className="text-sm text-gf-secondary">Veriler yükleniyor…</div>
        ) : page === 'dashboard' ? (
          <Dashboard period={period} onEdit={edit} onShowAll={() => navigate('transactions')} />
        ) : page === 'transactions' ? (
          <Transactions period={period} onEdit={edit} />
        ) : page === 'budget' ? (
          <Budget period={period} />
        ) : page === 'savings' ? (
          <Savings />
        ) : page === 'upcoming' ? (
          <Upcoming onEdit={edit} onNew={(t) => setEditing({ t, isNew: true })} />
        ) : page === 'reports' ? (
          <Reports period={period} onEdit={edit} />
        ) : page === 'categories' ? (
          <Categories />
        ) : page === 'profile' ? (
          <Profile />
        ) : (
          <Settings />
        )}
      </main>

      {editing && <TransactionDialog initial={editing.t} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    </div>
  )
}
