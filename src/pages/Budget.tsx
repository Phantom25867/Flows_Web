import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, Pencil, Wallet } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { Progress, StatCard } from '../components/ui'
import { budgetSnapshot } from '../lib/budget'
import { amountInput, parseAmount } from '../lib/format'
import { iconFor } from '../lib/icons'
import type { Period } from '../lib/period'
import { saveBudget } from '../lib/repo'
import { summarize } from '../lib/stats'

export function Budget({ period }: { period: Period }) {
  const { uid, display, contributions, settings, categories, budget, money } = useApp()
  const [showAll, setShowAll] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [editingTotal, setEditingTotal] = useState(false)
  const [totalDraft, setTotalDraft] = useState('')

  const snap = useMemo(
    () => budgetSnapshot(display, contributions, period, settings.budgetStartDay),
    [display, contributions, period, settings.budgetStartDay],
  )
  const summary = useMemo(() => summarize(display, period, settings.budgetStartDay), [display, period, settings.budgetStartDay])

  const rows = useMemo(() => {
    return categories
      .filter((c) => c.type === 'EXPENSE' && !c.isCustom) // Telefon özel kategorilere limit koymaz.
      .map((c) => ({ category: c, spent: summary.expenseByCategory[c.id] ?? 0, limit: budget.categoryLimits[c.id] ?? 0 }))
      .filter((r) => showAll || r.limit > 0 || r.spent > 0)
      .sort((a, b) => (b.limit > 0 ? 1 : 0) - (a.limit > 0 ? 1 : 0) || b.spent - a.spent || a.category.sortOrder - b.category.sortOrder)
  }, [categories, summary, budget.categoryLimits, showAll])

  const limited = rows.filter((r) => r.limit > 0)
  const totalLimit = Object.values(budget.categoryLimits).reduce((s, v) => s + v, 0)
  const totalLimitedSpent = Object.keys(budget.categoryLimits).reduce((s, id) => s + (summary.expenseByCategory[id] ?? 0), 0)
  const overCount = limited.filter((r) => r.spent > r.limit).length

  const monthlyLimit = budget.monthlyLimit ?? 0
  const totalSpent = snap.fixedExpense + snap.variableExpense
  const totalRemaining = monthlyLimit - totalSpent
  const dailyShare = snap.isCurrent && monthlyLimit > 0 && totalRemaining > 0 ? totalRemaining / Math.max(1, snap.remainingDays) : 0

  function startTotalEdit() {
    setEditingTotal(true)
    setTotalDraft(monthlyLimit > 0 ? amountInput(monthlyLimit, settings.country) : '')
  }

  function saveTotal(e: FormEvent) {
    e.preventDefault()
    const value = totalDraft.trim() ? parseAmount(totalDraft, settings.country) : 0
    if (!Number.isFinite(value) || value < 0) return
    void saveBudget(uid, { ...budget, monthlyLimit: Math.round(value * 100) / 100 })
    setEditingTotal(false)
  }

  function startEdit(id: string) {
    setEditingId(id)
    const v = budget.categoryLimits[id]
    setDraft(v ? amountInput(v, settings.country) : '')
  }

  function saveLimit(e: FormEvent) {
    e.preventDefault()
    if (!editingId) return
    const value = draft.trim() ? parseAmount(draft, settings.country) : 0
    if (!Number.isFinite(value) || value < 0) return
    const limits = { ...budget.categoryLimits }
    if (value > 0) limits[editingId] = Math.round(value * 100) / 100
    else delete limits[editingId]
    void saveBudget(uid, { ...budget, categoryLimits: limits })
    setEditingId(null)
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StatCard icon={<ArrowUpRight size={18} />} label="Gelir" value={money(snap.income)} tone="text-gf-green" />
        <StatCard
          icon={<ArrowDownRight size={18} />}
          label="Harcanan"
          value={money(snap.fixedExpense + snap.variableExpense)}
          tone="text-gf-red"
          hint={`Sabit ${money(snap.fixedExpense)} · Değişken ${money(snap.variableExpense)}`}
        />
        <StatCard
          icon={<CalendarClock size={18} />}
          label="Ödenmemiş sabit ödemeler"
          value={money(snap.unpaidReserve)}
          tone="text-gf-orange"
          hint={snap.isCurrent ? `${snap.unpaidCount} ödeme bu dönem için ayrıldı` : 'Yalnızca içinde bulunulan dönemde hesaplanır'}
        />
        <StatCard
          icon={<Wallet size={18} />}
          label="Harcanabilir"
          value={money(snap.safeToSpend)}
          tone={snap.safeToSpend >= 0 ? 'text-gf-green' : 'text-gf-red'}
          hint={
            snap.isCurrent
              ? snap.dailySafeLimit > 0
                ? `Günde ${money(snap.dailySafeLimit)} · ${snap.remainingDays} gün kaldı`
                : 'Bu dönem için harcanabilir tutar kalmadı'
              : `Birikime ayrılan ${money(snap.savingsAllocated)}`
          }
        />
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h3 className="font-bold">Aylık toplam bütçe</h3>
            <p className="text-xs text-gf-secondary mt-0.5">
              Dönemdeki bütün harcamalar bu sınıra sayılır. Telefonla eşitlenir; %80'e gelince ve aşılınca telefon bildirim gönderir.
            </p>
          </div>
          {editingTotal ? (
            <form onSubmit={saveTotal} className="flex items-center gap-1.5">
              <input
                autoFocus
                inputMode="decimal"
                className="input w-32 py-1 px-2"
                placeholder="Sınır yok"
                aria-label="Aylık toplam bütçe"
                value={totalDraft}
                onChange={(e) => setTotalDraft(e.target.value)}
              />
              <button type="submit" className="btn-primary py-1 px-3 text-xs">Kaydet</button>
              <button type="button" className="btn-ghost py-1 px-2 text-xs" onClick={() => setEditingTotal(false)}>Vazgeç</button>
            </form>
          ) : (
            <button type="button" className="btn-ghost py-1 px-3 text-xs flex items-center gap-1.5" onClick={startTotalEdit}>
              <Pencil size={13} /> {monthlyLimit > 0 ? 'Düzenle' : 'Sınır koy'}
            </button>
          )}
        </div>
        {monthlyLimit > 0 && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm mb-2">
              <span className="text-gf-secondary">
                <b className="text-white">{money(totalSpent)}</b> / {money(monthlyLimit)}
              </span>
              <span className={totalRemaining >= 0 ? 'text-gf-green font-semibold' : 'text-gf-red font-semibold'}>
                {totalRemaining >= 0 ? `Kalan ${money(totalRemaining)}` : `Aşım ${money(-totalRemaining)}`}
              </span>
            </div>
            <Progress
              ratio={totalSpent / monthlyLimit}
              color={totalSpent > monthlyLimit ? 'var(--color-gf-red)' : totalSpent >= monthlyLimit * 0.8 ? 'var(--color-gf-orange)' : 'var(--color-gf-green)'}
              label="Aylık toplam bütçe kullanımı"
            />
            {dailyShare > 0 && <p className="text-xs text-gf-secondary mt-2">Dönem sonuna kadar günde {money(dailyShare)} harcayabilirsin.</p>}
          </div>
        )}
      </section>

      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="mr-auto">
            <h3 className="font-bold">Kategori limitleri</h3>
            <p className="text-xs text-gf-secondary mt-0.5">
              Limitler ana para biriminde tutulur ve telefondaki uygulamayla eşitlenir. %80'e gelince ve aşılınca telefon bildirim gönderir.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-gf-secondary cursor-pointer">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-[var(--color-gf-green)]" />
            Tüm gider kategorilerini göster
          </label>
        </div>

        {totalLimit > 0 && (
          <div className="rounded-xl bg-gf-bg/60 border border-gf-divider p-4 mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm mb-2">
              <span className="font-semibold">Limitli kategorilerde toplam</span>
              <span className="text-gf-secondary">
                <b className="text-white">{money(totalLimitedSpent)}</b> / {money(totalLimit)}
              </span>
            </div>
            <Progress
              ratio={totalLimitedSpent / totalLimit}
              color={totalLimitedSpent > totalLimit ? 'var(--color-gf-red)' : totalLimitedSpent >= totalLimit * 0.8 ? 'var(--color-gf-orange)' : 'var(--color-gf-green)'}
              label="Toplam limit kullanımı"
            />
            {overCount > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-gf-red mt-2">
                <AlertTriangle size={13} /> {overCount} kategoride limit aşıldı
              </p>
            )}
          </div>
        )}

        {rows.length === 0 ? (
          <p className="text-sm text-gf-secondary py-6 text-center">
            Bu dönemde harcama ya da limit yok. “Tüm gider kategorilerini göster” ile bir kategoriye limit koyabilirsiniz.
          </p>
        ) : (
          <ul className="divide-y divide-gf-divider">
            {rows.map(({ category, spent, limit }) => {
              const Icon = iconFor(category.icon)
              const over = limit > 0 && spent > limit
              const near = limit > 0 && !over && spent >= limit * 0.8
              const barColor = over ? 'var(--color-gf-red)' : near ? 'var(--color-gf-orange)' : category.color
              return (
                <li key={category.id} className="py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center" style={{ background: `${category.color.slice(0, 7)}26`, color: category.color }}>
                      <Icon size={18} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
                        <span className="font-semibold truncate">{category.name}</span>
                        {editingId === category.id ? (
                          <form onSubmit={saveLimit} className="flex items-center gap-1.5">
                            <input
                              autoFocus
                              inputMode="decimal"
                              className="input w-28 py-1 px-2"
                              placeholder="Limit yok"
                              aria-label={`${category.name} limiti`}
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => e.key === 'Escape' && setEditingId(null)}
                            />
                            <button type="submit" className="btn-primary py-1 px-2.5 text-xs">Kaydet</button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEdit(category.id)}
                            className="flex items-center gap-1.5 text-gf-secondary hover:text-white"
                            aria-label={`${category.name} limitini düzenle`}
                          >
                            <span className={over ? 'text-gf-red font-semibold' : near ? 'text-gf-orange font-semibold' : ''}>{money(spent)}</span>
                            <span>/ {limit > 0 ? money(limit) : 'limit yok'}</span>
                            <Pencil size={13} />
                          </button>
                        )}
                      </div>
                      {limit > 0 && (
                        <div className="mt-2 flex items-center gap-3">
                          <div className="flex-1"><Progress ratio={spent / limit} color={barColor} label={`${category.name} limit kullanımı`} /></div>
                          <span className={`text-xs w-24 text-right ${over ? 'text-gf-red' : 'text-gf-secondary'}`}>
                            {over ? `${money(spent - limit)} aşıldı` : `${money(limit - spent)} kaldı`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
