import { signOut } from 'firebase/auth'
import {
  BarChart3,
  CalendarClock,
  ChevronsLeft,
  ChevronsRight,
  CloudCheck,
  CloudOff,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  PiggyBank,
  RefreshCw,
  Settings as SettingsIcon,
  Shapes,
  UserRound,
  Users,
  TrendingUp,
  WalletCards,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useApp } from '../AppContext'
import { t, tp } from '../i18n'
import { upcomingPayments } from '../lib/budget'
import { auth } from '../lib/firebase'
import { periodOf } from '../lib/period'
import { summarize } from '../lib/stats'
import { Avatar } from './Avatar'
import { Logo } from './Logo'

export type Page = 'dashboard' | 'transactions' | 'budget' | 'accounts' | 'investments' | 'savings' | 'upcoming' | 'family' | 'reports' | 'categories' | 'prices' | 'profile' | 'settings'

export interface PageMeta {
  id: Page
  label: string
  description: string
  icon: LucideIcon
}

// Metinler modül yüklenirken bir kez çevrilir; dil değişince sayfa yeniden yüklendiği için güncel kalır.
export const NAV: { title: string | null; items: PageMeta[] }[] = [
  {
    title: null,
    items: [
      { id: 'dashboard', label: t('genel_bakis'), description: t('aylik_gelir_gider_ve'), icon: LayoutDashboard },
      { id: 'transactions', label: t('islemler'), description: t('web_nav_transactions_desc'), icon: ListOrdered },
    ],
  },
  {
    title: t('web_nav_planning'),
    items: [
      { id: 'budget', label: t('butce'), description: t('web_nav_budget_desc'), icon: WalletCards },
      { id: 'accounts', label: t('acc_title'), description: t('acc_card_desc'), icon: Landmark },
      { id: 'investments', label: t('inv_title'), description: t('inv_card_desc'), icon: TrendingUp },
      { id: 'savings', label: t('birikim'), description: t('hedeflenen_birikim_ve_kumbara'), icon: PiggyBank },
      { id: 'upcoming', label: t('yaklasan_odemeler'), description: t('yaklasan_faturalar_ve_sabit'), icon: CalendarClock },
      { id: 'family', label: t('fam_title'), description: t('fam_card_desc'), icon: Users },
    ],
  },
  {
    title: t('web_nav_analysis'),
    items: [
      { id: 'reports', label: t('raporlar'), description: t('web_nav_reports_desc'), icon: BarChart3 },
      { id: 'categories', label: t('web_categories'), description: t('web_nav_categories_desc'), icon: Shapes },
      // Ürünler henüz etkin değil ("Yakında"; Android/iOS'ta da tek giriş olan kart kapalı). Sayfa #prices ile açılabilir.
    ],
  },
  {
    title: t('hesap'),
    items: [
      { id: 'profile', label: t('web_profile'), description: t('web_nav_profile_desc'), icon: UserRound },
      { id: 'settings', label: t('ayarlar'), description: t('para_birimi_dil_ve'), icon: SettingsIcon },
    ],
  },
]

export const ALL_PAGES = NAV.flatMap((g) => g.items)

