import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { capitalize, t, tp, uiLocale } from '../i18n'
import type { BudgetSnapshot } from '../lib/budget'
import { periodOf, periodStart } from '../lib/period'
import { computeSuggestion, type SpendingBar, type SpendingSuggestion } from '../lib/suggestion'

// -----------------------------------------------------------------------------
// HARCAMA ÖNERİSİ (kayan çubuk grafikler). Android: SpendingSuggestionCard.kt, iOS: SpendingSuggestionCard.swift.
// -----------------------------------------------------------------------------

/** Kart kendiliğinden bu aralıkla bir sonraki sayfaya (sağdan sola) kayar. */
const AUTO_SCROLL_MS = 5_000
const SLIDE_MS = 900
/** Bu kadar piksel sürüklenirse sayfa değişir. */
const SWIPE_PX = 40

interface Page {
  title: string
  amount: string
  description: string
  bars: SpendingBar[]
  reference: number
  label: (b: SpendingBar) => string
}

const fmt = (opts: Intl.DateTimeFormatOptions) => (millis: number) =>
  capitalize(new Intl.DateTimeFormat(uiLocale(), opts).format(millis).replace(/\.$/, ''))

function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/**
 * Günlük / haftalık / aylık harcama önerisi. Her sayfada son dönemlerin değişken harcamaları çubuk
 * grafik olarak, birikim hedefine göre ayarlanmış öneri kesikli çizgi olarak gösterilir. Kart akan
 * yazı gibi birkaç saniyede bir sağdan sola kayar; fareyle üstüne gelince veya sürüklerken durur.
 */
