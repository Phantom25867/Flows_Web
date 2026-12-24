import { ChevronLeft, ChevronRight, Eye, EyeOff, Menu, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AppProvider, useApp, type DisplayTransaction } from './AppContext'
import { t } from './i18n'
import { AuthScreen } from './components/AuthScreen'
import { Avatar } from './components/Avatar'
import { BottomNav } from './components/BottomNav'
import { Logo } from './components/Logo'
import { ALL_PAGES, Sidebar, type Page } from './components/Sidebar'
import { TransactionDialog, newTransaction } from './components/TransactionDialog'
import { RegionSetupDialog } from './components/RegionSetupDialog'
import { SyncBanner } from './components/SyncBanner'
import { Toaster } from './components/Toaster'
import { useAutoRecord } from './hooks/useAutoRecord'
import { useAuth } from './hooks/useAuth'
import type { Transaction } from './lib/model'
import { needsRegionSetup, saveRegionChoice } from './lib/regionSetup'
import { saveSettings } from './lib/repo'
import { periodLabel, periodOf, samePeriod, shift } from './lib/period'
import { Budget } from './pages/Budget'
import { Categories } from './pages/Categories'
import { Dashboard } from './pages/Dashboard'
import { Family } from './pages/Family'
import { Prices } from './pages/Prices'
import { Profile } from './pages/Profile'
import { Reports } from './pages/Reports'
import { Savings } from './pages/Savings'
import { Accounts } from './pages/Accounts'
import { Investments } from './pages/Investments'
import { Settings } from './pages/Settings'
import { Transactions } from './pages/Transactions'
import { Upcoming } from './pages/Upcoming'

