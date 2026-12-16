import { PiggyBank, Plus, Target, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { Empty, Progress } from '../components/ui'
import { amountInput, formatDate, parseAmount } from '../lib/format'
import { newId } from '../lib/model'
import { periodLabel, periodOf, samePeriod } from '../lib/period'
import { deleteContribution, saveBudget, saveContribution } from '../lib/repo'

const round2 = (v: number) => Math.round(v * 100) / 100

export function Savings() {
  const { uid, budget, contributions, settings, money } = useApp()
  const [addDraft, setAddDraft] = useState('')
  const [targetDraft, setTargetDraft] = useState<string | null>(null)
  const [currentDraft, setCurrentDraft] = useState<string | null>(null)
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null)

  const target = budget.savingsTarget
  const current = budget.savingsCurrent
  const remaining = Math.max(0, target - current)
  const ratio = target > 0 ? current / target : 0
  const reached = target > 0 && current >= target

  const thisPeriod = periodOf(Date.now(), settings.budgetStartDay)
  const sorted = useMemo(() => [...contributions].sort((a, b) => b.timestamp - a.timestamp), [contributions])
  const thisPeriodTotal = sorted
    .filter((c) => samePeriod(periodOf(c.timestamp, settings.budgetStartDay), thisPeriod))
    .reduce((s, c) => s + c.amount, 0)

  // Telefondaki gibi: eklenen tutar hedefi aşamaz.
  function add(e: FormEvent) {
    e.preventDefault()
    const value = parseAmount(addDraft, settings.country)
    if (!Number.isFinite(value) || value <= 0) return setNote({ text: 'Geçerli bir tutar girin.', error: true })
    if (target <= 0) return setNote({ text: 'Önce bir birikim hedefi belirleyin.', error: true })
    const amount = round2(Math.min(value, remaining))
    if (amount <= 0) return setNote({ text: 'Hedefe zaten ulaştınız.', error: true })
    void saveBudget(uid, { ...budget, savingsCurrent: round2(Math.min(target, current + amount)) })
    void saveContribution(uid, { id: newId(), amount, timestamp: Date.now() })
    setAddDraft('')
    setNote({ text: `${money(amount)} kumbaraya eklendi.${amount < value ? ' Hedefi aşmamak için tutar sınırlandı.' : ''}` })
  }

  function saveTarget(e: FormEvent) {
    e.preventDefault()
    const v = targetDraft?.trim() ? parseAmount(targetDraft, settings.country) : 0
    if (!Number.isFinite(v) || v < 0) return
    void saveBudget(uid, { ...budget, savingsTarget: round2(v) })
    setTargetDraft(null)
  }

  function saveCurrent(e: FormEvent) {
    e.preventDefault()
    const v = currentDraft?.trim() ? parseAmount(currentDraft, settings.country) : 0
    if (!Number.isFinite(v) || v < 0) return
    void saveBudget(uid, { ...budget, savingsCurrent: round2(v) })
    setCurrentDraft(null)
  }

  function remove(id: string, amount: number) {
    void deleteContribution(uid, id)
    void saveBudget(uid, { ...budget, savingsCurrent: round2(Math.max(0, current - amount)) })
  }

  const asInput = (v: number) => (v ? amountInput(v, settings.country) : '')

  return (
    <div className="space-y-5 max-w-4xl">
      <section className="card p-6">
        <div className="flex flex-wrap items-start gap-5">
          <span className="w-14 h-14 rounded-2xl bg-gf-blue/15 text-gf-blue grid place-items-center shrink-0">
            <PiggyBank size={28} />
          </span>
          <div className="flex-1 min-w-60">
            <div className="text-xs font-semibold text-gf-secondary">Birikim kumbarası</div>
            <div className="text-3xl font-extrabold tracking-tight mt-1">
              {money(current)}
              {target > 0 && <span className="text-base font-semibold text-gf-secondary"> / {money(target)}</span>}
            </div>
            {target > 0 ? (
              <>
                <div className="mt-3"><Progress ratio={ratio} color="var(--color-gf-blue)" label="Birikim hedefi ilerlemesi" /></div>
                <div className="flex justify-between text-xs text-gf-secondary mt-1.5">
                  <span>%{Math.min(100, Math.round(ratio * 100))} tamamlandı</span>
                  <span>{reached ? 'Hedefe ulaşıldı 🎉' : `${money(remaining)} kaldı`}</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-gf-secondary mt-2">Henüz bir hedef yok. Aşağıdan bir birikim hedefi belirleyin.</p>
            )}
          </div>
        </div>
      </section>

      {note && (
        <p className={`text-xs rounded-lg px-3 py-2 border ${note.error ? 'text-gf-red bg-gf-red/10 border-gf-red/30' : 'text-gf-green bg-gf-green/10 border-gf-green/30'}`}>
          {note.text}
        </p>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <form onSubmit={add} className="card p-5 space-y-3">
          <h3 className="font-bold flex items-center gap-2"><Plus size={16} className="text-gf-green" /> Kumbaraya ekle</h3>
          <input className="input" inputMode="decimal" placeholder="Tutar" aria-label="Eklenecek tutar" value={addDraft} onChange={(e) => setAddDraft(e.target.value)} />
          <button type="submit" className="btn-primary w-full" disabled={target <= 0 || reached}>Ekle</button>
          <p className="text-xs text-gf-secondary">Eklenen tutar bu dönemin harcanabilir bütçesinden düşülür.</p>
        </form>

        <form onSubmit={saveTarget} className="card p-5 space-y-3">
          <h3 className="font-bold flex items-center gap-2"><Target size={16} className="text-gf-blue" /> Hedef</h3>
          <input
            className="input"
            inputMode="decimal"
            placeholder="Hedef tutar"
            aria-label="Birikim hedefi"
            value={targetDraft ?? asInput(target)}
            onChange={(e) => setTargetDraft(e.target.value)}
          />
          <button type="submit" className="btn-ghost w-full" disabled={targetDraft === null}>Hedefi kaydet</button>
        </form>

        <form onSubmit={saveCurrent} className="card p-5 space-y-3">
          <h3 className="font-bold flex items-center gap-2"><PiggyBank size={16} className="text-gf-secondary" /> Mevcut birikim</h3>
          <input
            className="input"
            inputMode="decimal"
            placeholder="0"
            aria-label="Mevcut birikim"
            value={currentDraft ?? asInput(current)}
            onChange={(e) => setCurrentDraft(e.target.value)}
          />
          <button type="submit" className="btn-ghost w-full" disabled={currentDraft === null}>Düzelt</button>
          <p className="text-xs text-gf-secondary">Yalnızca toplamı düzeltir, geçmişe kayıt eklemez.</p>
        </form>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-bold">Katkı geçmişi</h3>
          <span className="text-xs text-gf-secondary">
            {periodLabel(thisPeriod, settings.budgetStartDay)}: <b className="text-white">{money(thisPeriodTotal)}</b>
          </span>
        </div>
        {sorted.length === 0 ? (
          <Empty icon={<PiggyBank size={22} />} title="Henüz katkı yok" text="Kumbaraya eklediğiniz tutarlar burada tarihleriyle listelenir." />
        ) : (
          <ul className="divide-y divide-gf-divider">
            {sorted.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <span className="w-8 h-8 rounded-lg bg-gf-blue/15 text-gf-blue grid place-items-center"><Plus size={15} /></span>
                <span className="flex-1 text-sm text-gf-secondary">{formatDate(c.timestamp, settings.country)}</span>
                <span className="font-bold text-sm">{money(c.amount)}</span>
                <button type="button" onClick={() => remove(c.id, c.amount)} className="p-1.5 text-gf-secondary hover:text-gf-red" aria-label="Katkıyı sil">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
