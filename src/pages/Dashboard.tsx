import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  Smartphone,
  TrendingDown,
  TrendingUp,
  Users,
  WalletCards,
  X,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { formatDayMonth, formatPercent, formatShortMonth, t, tp } from '../i18n'
import type { Page } from '../components/Sidebar'
import { MarketPricesCard } from '../components/MarketPrices'
import { SpendingChart } from '../components/SpendingChart'
import { SpendingSuggestionCard } from '../components/SpendingSuggestionCard'
import { TransactionRow } from '../components/TransactionRow'
import { CardChevron, TapCard } from '../components/ui'
import { Modal } from '../components/Modal'
import { useFamily } from '../hooks/useFamily'
import { budgetSnapshot, dayIndexInPeriod, periodLengthDays, upcomingPayments } from '../lib/budget'
import { convert } from '../lib/currency'
import { MAX_MEMBERS, familyLimitState, familyStartDay, summarizeFamily } from '../lib/family'
import { findCategory, shownTitle } from '../lib/categories'
import { iconFor } from '../lib/icons'
import { periodLabel, periodOf, periodRange, samePeriod, shift, type Period } from '../lib/period'
import { cumulativeSpending, summarize } from '../lib/stats'
import { dueText } from './Upcoming'
import { DASHBOARD_CARDS, type DashboardCardId, hiddenDashboardCards, saveHiddenDashboardCards } from '../lib/dashboardCards'

interface Props {
  period: Period
  onEdit: (t: DisplayTransaction) => void
  onShowAll: () => void
  onNavigate: (p: Page) => void
  onAdd: (type: 'INCOME' | 'EXPENSE') => void
}

const ONBOARD_KEY = 'flows_onboarding_hidden'

function greeting(h = new Date().getHours()): string {
  if (h >= 5 && h < 12) return t('web_greeting_morning')
  if (h >= 12 && h < 18) return t('web_greeting_day')
  if (h >= 18 && h < 23) return t('web_greeting_evening')
  return t('web_greeting_night')
}