const COLLAPSE_KEY = 'flows_sidebar_collapsed'
const PERIOD_PAGES: Page[] = ['dashboard', 'transactions', 'budget', 'reports', 'family']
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
  const { uid, settings, settingsDocExists, loaded, transactions, budget, contributions, hideBalances, setHideBalances, sync, transactionsFromServer, dismissedAutoRecords } = useApp()
  // Bütçe dönemi de sunucudan gelmeden (yeni tarayıcıda önbellek boşken varsayılan gün 1) otomatik kayıt
  // üretilmez; yoksa yanlış dönemle bakılıp elle ödenmiş bir tekrar ikinci kez kaydedilebilirdi.
  useAutoRecord(uid, transactions, settings.budgetStartDay, transactionsFromServer && settingsDocExists !== null, dismissedAutoRecords)
  // İlk açılışta ülke ve para birimi yalnızca tamamen yeni hesaba sorulur; seçim kaydedilince
  // ayar belgesi oluşur ve soru bir daha gelmez.
  const [regionDone, setRegionDone] = useState(false)
  const askRegion = !regionDone && needsRegionSetup({
    settingsDocExists,
    loaded,
    transactionCount: transactions.length,
    hasBudget: Object.keys(budget.categoryLimits).length > 0 || budget.savingsTarget > 0 || budget.savingsCurrent > 0 || (budget.monthlyLimit ?? 0) > 0,
    contributionCount: contributions.length,
  })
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

      {/* Telefonda alt menünün altında içerik kalmasın diye pb-28. */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pb-28 md:pb-8">
        <header className="flex flex-wrap items-center gap-2 sm:gap-3 py-3 md:py-4 mb-2">
          {/* Telefonda alt çubukta olmayan sayfalar (Hesaplar, Aile, Ayarlar …) bu menüdeki çekmecede. */}
          <button type="button" className="md:hidden p-1.5 -ml-1.5 text-gf-secondary hover:text-white" aria-label={t('web_menu')} onClick={() => setMobileOpen(true)}>
            <Menu size={22} />
          </button>
          <Logo className="md:hidden w-8 h-8 shrink-0" />
          <div className="mr-auto min-w-0">
            <h1 className="text-lg font-bold leading-tight truncate">{meta.label}</h1>
            <p className="hidden sm:block text-xs text-gf-secondary">{meta.description}</p>
          </div>

          {PERIOD_PAGES.includes(page) && (
            <div className="flex items-center gap-1 card px-1.5 py-1 order-last sm:order-none w-full sm:w-auto justify-between">
              <button type="button" aria-label={t('onceki_ay')} className="p-1.5 text-gf-secondary hover:text-white" onClick={() => setPeriod((p) => shift(p, -1))}>
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-semibold px-1 min-w-36 text-center">
                {periodLabel(period, settings.budgetStartDay)}
              </span>
              {/* Android'deki gibi sonraki aya da geçilebilir; güncel dönemde değilken "Bugün" ile dönülür. */}
              <button
                type="button"
                aria-label={t('sonraki_ay')}
                className="p-1.5 text-gf-secondary hover:text-white"
                onClick={() => setPeriod((p) => shift(p, 1))}
              >
                <ChevronRight size={16} />
              </button>
              {!isCurrent && (
                <button type="button" className="text-xs font-bold text-gf-green px-2 py-1 hover:underline" onClick={() => setPeriod(current)}>
                  {t('bugun')}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn-ghost p-2"
            aria-label={hideBalances ? t('web_show_balances') : t('bakiyeleri_gizle')}
            title={hideBalances ? t('web_show_balances') : t('bakiyeleri_gizle')}
            onClick={() => setHideBalances(!hideBalances)}
          >
            {hideBalances ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          {/* Telefonda Gelir/Gider butonları alt menüdeki + butonunda. */}
          <button
            type="button"
            className="hidden md:flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold bg-gf-green text-gf-on-accent hover:brightness-110"
            onClick={() => setEditing({ t: newTransaction('INCOME', settings.mainCurrency), isNew: true })}
          >
            <Plus size={16} /> {t('gelir')}
          </button>
          <button
            type="button"
            className="hidden md:flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold bg-gf-red text-[#fff] hover:brightness-110"
            onClick={() => setEditing({ t: newTransaction('EXPENSE', settings.mainCurrency), isNew: true })}
          >
            <Minus size={16} /> {t('gider')}
          </button>
          <button type="button" className="md:hidden rounded-full" onClick={() => navigate('profile')} aria-label={t('web_profile')}>
            <Avatar size={34} />
          </button>
        </header>

        <SyncBanner syncError={sync === 'error'} />

        {!loaded ? (
          <LoadingSkeleton />
        ) : page === 'dashboard' ? (
          <Dashboard
            period={period}
            onEdit={edit}
            onShowAll={() => navigate('transactions')}
            onNavigate={navigate}
            onAdd={(type) => setEditing({ t: newTransaction(type, settings.mainCurrency), isNew: true })}
          />
        ) : page === 'transactions' ? (
          <Transactions period={period} onEdit={edit} />
        ) : page === 'budget' ? (
          <Budget period={period} />
        ) : page === 'accounts' ? (
          <Accounts onEdit={edit} />
        ) : page === 'investments' ? (
          <Investments />
        ) : page === 'savings' ? (
          <Savings />
        ) : page === 'upcoming' ? (
          <Upcoming onEdit={edit} onNew={(t) => setEditing({ t, isNew: true })} />
        ) : page === 'family' ? (
          <Family period={period} />
        ) : page === 'reports' ? (
          <Reports period={period} onEdit={edit} />
        ) : page === 'categories' ? (
          <Categories />
        ) : page === 'prices' ? (
          <Prices />
        ) : page === 'profile' ? (
          <Profile />
        ) : (
          <Settings />
        )}
      </main>

      <BottomNav
        page={page}
        onNavigate={navigate}
        onAdd={(type) => setEditing({ t: newTransaction(type, settings.mainCurrency), isNew: true })}
      />

      <Toaster />

      {editing && <TransactionDialog initial={editing.t} isNew={editing.isNew} onClose={() => setEditing(null)} />}
      {askRegion && (
        <RegionSetupDialog
          onDone={(choice) => {
            setRegionDone(true)
            saveRegionChoice(uid, choice)
            void saveSettings(uid, { country: choice.country, mainCurrency: choice.currency })
          }}
        />
      )}
    </div>
  )
}

/** Veriler gelene kadar sayfanın iskeleti (boş ekran yerine). */
function LoadingSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={t('web_loading')}>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="skeleton h-44 lg:col-span-2" />
        <div className="skeleton h-44 lg:col-span-3" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="skeleton h-64 lg:col-span-3" />
        <div className="skeleton h-64 lg:col-span-2" />
      </div>
    </div>
  )
}