interface Props {
  page: Page
  onNavigate: (p: Page) => void
  collapsed: boolean
  onToggleCollapsed: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({ page, onNavigate, collapsed, onToggleCollapsed, mobileOpen, onCloseMobile }: Props) {
  const { user, profile, display, settings, budget, sync, error } = useApp()

  // Rozetler: yaklaşan ödeme sayısı ve bu dönem limiti aşılan kategori sayısı.
  const badges = useMemo(() => {
    const upcoming = upcomingPayments(display, settings.storyHorizonDays, Date.now(), settings.budgetStartDay).length
    const s = summarize(display, periodOf(Date.now(), settings.budgetStartDay), settings.budgetStartDay)
    const over = Object.entries(budget.categoryLimits).filter(([id, limit]) => limit > 0 && (s.expenseByCategory[id] ?? 0) > limit).length
    return { upcoming, over } as const
  }, [display, settings.storyHorizonDays, settings.budgetStartDay, budget.categoryLimits])

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseMobile()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen, onCloseMobile])

  const badgeFor = (id: Page) =>
    id === 'upcoming' && badges.upcoming > 0
      ? { n: badges.upcoming, cls: 'bg-gf-orange/15 text-gf-orange', title: tp('payment_count', badges.upcoming, badges.upcoming) }
      : id === 'budget' && badges.over > 0
        ? { n: badges.over, cls: 'bg-gf-red/15 text-gf-red', title: tp('web_over_count', badges.over, badges.over) }
        : null

  // Mobil çekmecede her zaman tam genişlik gösterilir.
  const mini = collapsed && !mobileOpen
  const name = profile.displayName || user.displayName || t('web_unnamed_user')

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={onCloseMobile} aria-hidden="true" />}
      <aside
        aria-label={t('web_main_menu')}
        className={`fixed md:sticky top-0 z-40 h-dvh shrink-0 flex flex-col bg-gf-surface border-r border-gf-divider transition-[width,transform] duration-200
          ${mini ? 'md:w-[76px]' : 'md:w-64'} w-72
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        <div className={`flex items-center gap-2.5 h-16 shrink-0 ${mini ? 'justify-center px-2' : 'px-5'}`}>
          <Logo />
          {!mini && (
            <>
              <span className="text-xl font-black tracking-tight">Flows</span>
              <span className="text-[10px] font-extrabold text-gf-green border border-gf-green/35 bg-gf-green/15 px-1.5 py-0.5 rounded-md">WEB</span>
              <button type="button" onClick={onCloseMobile} className="md:hidden ml-auto p-1.5 text-gf-secondary hover:text-white" aria-label={t('kapat')}>
                <X size={18} />
              </button>
            </>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {NAV.map((group, gi) => (
            <div key={gi} className={gi > 0 ? 'mt-5' : 'mt-1'}>
              {group.title &&
                (mini ? (
                  <div className="mx-3 mb-2 border-t border-gf-divider" aria-hidden="true" />
                ) : (
                  <div className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-gf-secondary/70">{group.title}</div>
                ))}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = page === item.id
                  const badge = badgeFor(item.id)
                  const Icon = item.icon
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onNavigate(item.id)}
                        aria-current={active ? 'page' : undefined}
                        title={mini ? item.label + (badge ? ` (${badge.title})` : '') : undefined}
                        className={`group relative w-full flex items-center gap-3 rounded-xl text-sm font-semibold transition-colors
                          ${mini ? 'justify-center h-11' : 'px-3 h-10'}
                          ${active ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white hover:bg-gf-card'}`}
                      >
                        {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gf-green" aria-hidden="true" />}
                        <Icon size={18} className={active ? 'text-gf-green' : ''} />
                        {!mini && <span className="truncate">{item.label}</span>}
                        {badge &&
                          (mini ? (
                            <span className={`absolute top-1.5 right-2.5 w-2 h-2 rounded-full ${badge.cls.includes('red') ? 'bg-gf-red' : 'bg-gf-orange'}`} aria-label={badge.title} />
                          ) : (
                            <span className={`ml-auto min-w-5 h-5 px-1.5 grid place-items-center rounded-full text-[11px] font-bold ${badge.cls}`} title={badge.title}>
                              {badge.n}
                            </span>
                          ))}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-gf-divider p-3 space-y-2">
          <SyncStatus state={sync} error={error} mini={mini} />
          <div className={`flex items-center gap-1 ${mini ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className={`flex items-center gap-2.5 rounded-xl hover:bg-gf-card text-left min-w-0 ${mini ? 'p-1' : 'flex-1 p-2'}`}
              title={mini ? name : user.email ?? undefined}
            >
              <Avatar size={34} />
              {!mini && (
                <span className="min-w-0">
                  <span className="block text-sm font-semibold truncate">{name}</span>
                  <span className="block text-[11px] text-gf-secondary truncate">{user.email}</span>
                </span>
              )}
            </button>
            <button type="button" onClick={() => void signOut(auth)} className="p-2 rounded-lg text-gf-secondary hover:text-gf-red hover:bg-gf-card" aria-label={t('cikis_yap')} title={t('cikis_yap')}>
              <LogOut size={17} />
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleCollapsed}
            className={`hidden md:flex items-center gap-2 w-full rounded-lg text-xs text-gf-secondary hover:text-white hover:bg-gf-card ${mini ? 'justify-center h-8' : 'px-3 h-8'}`}
            aria-label={mini ? t('genislet') : t('daralt')}
            title={mini ? t('genislet') : undefined}
          >
            {mini ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> {t('daralt')}</>}
          </button>
        </div>
      </aside>
    </>
  )
}

function SyncStatus({ state, error, mini }: { state: ReturnType<typeof useApp>['sync']; error: string | null; mini: boolean }) {
  const map = {
    connecting: { icon: <RefreshCw size={14} className="animate-spin" />, text: t('web_sync_connecting'), cls: 'text-gf-secondary', dot: 'bg-gf-secondary' },
    synced: { icon: <CloudCheck size={14} />, text: t('web_sync_synced'), cls: 'text-gf-green', dot: 'bg-gf-green' },
    pending: { icon: <RefreshCw size={14} className="animate-spin" />, text: t('web_sync_pending'), cls: 'text-gf-blue', dot: 'bg-gf-blue' },
    offline: { icon: <CloudOff size={14} />, text: t('web_sync_offline'), cls: 'text-gf-orange', dot: 'bg-gf-orange' },
    error: { icon: <CloudOff size={14} />, text: t('bulut_esitleme_hatasi'), cls: 'text-gf-red', dot: 'bg-gf-red' },
  }[state]
  return (
    <div
      className={`flex items-center gap-2 text-xs font-semibold ${map.cls} ${mini ? 'justify-center' : 'px-2'}`}
      title={error ?? map.text}
      role="status"
    >
      {map.icon}
      {mini ? <span className="sr-only">{map.text}</span> : <span className="truncate">{map.text}</span>}
    </div>
  )
}