export function Dashboard({ period, onEdit, onShowAll, onNavigate, onAdd }: Props) {
  const { display, contributions, settings, categories, budget, money, unconvertedCount, profile, user } = useApp()
  const startDay = settings.budgetStartDay
  const summary = useMemo(() => summarize(display, period, startDay), [display, period, startDay])
  const snap = useMemo(() => budgetSnapshot(display, contributions, period, startDay), [display, contributions, period, startDay])
  // Harcama önerisi her zaman içinde bulunulan dönem için hesaplanır; geçmiş bir dönem seçilse de bugünü gösterir.
  const nowSnap = useMemo(() => budgetSnapshot(display, contributions, periodOf(Date.now(), startDay), startDay), [display, contributions, startDay])

  // Harcama akışı: bu dönem (bugüne kadar) ve önceki dönemin aynı günleri.
  const flow = useMemo(() => {
    const now = Date.now()
    const isCurrent = samePeriod(period, periodOf(now, startDay))
    const range = periodRange(period, startDay)
    const days = periodLengthDays(period, startDay)
    // Gün sırası takvimle sayılır: yaz saatine geçilen dönemde (23 saatlik gün) milisaniye farkını 24 saate
    // bölmek gece yarısından sonraki ilk saatte bugünü bir gün geride gösteriyordu.
    const today = isCurrent ? Math.min(days, Math.max(1, dayIndexInPeriod(now, startDay))) : days
    const prevP = shift(period, -1)
    const prevDays = periodLengthDays(prevP, startDay)
    const current = cumulativeSpending(display, range, days, today)
    const previous = cumulativeSpending(display, periodRange(prevP, startDay), prevDays)
    const nowSpent = current[current.length - 1] ?? 0
    const prevSameDay = previous[Math.min(current.length, previous.length) - 1] ?? 0
    return { range, days, current, previous, nowSpent, prevSameDay, prevP, isCurrent }
  }, [display, period, startDay])

  const breakdown = useMemo(() => {
    const ids = new Set([...Object.keys(summary.expenseByCategory), ...Object.keys(budget.categoryLimits)])
    return [...ids]
      .map((id) => ({ category: findCategory(categories, id), spent: summary.expenseByCategory[id] ?? 0, limit: budget.categoryLimits[id] ?? 0 }))
      .filter((x) => x.spent > 0 || x.limit > 0)
      .sort((a, b) => b.spent - a.spent)
  }, [summary, budget.categoryLimits, categories])

  const upcoming = useMemo(
    () => upcomingPayments(display, settings.storyHorizonDays, Date.now(), startDay).slice(0, 4),
    [display, settings.storyHorizonDays, startDay],
  )
  const recent = display.slice(0, 6)
  const savingsPct = budget.savingsTarget > 0 ? Math.min(100, (budget.savingsCurrent / budget.savingsTarget) * 100) : 0

  const [hiddenCards, setHiddenCards] = useState(hiddenDashboardCards)
  const [managingCards, setManagingCards] = useState(false)
  const shown = (id: DashboardCardId) => !hiddenCards.has(id)
  const [onboardHidden, setOnboardHidden] = useState(() => localStorage.getItem(ONBOARD_KEY) === '1')
  const steps = [
    { done: display.length > 0, title: t('web_onboard_tx_title'), text: t('web_onboard_tx_text'), action: () => onAdd('EXPENSE'), icon: <Plus size={16} /> },
    { done: Object.keys(budget.categoryLimits).length > 0, title: t('web_onboard_limit_title'), text: t('web_onboard_limit_text'), action: () => onNavigate('budget'), icon: <WalletCards size={16} /> },
    { done: budget.savingsTarget > 0, title: t('web_onboard_savings_title'), text: t('web_onboard_savings_text'), action: () => onNavigate('savings'), icon: <PiggyBank size={16} /> },
  ]
  const doneCount = steps.filter((s) => s.done).length
  const showOnboarding = !onboardHidden && doneCount < steps.length

  const firstName = profile.firstName || (profile.displayName || user.displayName || '').split(' ')[0]
  const diff = flow.nowSpent - flow.prevSameDay
  const dayLabel = (i: number) => {
    const d = new Date(flow.range[0])
    d.setDate(d.getDate() + i)
    return formatDayMonth(d.getTime())
  }
  const periodProgress = flow.isCurrent ? (flow.current.length / flow.days) * 100 : 100
  const spentRatio = summary.income > 0 ? (summary.expense / summary.income) * 100 : 0

  return (
    <div className="space-y-4 md:space-y-5">
      {showOnboarding && (
        <section className="card p-5 relative overflow-hidden">
          <div className="absolute -right-16 -top-16 w-48 h-48 rounded-full bg-gf-green/10 blur-2xl pointer-events-none" aria-hidden="true" />
          <button
            type="button"
            className="absolute top-3 right-3 p-1.5 rounded-lg text-gf-secondary hover:text-white hover:bg-gf-card"
            aria-label={t('web_onboard_hide')}
            onClick={() => {
              localStorage.setItem(ONBOARD_KEY, '1')
              setOnboardHidden(true)
            }}
          >
            <X size={16} />
          </button>
          <div className="flex items-center gap-3 mb-4 pr-8">
            <div>
              <h3 className="font-bold">{firstName ? t('web_welcome_name', firstName) : t('web_welcome')}</h3>
              <p className="text-xs text-gf-secondary mt-0.5">{t('web_onboard_progress', doneCount, steps.length)}</p>
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-gf-bg overflow-hidden mb-4">
            <div className="h-full bg-gf-green rounded-full transition-[width]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="grid sm:grid-cols-3 gap-2.5">
            {steps.map((s) => (
              <li key={s.title}>
                <button
                  type="button"
                  onClick={s.action}
                  disabled={s.done}
                  className={`w-full h-full text-left flex items-start gap-3 rounded-xl border p-3 transition-colors ${s.done ? 'border-gf-green/30 bg-gf-green/5' : 'border-gf-divider hover:bg-gf-card'}`}
                >
                  <span className={`w-8 h-8 shrink-0 rounded-lg grid place-items-center ${s.done ? 'bg-gf-green text-gf-on-accent' : 'bg-gf-card-active text-gf-secondary'}`}>
                    {s.done ? <Check size={16} strokeWidth={3} /> : s.icon}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-sm font-semibold ${s.done ? 'text-gf-secondary line-through' : ''}`}>{s.title}</span>
                    <span className="block text-xs text-gf-secondary mt-0.5">{s.text}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="flex items-center gap-2 text-xs text-gf-secondary mt-3">
            <Smartphone size={14} className="shrink-0" /> {t('web_onboard_sync')}
          </p>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 md:gap-5">
        {/* Ana değer: bu dönem ne kadar harcayabilirim? */}
        <TapCard label={t('web_open', t('butce'))} onOpen={() => onNavigate('budget')} className="p-5 lg:col-span-2 flex flex-col overflow-hidden">
          <div className="absolute -left-20 -top-24 w-64 h-64 rounded-full bg-gf-green/[0.07] blur-3xl pointer-events-none" aria-hidden="true" />
          <div className="flex items-center justify-between">
            <p className="text-sm text-gf-secondary">
              {greeting()}
              {firstName ? `, ${firstName}` : ''}
            </p>
            <CardChevron text={t('butce')} />
          </div>
          <p className="text-xs font-semibold text-gf-secondary mt-3">{flow.isCurrent ? t('web_spendable_this_period') : t('web_left_in_period', periodLabel(period, startDay))}</p>
          <div className={`text-3xl md:text-4xl font-extrabold tracking-tight mt-1 break-words ${snap.safeToSpend < 0 ? 'text-gf-red' : ''}`}>
            {money(snap.safeToSpend)}
          </div>
          <p className="text-xs text-gf-secondary mt-1.5">
            {flow.isCurrent
              ? snap.dailySafeLimit > 0
                ? tp('gun_kaldi_gunluk_guvenli', snap.remainingDays, snap.remainingDays, money(snap.dailySafeLimit))
                : snap.safeToSpend < 0
                  ? t('web_overspent_period')
                  : t('oneri_icin_bu_aya')
              : t('web_period_closed')}
          </p>

          {flow.isCurrent && (
            <div className="mt-4">
              <div className="flex justify-between text-[11px] text-gf-secondary mb-1">
                <span>{t('web_period_elapsed', formatPercent(periodProgress))}</span>
                {summary.income > 0 && <span>{t('web_income_spent', formatPercent(spentRatio))}</span>}
              </div>
              <div className="relative h-2 rounded-full bg-gf-bg overflow-hidden">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${spentRatio > periodProgress ? 'bg-gf-orange' : 'bg-gf-green'}`}
                  style={{ width: `${Math.min(100, spentRatio)}%` }}
                />
                <div className="absolute inset-y-0 w-0.5 bg-white/70" style={{ left: `${periodProgress}%` }} title={t('bugun')} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 mt-auto pt-5">
            <MiniStat label={t('gelir')} value={money(summary.income)} icon={<ArrowUpRight size={14} />} tone="text-gf-green" />
            <MiniStat label={t('gider')} value={money(summary.expense)} icon={<ArrowDownRight size={14} />} tone="text-gf-red" />
            <MiniStat label={t('net_akis')} value={money(summary.net)} tone={summary.net >= 0 ? 'text-gf-green' : 'text-gf-red'} />
          </div>
        </TapCard>

        <TapCard label={t('web_open', t('raporlar'))} onOpen={() => onNavigate('reports')} className="p-5 lg:col-span-3">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-2 mb-3">
            <div className="mr-auto">
              <h3 className="font-bold">{t('web_spending_flow')}</h3>
              <p className="text-xs text-gf-secondary mt-0.5">
                {flow.previous.some((v) => v > 0) ? (
                  <span className={`inline-flex items-center gap-1 font-semibold ${diff > 0 ? 'text-gf-red' : 'text-gf-green'}`}>
                    {diff > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                    {diff > 0 ? t('web_more_amount', money(Math.abs(diff))) : t('web_less_amount', money(Math.abs(diff)))}
                  </span>
                ) : (
                  t('web_no_prev_spending')
                )}
                {flow.previous.some((v) => v > 0) && <> · {t('web_vs_prev_same_day')}</>}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-gf-secondary">
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 rounded bg-gf-green" /> {t('web_this_period')}</span>
              {flow.previous.some((v) => v > 0) && (
                <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-gf-secondary/60" /> {formatShortMonth(flow.prevP.year, flow.prevP.month)}</span>
              )}
              {summary.income > 0 && <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dotted border-gf-orange/70" /> {t('gelir')}</span>}
              <CardChevron />
            </div>
          </div>
          {flow.nowSpent === 0 && !flow.previous.some((v) => v > 0) ? (
            <div className="h-44 md:h-52 grid place-items-center rounded-xl border border-dashed border-gf-divider text-center px-6">
              <p className="text-sm text-gf-secondary">{t('web_chart_empty')}</p>
            </div>
          ) : (
          // Grafik kartın üstünde durur ki bilgisayarda fareyle değerler görülebilsin; tıklayınca yine Raporlar açılır.
          <div className="relative z-10 cursor-pointer" onClick={() => onNavigate('reports')}>
          <SpendingChart
            current={flow.current}
            previous={flow.previous}
            days={flow.days}
            dayLabel={dayLabel}
            money={(v) => money(v)}
            budgetLine={summary.income}
          />
          </div>
          )}
        </TapCard>
      </div>

      {shown('suggestion') && <SpendingSuggestionCard snapshot={nowSnap} items={display} />}

      {unconvertedCount > 0 && (
        <p className="text-xs text-gf-orange bg-gf-orange/10 border border-gf-orange/30 rounded-lg px-3 py-2">
          {tp('doviz_kuru_alinamadi_farkli', unconvertedCount, unconvertedCount)}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 md:gap-5 items-start">
        <div className="lg:col-span-3 space-y-4 md:space-y-5">
          {shown('limits') && <TapCard label={t('web_open', t('kategori_limitleri'))} onOpen={() => onNavigate('budget')} className="p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold">{t('web_spending_by_category')}</h3>
              <CardChevron text={t('butce')} />
            </div>
            {breakdown.length === 0 ? (
              <p className="text-sm text-gf-secondary">{t('web_no_spending_period')}</p>
            ) : (
              <ul className="space-y-3.5">
                {breakdown.map(({ category, spent, limit }) => {
                  const ratio = limit > 0 ? spent / limit : summary.expense > 0 ? spent / summary.expense : 0
                  const over = limit > 0 && spent > limit
                  const near = limit > 0 && !over && spent >= limit * 0.8
                  const Icon = iconFor(category.icon)
                  return (
                    <li key={category.id} className="flex items-center gap-3">
                      <span className="w-8 h-8 shrink-0 rounded-lg grid place-items-center" style={{ background: `${category.color.slice(0, 7)}26`, color: category.color }}>
                        <Icon size={16} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-sm mb-1.5">
                          <span className="truncate">{category.name}</span>
                          <span className={`shrink-0 ${over ? 'text-gf-red font-semibold' : near ? 'text-gf-orange font-semibold' : 'text-gf-secondary'}`}>
                            {money(spent)}
                            {limit > 0 && <span className="hidden sm:inline text-gf-secondary font-normal"> / {money(limit)}</span>}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-gf-bg overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, ratio * 100)}%`,
                              background: over ? 'var(--color-gf-red)' : near ? 'var(--color-gf-orange)' : category.color,
                            }}
                          />
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </TapCard>}

          {shown('family') && <FamilyCard period={period} onOpen={() => onNavigate('family')} />}

          {shown('market_prices') && <MarketPricesCard />}

          {shown('payments') && upcoming.length > 0 && (
            <TapCard label={t('web_open', t('yaklasan_odemeler'))} onOpen={() => onNavigate('upcoming')} className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold flex items-center gap-2"><CalendarClock size={17} className="text-gf-orange" /> {t('yaklasan_odemeler')}</h3>
                <CardChevron text={t('tumu')} />
              </div>
              <ul className="grid sm:grid-cols-2 gap-2.5">
                {upcoming.map((u) => {
                  const c = findCategory(categories, u.categoryId)
                  const Icon = iconFor(c.icon)
                  return (
                    <li key={u.key} className="flex items-center gap-3 rounded-xl bg-gf-bg/60 border border-gf-divider p-3">
                      <span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center" style={{ background: `${c.color.slice(0, 7)}26`, color: c.color }}>
                        <Icon size={17} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold truncate">{shownTitle(u.title, c.name)}</span>
                        <span className={`block text-xs ${u.daysLeft <= 1 ? 'text-gf-orange font-semibold' : 'text-gf-secondary'}`}>{dueText(u.daysLeft)}</span>
                      </span>
                      <span className="text-sm font-bold shrink-0">{money(u.amount, u.currencyCode)}</span>
                    </li>
                  )
                })}
              </ul>
            </TapCard>
          )}
        </div>

        <section className="card p-5 lg:col-span-2 flex flex-col">
          {/* İşlem satırları tek tek açıldığı için burada başlık satırının tamamı İşlemler sayfasını açar. */}
          <button
            type="button"
            onClick={onShowAll}
            className="group -mx-2 -mt-1 mb-2 px-2 py-1 rounded-xl flex items-center justify-between hover:bg-gf-card active:scale-[0.99] transition text-left"
          >
            <h3 className="font-bold">{t('son_islemler')}</h3>
            <CardChevron text={t('tumu')} />
          </button>
          {recent.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-sm text-gf-secondary">{t('henuz_islem_kaydi_bulunmuyor')}</p>
              <div className="flex justify-center gap-2 mt-3">
                <button type="button" className="btn-ghost text-gf-green" onClick={() => onAdd('INCOME')}>+ {t('gelir')}</button>
                <button type="button" className="btn-ghost text-gf-red" onClick={() => onAdd('EXPENSE')}>− {t('gider')}</button>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-gf-divider -mx-2">
              {recent.map((t) => (
                <TransactionRow key={t.id} t={t} onClick={() => onEdit(t)} />
              ))}
            </ul>
          )}

          {shown('savings') && budget.savingsTarget > 0 && (
            <button type="button" onClick={() => onNavigate('savings')} className="mt-auto pt-5 text-left group">
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="flex items-center gap-2 font-semibold"><PiggyBank size={16} className="text-gf-blue" /> {t('birikim')} <span className="text-gf-secondary font-normal">{formatPercent(savingsPct)}</span></span>
                <span className="text-gf-secondary group-hover:text-white">{money(budget.savingsCurrent)} / {money(budget.savingsTarget)}</span>
              </div>
              <div className="h-2 rounded-full bg-gf-bg overflow-hidden">
                <div className="h-full rounded-full bg-gf-blue" style={{ width: `${savingsPct}%` }} />
              </div>
            </button>
          )}
        </section>
      </div>

      <div className="flex justify-center">
        <button type="button" className="btn-ghost flex items-center gap-1.5" onClick={() => setManagingCards(true)}>
          <SlidersHorizontal size={15} /> {t('kartlari_duzenle')}
        </button>
      </div>

      {managingCards && (
        <CardManager
          hidden={hiddenCards}
          onChange={(next) => {
            saveHiddenDashboardCards(next)
            setHiddenCards(next)
          }}
          onClose={() => setManagingCards(false)}
        />
      )}
    </div>
  )
}

/** Ana ekran kartlarını aç/kapat (Android: Ana Ekran Kartlarını Yönet). */
function CardManager({ hidden, onChange, onClose }: { hidden: Set<DashboardCardId>; onChange: (next: Set<DashboardCardId>) => void; onClose: () => void }) {
  return (
    <Modal
      title={t('ana_ekran_kartlarini_yonet')}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault()
        onClose()
      }}
      footer={<button type="submit" className="btn-primary flex-1">{t('tamam')}</button>}
    >
      <ul className="space-y-1">
        {DASHBOARD_CARDS.map((c) => {
          const visible = !hidden.has(c.id)
          return (
            <li key={c.id}>
              <label className="flex items-center justify-between gap-3 py-2 cursor-pointer">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{t(c.title)}</span>
                  <span className="block text-xs text-gf-secondary">{t(c.description)}</span>
                </span>
                <input
                  type="checkbox"
                  className="w-5 h-5 shrink-0 accent-[#10B981]"
                  checked={visible}
                  onChange={() => {
                    const next = new Set(hidden)
                    if (visible) next.add(c.id)
                    else next.delete(c.id)
                    onChange(next)
                  }}
                />
              </label>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}


/** Aile kartı (Android ve iOS ana ekranındaki gibi): dönemin aile gideri, limit ve üye sayısı. */
function FamilyCard({ period, onOpen }: { period: Period; onOpen: () => void }) {
  const { uid, rates, money, settings } = useApp()
  const family = useFamily(uid)
  const h = family.household
  const [start, end] = periodRange(period, h ? familyStartDay(h, settings.budgetStartDay) : settings.budgetStartDay)
  const summary = useMemo(
    () => (h ? summarizeFamily(family.transactions, start, end, (a, from) => convert(a, from, h.mainCurrency, rates)) : null),
    [h, family.transactions, start, end, rates],
  )
  if (h === undefined) return null
  const limit = h && summary ? familyLimitState(family.budget, summary) : null
  return (
    <TapCard label={t('web_open', t('fam_title'))} onOpen={onOpen} className="p-5">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-bold flex items-center gap-2"><Users size={17} className="text-gf-blue" /> {h ? h.name : t('fam_title')}</h3>
        <CardChevron text={t('fam_title')} />
      </div>
      {h && summary && limit ? (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-xs text-gf-secondary">{t('fam_period_expense')}</div>
            <div className="text-xl font-bold">{money(summary.expense, h.mainCurrency)}</div>
            {limit.total > 0 && (
              <div className={`text-xs ${limit.left < 0 ? 'text-gf-red' : 'text-gf-secondary'}`}>
                {t('fam_limit_of', money(limit.spent, h.mainCurrency), money(limit.total, h.mainCurrency))}
              </div>
            )}
          </div>
          <span className="text-xs text-gf-secondary">{t('fam_members_count', h.memberUids.length, MAX_MEMBERS)}</span>
        </div>
      ) : (
        <p className="text-sm text-gf-secondary">{t('fam_card_empty')}</p>
      )}
    </TapCard>
  )
}

function MiniStat({ label, value, icon, tone }: { label: string; value: string; icon?: ReactNode; tone: string }) {
  return (
    <div className="rounded-xl bg-gf-bg/60 border border-gf-divider px-2.5 py-2 min-w-0">
      <div className={`flex items-center gap-1 text-[11px] font-semibold ${tone}`}>{icon}{label}</div>
      <div className="text-[13px] sm:text-sm font-bold mt-0.5 truncate" title={value}>{value}</div>
    </div>
  )
}
