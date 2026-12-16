import { BarChart3, CalendarDays, Percent, Table2, TrendingDown, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { formatPercent, formatShortMonth, t, tp } from '../i18n'
import { StatCard, Empty } from '../components/ui'
import { TransactionRow } from '../components/TransactionRow'
import { periodLengthDays, dayIndexInPeriod } from '../lib/budget'
import { findCategory, type CategoryView } from '../lib/categories'
import { periodLabel, periodOf, samePeriod, shift, type Period } from '../lib/period'
import { summarize } from '../lib/stats'


const TREND_COUNT = 6

interface Props {
  period: Period
  onEdit: (t: DisplayTransaction) => void
}

export function Reports({ period, onEdit }: Props) {
  const { display, settings, categories, money } = useApp()
  const startDay = settings.budgetStartDay
  const summary = useMemo(() => summarize(display, period, startDay), [display, period, startDay])
  const previous = useMemo(() => summarize(display, shift(period, -1), startDay), [display, period, startDay])

  const trend = useMemo(
    () =>
      Array.from({ length: TREND_COUNT }, (_, i) => {
        const p = shift(period, i - (TREND_COUNT - 1))
        const s = summarize(display, p, startDay)
        return { p, income: s.income, expense: s.expense }
      }),
    [display, period, startDay],
  )

  const isCurrent = samePeriod(periodOf(Date.now(), startDay), period)
  const days = isCurrent ? Math.max(1, dayIndexInPeriod(Date.now(), startDay)) : periodLengthDays(period, startDay)
  const dailyAvg = summary.expense / days
  const savingsRate = summary.income > 0 ? (summary.net / summary.income) * 100 : null
  const change = previous.expense > 0 ? ((summary.expense - previous.expense) / previous.expense) * 100 : null

  const topExpenses = useMemo(
    () =>
      display
        .filter((t) => t.type === 'EXPENSE' && t.mainAmount !== null && samePeriod(periodOf(t.timestamp, startDay), period))
        .sort((a, b) => (b.mainAmount ?? 0) - (a.mainAmount ?? 0))
        .slice(0, 5),
    [display, period, startDay],
  )

  if (summary.count === 0 && trend.every((t) => t.income === 0 && t.expense === 0)) {
    return (
      <div className="card">
        <Empty icon={<BarChart3 size={22} />} title={t('web_no_report_data')} text={t('web_no_report_data_text')} />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={<Percent size={18} />}
          label={t('tasarruf_orani')}
          value={savingsRate === null ? '—' : formatPercent(savingsRate)}
          tone={savingsRate !== null && savingsRate < 0 ? 'text-gf-red' : 'text-gf-green'}
          hint={t('net', money(summary.net))}
        />
        <StatCard icon={<CalendarDays size={18} />} label={t('web_daily_avg_spending')} value={money(dailyAvg)} tone="text-gf-blue" hint={tp('web_based_on_days', days, days)} />
        <StatCard
          icon={change !== null && change > 0 ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
          label={t('web_expense_vs_prev')}
          value={change === null ? '—' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatPercent(Math.abs(change))}`}
          tone={change !== null && change > 0 ? 'text-gf-red' : 'text-gf-green'}
          hint={`${t('web_prev_period')}: ${money(previous.expense)}`}
        />
        <StatCard icon={<BarChart3 size={18} />} label={t('islem_adedi')} value={String(summary.count)} tone="text-gf-secondary" hint={periodLabel(period, startDay)} />
      </div>

      <TrendChart data={trend} startDay={startDay} money={money} />

      <div className="grid lg:grid-cols-2 gap-5">
        <Breakdown title={t('web_expense_breakdown')} byCategory={summary.expenseByCategory} total={summary.expense} categories={categories} money={money} empty={t('secili_donemde_gider_kaydi')} />
        <Breakdown title={t('web_income_sources')} byCategory={summary.incomeByCategory} total={summary.income} categories={categories} money={money} empty={t('secili_donemde_gelir_kaydi')} />
      </div>

      <section className="card p-5">
        <h3 className="font-bold mb-3">{t('web_top5_expenses')}</h3>
        {topExpenses.length === 0 ? (
          <p className="text-sm text-gf-secondary">{t('secili_donemde_gider_kaydi')}</p>
        ) : (
          <ul className="divide-y divide-gf-divider -mx-2">
            {topExpenses.map((t) => <TransactionRow key={t.id} t={t} onClick={() => onEdit(t)} />)}
          </ul>
        )}
      </section>
    </div>
  )
}

type Money = (amount: number, currency?: string) => string

function niceMax(v: number): number {
  if (v <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(v)))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => v / exp <= s) ?? 10
  return step * exp
}

function TrendChart({ data, startDay, money }: { data: { p: Period; income: number; expense: number }[]; startDay: number; money: Money }) {
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const max = niceMax(Math.max(...data.flatMap((d) => [d.income, d.expense])))
  const ticks = [0, 0.5, 1]
  const H = 200

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h3 className="font-bold mr-auto">{t('web_trend_title', data.length)}</h3>
        <div className="flex items-center gap-4 text-xs text-gf-secondary">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-gf-green" /> {t('gelir')}</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-gf-red" /> {t('gider')}</span>
        </div>
        <button type="button" onClick={() => setAsTable(!asTable)} className="btn-ghost py-1 px-2.5 text-xs flex items-center gap-1.5" aria-pressed={asTable}>
          {asTable ? <BarChart3 size={13} /> : <Table2 size={13} />} {asTable ? t('web_chart') : t('web_table')}
        </button>
      </div>

      {asTable ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-gf-secondary text-left">
              <th className="font-semibold py-1.5">{t('web_period')}</th>
              <th className="font-semibold py-1.5 text-right">{t('gelir')}</th>
              <th className="font-semibold py-1.5 text-right">{t('gider')}</th>
              <th className="font-semibold py-1.5 text-right">{t('web_net')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gf-divider">
            {data.map((d) => (
              <tr key={`${d.p.year}-${d.p.month}`}>
                <td className="py-2">{periodLabel(d.p, startDay)}</td>
                <td className="py-2 text-right">{money(d.income)}</td>
                <td className="py-2 text-right">{money(d.expense)}</td>
                <td className={`py-2 text-right font-semibold ${d.income - d.expense < 0 ? 'text-gf-red' : ''}`}>{money(d.income - d.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-3">
          <div className="relative w-16 sm:w-20 shrink-0 text-[10px] sm:text-[11px] text-gf-secondary" style={{ height: H }}>
            {ticks.map((k) => (
              <span key={k} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: H - k * H }}>
                {money(max * k)}
              </span>
            ))}
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative" style={{ height: H }}>
              {ticks.map((k) => (
                <div key={k} className={`absolute inset-x-0 border-t ${k === 0 ? 'border-gf-divider' : 'border-gf-divider/50'}`} style={{ top: H - k * H }} />
              ))}
              <div className="absolute inset-0 flex">
                {data.map((d, i) => (
                  <div
                    key={`${d.p.year}-${d.p.month}`}
                    tabIndex={0}
                    role="img"
                    aria-label={t('web_trend_aria', periodLabel(d.p, startDay), money(d.income), money(d.expense))}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    className={`relative flex-1 flex items-end justify-center gap-[2px] rounded-lg outline-none ${hover === i ? 'bg-white/[0.03]' : ''}`}
                  >
                    <div className="w-full max-w-[24px] bg-gf-green rounded-t-[4px]" style={{ height: `${(d.income / max) * 100}%` }} />
                    <div className="w-full max-w-[24px] bg-gf-red rounded-t-[4px]" style={{ height: `${(d.expense / max) * 100}%` }} />
                    {hover === i && (
                      <div className={`absolute z-10 bottom-full mb-2 card ${i === 0 ? 'left-0' : i === data.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'} px-3 py-2 text-xs whitespace-nowrap shadow-xl pointer-events-none`}>
                        <div className="font-bold mb-1">{periodLabel(d.p, startDay)}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-gf-green" /> {t('gelir')} <b className="ml-auto pl-3">{money(d.income)}</b></div>
                        <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm bg-gf-red" /> {t('gider')} <b className="ml-auto pl-3">{money(d.expense)}</b></div>
                        <div className="flex items-center gap-1.5 text-gf-secondary border-t border-gf-divider mt-1 pt-1">{t('web_net')} <b className="ml-auto pl-3 text-white">{money(d.income - d.expense)}</b></div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex mt-2">
              {data.map((d, i) => (
                <div key={i} className={`flex-1 min-w-0 text-center text-[10px] sm:text-[11px] whitespace-nowrap ${i === data.length - 1 ? 'text-white font-semibold' : 'text-gf-secondary'}`}>
                  {formatShortMonth(d.p.year, d.p.month)}<span className="hidden sm:inline"> {String(d.p.year).slice(2)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function Breakdown({ title, byCategory, total, categories, money, empty }: {
  title: string
  byCategory: Record<string, number>
  total: number
  categories: CategoryView[]
  money: Money
  empty: string
}) {
  const rows = Object.entries(byCategory)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
  const top = rows.slice(0, 7)
  const rest = rows.slice(7).reduce((s, [, v]) => s + v, 0)
  const max = rows[0]?.[1] ?? 1

  return (
    <section className="card p-5">
      <div className="flex items-baseline justify-between mb-4">
        <h3 className="font-bold">{title}</h3>
        <span className="text-sm text-gf-secondary">{money(total)}</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-gf-secondary">{empty}</p>
      ) : (
        <ul className="space-y-3">
          {[...top.map(([id, v]) => ({ c: findCategory(categories, id), v })), ...(rest > 0 ? [{ c: null, v: rest }] : [])].map(({ c, v }) => (
            <li key={c?.id ?? 'other'} title={`${c?.name ?? t('diger')}: ${money(v)}`}>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c?.color ?? 'var(--color-gf-secondary)' }} />
                  <span className="truncate">{c?.name ?? t('diger')}</span>
                </span>
                <span className="text-gf-secondary shrink-0 pl-2">
                  <b className="text-white font-semibold">{money(v)}</b> · {formatPercent((v / total) * 100)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-gf-bg overflow-hidden">
                <div className="h-full rounded-r-[4px]" style={{ width: `${(v / max) * 100}%`, background: c?.color ?? 'var(--color-gf-secondary)' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
