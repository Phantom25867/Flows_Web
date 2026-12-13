import { ArrowDownRight, ArrowUpRight, PiggyBank, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { TransactionRow } from '../components/TransactionRow'
import { findCategory } from '../lib/categories'
import type { Period } from '../lib/period'
import { summarize } from '../lib/stats'

interface Props {
  period: Period
  onEdit: (t: DisplayTransaction) => void
  onShowAll: () => void
}

export function Dashboard({ period, onEdit, onShowAll }: Props) {
  const { display, settings, categories, budget, money, unconvertedCount } = useApp()
  const summary = useMemo(() => summarize(display, period, settings.budgetStartDay), [display, period, settings.budgetStartDay])

  const breakdown = useMemo(() => {
    const ids = new Set([...Object.keys(summary.expenseByCategory), ...Object.keys(budget.categoryLimits)])
    return [...ids]
      .map((id) => ({ category: findCategory(categories, id), spent: summary.expenseByCategory[id] ?? 0, limit: budget.categoryLimits[id] ?? 0 }))
      .filter((x) => x.spent > 0 || x.limit > 0)
      .sort((a, b) => b.spent - a.spent)
  }, [summary, budget.categoryLimits, categories])

  const recent = display.slice(0, 6)
  const savingsPct = budget.savingsTarget > 0 ? Math.min(100, (budget.savingsCurrent / budget.savingsTarget) * 100) : 0

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard icon={<ArrowUpRight size={18} />} label="Gelir" value={money(summary.income)} tone="text-gf-green" />
        <StatCard icon={<ArrowDownRight size={18} />} label="Gider" value={money(summary.expense)} tone="text-gf-red" />
        <StatCard
          icon={<Wallet size={18} />}
          label="Net"
          value={money(summary.net)}
          tone={summary.net >= 0 ? 'text-gf-green' : 'text-gf-red'}
        />
      </div>

      {unconvertedCount > 0 && (
        <p className="text-xs text-gf-orange bg-gf-orange/10 border border-gf-orange/30 rounded-lg px-3 py-2">
          {unconvertedCount} işlem için döviz kuru alınamadı; toplamlara katılmadı. İnternet bağlantısı gelince kurlar güncellenir.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <section className="card p-5 lg:col-span-3">
          <h3 className="font-bold mb-4">Kategorilere Göre Harcama</h3>
          {breakdown.length === 0 ? (
            <p className="text-sm text-gf-secondary">Bu dönemde henüz harcama yok.</p>
          ) : (
            <ul className="space-y-3.5">
              {breakdown.map(({ category, spent, limit }) => {
                const ratio = limit > 0 ? spent / limit : summary.expense > 0 ? spent / summary.expense : 0
                const over = limit > 0 && spent > limit
                const near = limit > 0 && !over && spent >= limit * 0.8
                return (
                  <li key={category.id}>
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: category.color }} />
                        {category.name}
                      </span>
                      <span className={over ? 'text-gf-red font-semibold' : near ? 'text-gf-orange font-semibold' : 'text-gf-secondary'}>
                        {money(spent)}
                        {limit > 0 && <span className="text-gf-secondary font-normal"> / {money(limit)}</span>}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-gf-bg overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, ratio * 100)}%`,
                          background: over ? 'var(--color-gf-red)' : near ? 'var(--color-gf-orange)' : category.color,
                        }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="card p-5 lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold">Son İşlemler</h3>
            <button type="button" onClick={onShowAll} className="text-xs text-gf-blue hover:underline">Tümü</button>
          </div>
          {recent.length === 0 ? (
            <p className="text-sm text-gf-secondary">Henüz işlem yok. Sağ üstteki “Gelir” ya da “Gider” butonuyla ekleyebilirsiniz.</p>
          ) : (
            <ul className="divide-y divide-gf-divider -mx-2">
              {recent.map((t) => (
                <TransactionRow key={t.id} t={t} onClick={() => onEdit(t)} />
              ))}
            </ul>
          )}

          {budget.savingsTarget > 0 && (
            <div className="mt-auto pt-5">
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="flex items-center gap-2 font-semibold"><PiggyBank size={16} className="text-gf-blue" /> Birikim</span>
                <span className="text-gf-secondary">{money(budget.savingsCurrent)} / {money(budget.savingsTarget)}</span>
              </div>
              <div className="h-2 rounded-full bg-gf-bg overflow-hidden">
                <div className="h-full rounded-full bg-gf-blue" style={{ width: `${savingsPct}%` }} />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) {
  return (
    <div className="card p-5">
      <div className={`flex items-center gap-2 text-xs font-semibold ${tone}`}>{icon} {label}</div>
      <div className="text-2xl font-extrabold mt-2 tracking-tight">{value}</div>
    </div>
  )
}