export function SpendingSuggestionCard({ snapshot, items }: { snapshot: BudgetSnapshot; items: DisplayTransaction[] }) {
  const { budget, settings, money } = useApp()
  const startDay = settings.budgetStartDay

  const suggestion = useMemo(
    () =>
      computeSuggestion({
        variableExpenses: items
          .filter((x) => x.type === 'EXPENSE' && !x.isRecurring)
          .map((x) => ({ timestamp: x.timestamp, amount: x.mainAmount ?? 0 })),
        income: snapshot.income,
        safeToSpend: snapshot.safeToSpend,
        variableExpense: snapshot.variableExpense,
        savingsAllocated: snapshot.savingsAllocated,
        remainingDays: snapshot.remainingDays,
        savingsTarget: budget.savingsTarget,
        savingsCurrent: budget.savingsCurrent,
        now: Date.now(),
        periodStartOf: (millis) => periodStart(periodOf(millis, startDay), startDay),
      }),
    [items, snapshot, budget.savingsTarget, budget.savingsCurrent, startDay],
  )
  const pages = buildPages(snapshot, suggestion, money)
  const note = goalNoteText(snapshot, suggestion, money)

  const reducedMotion = usePrefersReducedMotion()
  // Sonsuz kayma için ilk sayfanın kopyası sona eklenir; kopyaya varınca animasyonsuz başa dönülür.
  const [index, setIndex] = useState(0)
  const [animate, setAnimate] = useState(true)
  const [paused, setPaused] = useState(false)
  const [drag, setDrag] = useState<{ startX: number; dx: number } | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (paused || drag || reducedMotion) return
    const id = window.setInterval(() => {
      setAnimate(true)
      setIndex((i) => i + 1)
    }, AUTO_SCROLL_MS)
    return () => window.clearInterval(id)
  }, [paused, drag, reducedMotion])

  // Kopyaya ulaşınca (geçiş bittikten sonra) gerçek ilk sayfaya sessizce geç.
  useEffect(() => {
    if (index < pages.length) return
    const id = window.setTimeout(() => {
      setAnimate(false)
      setIndex(0)
    }, reducedMotion ? 0 : SLIDE_MS)
    return () => window.clearTimeout(id)
  }, [index, pages.length, reducedMotion])

  useEffect(() => {
    if (animate) return
    // Bir sonraki karede geçişi yeniden aç.
    const id = requestAnimationFrame(() => setAnimate(true))
    return () => cancelAnimationFrame(id)
  }, [animate])

  const go = (to: number) => {
    setAnimate(true)
    if (to < 0) {
      // Geriye: animasyonsuz kopyaya atla, sonra son gerçek sayfaya kay.
      setAnimate(false)
      setIndex(pages.length)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setAnimate(true)
        setIndex(pages.length - 1)
      }))
      return
    }
    setIndex(to)
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    setDrag({ startX: e.clientX, dx: 0 })
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const dx = e.clientX - drag.startX
    if (Math.abs(dx) > 6 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ ...drag, dx })
  }
  const onPointerUp = () => {
    if (!drag) return
    const { dx } = drag
    setDrag(null)
    if (dx <= -SWIPE_PX) go(index + 1)
    else if (dx >= SWIPE_PX) go(index - 1)
  }

  const current = index % pages.length
  const width = trackRef.current?.clientWidth ?? 1
  const dragShift = drag ? (drag.dx / width) * 100 : 0
  const transition = animate && !drag && !reducedMotion ? `transform ${SLIDE_MS}ms cubic-bezier(0.4, 0, 0.2, 1)` : 'none'

  return (
    <section
      className="card p-5 overflow-hidden"
      aria-roledescription="carousel"
      aria-label={t('gunluk_harcama_onerisi')}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        ref={trackRef}
        className="touch-pan-y select-none cursor-grab active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <div className="flex" style={{ transform: `translateX(${-index * 100 + dragShift}%)`, transition }}>
          {[...pages, pages[0]].map((page, i) => (
            <div
              key={i}
              className="w-full shrink-0 flex flex-col md:flex-row md:items-end gap-4 md:gap-8"
              aria-hidden={i % pages.length !== current || i === pages.length}
            >
              <div className="md:w-64 shrink-0">
                <p className="text-xs font-semibold text-gf-secondary">{page.title}</p>
                <p className="text-2xl font-extrabold tracking-tight mt-1 break-words">{page.amount}</p>
                <p className="text-xs text-gf-secondary mt-1 line-clamp-2">{page.description}</p>
              </div>
              <div className="flex-1 min-w-0">
                <SpendingBarChart bars={page.bars} reference={page.reference} label={page.label} money={money} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {note && <p className={`text-[11px] mt-3 ${note.highlight ? 'text-gf-green' : 'text-gf-secondary'}`}>{note.text}</p>}

      <div className="flex justify-center gap-1.5 mt-3">
        {pages.map((p, i) => (
          <button
            key={p.title}
            type="button"
            aria-label={p.title}
            aria-current={i === current}
            onClick={() => go(i)}
            className="p-1 -m-1 grid place-items-center"
          >
            <span className={`block rounded-full transition-all ${i === current ? 'w-2 h-2 bg-gf-green' : 'w-1.5 h-1.5 bg-gf-secondary/45'}`} />
          </button>
        ))}
      </div>
    </section>
  )
}

type Money = (amount: number) => string

function buildPages(snapshot: BudgetSnapshot, s: SpendingSuggestion, money: Money): Page[] {
  const dayLabel = (b: SpendingBar) => (b.isCurrent ? t('bugun') : fmt({ weekday: 'short' })(b.start))
  const weekLabel = (b: SpendingBar) => fmt({ day: 'numeric', month: 'short' })(b.start)
  const monthLabel = (b: SpendingBar) => fmt({ month: 'short' })(b.start)
  const weekDays = Math.min(7, snapshot.remainingDays)

  let daily: [string, string]
  let weekly: [string, string]
  let monthly: [string, string]
  if (snapshot.income <= 0) {
    const none: [string, string] = ['—', t('oneri_icin_bu_aya')]
    daily = none
    weekly = none
    monthly = none
  } else if (s.spendable <= 0) {
    const zero = money(0)
    daily = [t('gun_3', zero), t('bu_ayki_harcanabilir_butcen')]
    weekly = [t('hafta', zero), t('bu_ayki_harcanabilir_butcen')]
    monthly = [t('ay', zero), t('giderler_ve_planli_odemeler')]
  } else {
    daily = [t('gun_3', money(s.dailyLimit)), tp('ay_sonuna_kadar_kalan', snapshot.remainingDays, snapshot.remainingDays)]
    weekly = [t('hafta', money(s.weeklyLimit)), tp('onumuzdeki_gun_icin_harcanabilir', weekDays, weekDays)]
    monthly = [t('ay', money(s.spendable)), t('giderler_planli_odemeler_ve')]
  }
  return [
    { title: t('gunluk_harcama_onerisi'), amount: daily[0], description: daily[1], bars: s.days, reference: s.dailyLimit, label: dayLabel },
    { title: t('haftalik_harcama_onerisi'), amount: weekly[0], description: weekly[1], bars: s.weeks, reference: s.weekReference, label: weekLabel },
    { title: t('aylik_harcama_onerisi'), amount: monthly[0], description: monthly[1], bars: s.months, reference: s.periodBudget, label: monthLabel },
  ]
}

/** Birikim hedefi satırı ve vurgulanıp vurgulanmayacağı; harcanabilir tutar yoksa gösterilmez. */
function goalNoteText(snapshot: BudgetSnapshot, s: SpendingSuggestion, money: Money): { text: string; highlight: boolean } | null {
  if (snapshot.income <= 0 || snapshot.safeToSpend <= 0) return null
  switch (s.goalNote) {
    case 'NO_GOAL':
      return { text: t('oneri_hedef_yok'), highlight: false }
    case 'GOAL_REACHED':
      return { text: t('oneri_hedef_tamam'), highlight: false }
    case 'ALREADY_SAVED':
      return { text: t('oneri_birikim_ayrildi'), highlight: true }
    case 'RESERVED':
      return { text: t('oneri_birikim_payi', money(s.savingsReserve)), highlight: true }
  }
}

/**
 * Çubuklar harcananı, kesikli çizgi birikim hedefine göre önerilen limiti gösterir. Öneriyi aşan
 * çubuk kırmızıdır; içinde bulunulan gün/hafta/dönem tam renkte, öncekiler soluk çizilir.
 */
function SpendingBarChart({ bars, reference, label, money }: { bars: SpendingBar[]; reference: number; label: (b: SpendingBar) => string; money: Money }) {
  const peak = Math.max(0, reference, ...bars.map((b) => b.spent))
  const maxValue = peak <= 0 ? 1 : peak * 1.1
  const last = bars[bars.length - 1]
  const description = last ? t('oneri_grafik_aciklama', label(last), money(last.spent), money(reference)) : ''
  const color = (b: SpendingBar) => (reference <= 0 ? 'var(--color-gf-secondary)' : b.spent > reference ? 'var(--color-gf-red)' : 'var(--color-gf-green)')

  return (
    <div role="img" aria-label={description}>
      <div className="relative h-16">
        <div className="absolute inset-0 flex items-end gap-2">
          {bars.map((b) => {
            const pct = Math.min(100, (b.spent / maxValue) * 100)
            return (
              <div key={b.start} className="relative flex-1 h-full rounded-md bg-gf-secondary/[0.12]" title={`${label(b)}: ${money(b.spent)}`}>
                {b.spent > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 rounded-md"
                    style={{ height: `${Math.max(4, pct)}%`, background: color(b), opacity: b.isCurrent ? 1 : 0.55 }}
                  />
                )}
              </div>
            )
          })}
        </div>
        {reference > 0 && (
          <div
            className="absolute inset-x-0 border-t-[1.5px] border-dashed border-white/70 pointer-events-none"
            style={{ bottom: `${Math.min(100, (reference / maxValue) * 100)}%` }}
          />
        )}
      </div>
      <div className="flex gap-2 mt-1">
        {bars.map((b) => (
          <span key={b.start} className={`flex-1 text-center text-[10px] truncate ${b.isCurrent ? 'text-white font-semibold' : 'text-gf-secondary'}`}>
            {label(b)}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3 mt-1.5 text-[10px] text-gf-secondary">
        <span className="flex items-center gap-1">
          <span className={`w-2 h-2 rounded-sm ${reference > 0 ? 'bg-gf-green' : 'bg-gf-secondary'}`} /> {t('oneri_harcanan')}
        </span>
        {reference > 0 && (
          <span className="flex items-center gap-1">
            <span className="w-3.5 border-t-2 border-dashed border-white/70" /> {t('oneri_cizgisi')} {money(reference)}
          </span>
        )}
      </div>
    </div>
  )
}
