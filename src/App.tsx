import { signOut } from 'firebase/auth'
import {
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  CloudOff,
  Eye,
  EyeOff,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  Shapes,
  UserRound,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { AppProvider, useApp, type DisplayTransaction } from './AppContext'
import { AuthScreen } from './components/AuthScreen'
import { Avatar } from './components/Avatar'
import { Logo } from './components/Logo'
import { TransactionDialog, newTransaction } from './components/TransactionDialog'
import { useAuth } from './hooks/useAuth'
import { auth } from './lib/firebase'
import type { Transaction } from './lib/model'
import { periodLabel, periodOf, samePeriod, shift } from './lib/period'
import { Categories } from './pages/Categories'
import { Dashboard } from './pages/Dashboard'
import { Profile } from './pages/Profile'
import { Settings } from './pages/Settings'
import { Transactions } from './pages/Transactions'

type Page = 'dashboard' | 'transactions' | 'categories' | 'profile' | 'settings'

const PAGES: { id: Page; label: string; icon: ReactNode }[] = [
  { id: 'dashboard', label: 'Genel Bakış', icon: <LayoutDashboard size={18} /> },
  { id: 'transactions', label: 'İşlemler', icon: <ListOrdered size={18} /> },
  { id: 'categories', label: 'Kategoriler', icon: <Shapes size={18} /> },
  { id: 'profile', label: 'Profil', icon: <UserRound size={18} /> },
  { id: 'settings', label: 'Ayarlar', icon: <SettingsIcon size={18} /> },
]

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
  const { settings, loaded, sync, error, hideBalances, setHideBalances, user, profile } = useApp()
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) || 'dashboard')
  const [period, setPeriod] = useState(() => periodOf(Date.now(), settings.budgetStartDay))
  const [editing, setEditing] = useState<{ t: Transaction; isNew: boolean } | null>(null)

  useEffect(() => {
    history.replaceState(null, '', `#${page}`)
  }, [page])

  // Başlangıç günü telefondan değişirse içinde bulunulan dönem yeniden hesaplanır.
  useEffect(() => {
    setPeriod(periodOf(Date.now(), settings.budgetStartDay))
  }, [settings.budgetStartDay])

  const current = periodOf(Date.now(), settings.budgetStartDay)
  const isCurrent = samePeriod(period, current)
  const edit = (t: DisplayTransaction) => {
    const { mainAmount: _ignored, ...plain } = t
    void _ignored
    setEditing({ t: plain, isNew: false })
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="md:w-60 md:min-h-screen md:border-r border-gf-divider bg-gf-surface md:bg-transparent">
        <div className="flex items-center gap-2.5 px-5 py-4">
          <Logo />
          <span className="text-xl font-black tracking-tight">Flows</span>
          <span className="text-[10px] font-extrabold text-gf-green border border-gf-green/35 bg-gf-green/15 px-1.5 py-0.5 rounded-md">WEB</span>
        </div>
        <nav className="flex md:flex-col gap-1 px-3 pb-3 overflow-x-auto">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPage(p.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition ${
                page === p.id ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white hover:bg-gf-card'
              }`}
            >
              {p.icon} {p.label}
            </button>
          ))}
        </nav>
        <div className="hidden md:block px-5 py-4 mt-auto text-xs text-gf-secondary space-y-3">
          <button type="button" onClick={() => setPage('profile')} className="flex items-center gap-2 w-full text-left hover:text-white" title={user.email ?? ''}>
            <Avatar size={28} />
            <span className="truncate">{profile.displayName || user.displayName || user.email}</span>
          </button>
          <button type="button" onClick={() => void signOut(auth)} className="flex items-center gap-1.5 hover:text-white">
            <LogOut size={14} /> Çıkış yap
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5">
        <header className="flex flex-wrap items-center gap-3 mb-6">
          <h2 className="text-lg font-bold mr-auto">{PAGES.find((p) => p.id === page)?.label}</h2>

          {(page === 'dashboard' || page === 'transactions') && (
            <div className="flex items-center gap-1 card px-1.5 py-1">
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

          <SyncBadge state={sync} error={error} />
          <button
            type="button"
            className="btn-ghost p-2"
            aria-label={hideBalances ? 'Bakiyeleri göster' : 'Bakiyeleri gizle'}
            onClick={() => setHideBalances(!hideBalances)}
          >
            {hideBalances ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold bg-gf-green text-[#04140d] hover:brightness-110"
            onClick={() => setEditing({ t: newTransaction('INCOME', settings.mainCurrency), isNew: true })}
          >
            <Plus size={16} /> Gelir
          </button>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold bg-gf-red text-white hover:brightness-110"
            onClick={() => setEditing({ t: newTransaction('EXPENSE', settings.mainCurrency), isNew: true })}
          >
            <Minus size={16} /> Gider
          </button>
          <button type="button" onClick={() => void signOut(auth)} className="md:hidden btn-ghost p-2" aria-label="Çıkış yap">
            <LogOut size={16} />
          </button>
        </header>

        {!loaded ? (
          <div className="text-sm text-gf-secondary">Veriler yükleniyor…</div>
        ) : page === 'dashboard' ? (
          <Dashboard period={period} onEdit={edit} onShowAll={() => setPage('transactions')} />
        ) : page === 'transactions' ? (
          <Transactions period={period} onEdit={edit} />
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

function SyncBadge({ state, error }: { state: ReturnType<typeof useApp>['sync']; error: string | null }) {
  const map = {
    connecting: { icon: <RefreshCw size={14} className="animate-spin" />, text: 'Bağlanıyor', cls: 'text-gf-secondary' },
    synced: { icon: <CloudCheck size={14} />, text: 'Eşitlendi', cls: 'text-gf-green' },
    pending: { icon: <RefreshCw size={14} className="animate-spin" />, text: 'Gönderiliyor', cls: 'text-gf-blue' },
    offline: { icon: <CloudOff size={14} />, text: 'Çevrimdışı', cls: 'text-gf-orange' },
    error: { icon: <CloudOff size={14} />, text: 'Eşitleme hatası', cls: 'text-gf-red' },
  }[state]
  return (
    <span className={`flex items-center gap-1.5 text-xs font-semibold ${map.cls}`} title={error ?? undefined}>
      {map.icon} {map.text}
    </span>
  )
}
