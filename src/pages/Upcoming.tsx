import { CalendarClock, CheckCircle2, Repeat } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { Empty } from '../components/ui'
import { recurringKey, recurringPlans, upcomingPayments, type UpcomingPayment } from '../lib/budget'
import { findCategory } from '../lib/categories'
import { convert } from '../lib/currency'
import { formatDate } from '../lib/format'
import { iconFor } from '../lib/icons'
import { newId, type Transaction } from '../lib/model'
import { saveSettings } from '../lib/repo'

const WEEKDAY = ['', 'Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']

export function frequencyLabel(t: Pick<Transaction, 'recurringPeriod' | 'recurringDayOfWeek' | 'recurringDayOfMonth'>): string {
  if (t.recurringPeriod === 'DAILY') return 'Her gün'
  if (t.recurringPeriod === 'WEEKLY') return `Her ${WEEKDAY[Math.min(7, Math.max(1, t.recurringDayOfWeek))]}`
  return `Her ayın ${t.recurringDayOfMonth}. günü`
}

export const dueText = (d: number) => (d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : `${d} gün sonra`)

interface Props {
  onEdit: (t: DisplayTransaction) => void
  onNew: (t: Transaction) => void
}

export function Upcoming({ onEdit, onNew }: Props) {
  const { uid, display, settings, categories, money, rates } = useApp()
  const [horizon, setHorizon] = useState(settings.storyHorizonDays)
  const upcoming = useMemo(() => upcomingPayments(display, horizon), [display, horizon])
  const plans = useMemo(() => recurringPlans(display), [display])
  const planByKey = useMemo(() => new Map(plans.map((p) => [recurringKey(p), p])), [plans])
  const total = upcoming.reduce((s, u) => s + (convert(u.amount, u.currencyCode, settings.mainCurrency, rates) ?? 0), 0)

  // "Ödendi" kaydı: planın son kaydının bugünkü tarihli kopyası; onay için işlem penceresinde açılır.
  // Telefondaki kural: aylık planda aynı ay, haftalıkta vadeden önceki 7 gün içinde bir kayıt ödendi sayılır.
  function pay(u: UpcomingPayment) {
    const template = planByKey.get(u.key)
    if (!template) return
    const { mainAmount: _m, ...plain } = template
    void _m
    onNew({ ...plain, id: newId(), timestamp: Date.now(), isAiScanned: false, recurringId: u.key })
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="mr-auto">
            <h3 className="font-bold">Yaklaşan ödemeler</h3>
            <p className="text-xs text-gf-secondary mt-0.5">
              Önümüzdeki {horizon} gün içinde vadesi gelen, henüz ödenmemiş tekrarlayan giderler.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-gf-divider p-1" role="group" aria-label="Zaman aralığı">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={horizon === d}
                onClick={() => {
                  setHorizon(d)
                  void saveSettings(uid, { storyHorizonDays: d })
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${horizon === d ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white'}`}
              >
                {d} gün
              </button>
            ))}
          </div>
        </div>

        {upcoming.length === 0 ? (
          <Empty
            icon={<CheckCircle2 size={22} />}
            title="Yaklaşan ödeme yok"
            text="Bu aralıkta ödenmemiş tekrarlayan gider görünmüyor. Bir gideri eklerken “Tekrarlayan” seçeneğini açarsanız burada takip edilir."
          />
        ) : (
          <>
            <ul className="divide-y divide-gf-divider">
              {upcoming.map((u) => {
                const category = findCategory(categories, u.categoryId)
                const Icon = iconFor(category.icon)
                const urgent = u.daysLeft <= 1
                return (
                  <li key={u.key} className="flex items-center gap-3 py-3">
                    <span className="w-10 h-10 shrink-0 rounded-xl grid place-items-center" style={{ background: `${category.color.slice(0, 7)}26`, color: category.color }}>
                      <Icon size={18} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate">{u.title || category.name}</span>
                      <span className="block text-xs text-gf-secondary">
                        <span className={`sm:hidden font-semibold ${urgent ? 'text-gf-orange' : ''}`}>{dueText(u.daysLeft)} · </span>
                        {formatDate(u.dueMillis, settings.country)}
                        {planByKey.get(u.key) && ` · ${frequencyLabel(planByKey.get(u.key)!)}`}
                      </span>
                    </span>
                    <span className={`hidden sm:inline text-xs font-bold px-2 py-1 rounded-lg ${urgent ? 'bg-gf-orange/15 text-gf-orange' : 'bg-gf-card text-gf-secondary'}`}>
                      {dueText(u.daysLeft)}
                    </span>
                    <span className="sm:w-28 text-right text-sm font-bold">{money(u.amount, u.currencyCode)}</span>
                    <button type="button" onClick={() => pay(u)} className="btn-ghost py-1.5 px-3 text-xs">Ödendi</button>
                  </li>
                )
              })}
            </ul>
            <div className="flex justify-between text-sm border-t border-gf-divider pt-3 mt-1">
              <span className="text-gf-secondary">Toplam</span>
              <b>{money(total)}</b>
            </div>
          </>
        )}
      </section>

      <section className="card p-5">
        <h3 className="font-bold mb-1">Tekrarlayan planlar</h3>
        <p className="text-xs text-gf-secondary mb-3">Düzenlemek için bir plana tıklayın; değişiklik telefonda da görünür.</p>
        {plans.length === 0 ? (
          <Empty icon={<Repeat size={22} />} title="Tekrarlayan işlem yok" text="Kira, fatura, maaş gibi düzenli işlemleri tekrarlayan olarak eklediğinizde burada listelenir." />
        ) : (
          <ul className="divide-y divide-gf-divider">
            {plans.map((p) => {
              const category = findCategory(categories, p.categoryId)
              const Icon = iconFor(category.icon)
              const income = p.type === 'INCOME'
              return (
                <li key={recurringKey(p)}>
                  <button type="button" onClick={() => onEdit(p)} className="w-full flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-lg hover:bg-gf-card text-left">
                    <span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center" style={{ background: `${category.color.slice(0, 7)}26`, color: category.color }}>
                      <Icon size={17} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate">{p.title || category.name}</span>
                      <span className="block text-xs text-gf-secondary">{frequencyLabel(p)} · {category.name}</span>
                    </span>
                    <span className={`text-sm font-bold ${income ? 'text-gf-green' : ''}`}>
                      {income ? '+' : '−'}{money(p.amount, p.currencyCode)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <p className="text-xs text-gf-secondary flex items-center gap-1.5">
        <CalendarClock size={13} /> Ödeme hatırlatmaları telefondaki uygulamadan bildirim olarak gelir.
      </p>
    </div>
  )
}
