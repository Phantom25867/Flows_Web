import { PiggyBank, Plus, Target, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { formatPercent, t } from '../i18n'
import { Empty, Progress } from '../components/ui'
import { amountInput, formatDate, parseAmount } from '../lib/format'
import { newId } from '../lib/model'
import { periodLabel, periodOf, samePeriod } from '../lib/period'
import { deleteContribution, saveBudget, saveContribution } from '../lib/repo'

const round2 = (v: number) => Math.round(v * 100) / 100

export function Savings() {
  const { uid, budget, contributions, settings, money } = useApp()
  const [addDraft, setAddDraft] = useState('')
  /** Telefondaki gibi: tutar girildikten sonra bütçeden düşülüp düşülmeyeceği sorulur. */
  const [pendingAdd, setPendingAdd] = useState<number | null>(null)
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
    if (!Number.isFinite(value) || value <= 0) return setNote({ text: t('web_invalid_amount'), error: true })
    if (target <= 0) return setNote({ text: t('web_set_target_first'), error: true })
    if (round2(Math.min(value, remaining)) <= 0) return setNote({ text: t('web_target_already_reached'), error: true })
    setNote(null)
    setPendingAdd(value)
  }

  /** [fromBudget] false ise tutar harcanabilir bütçeden düşmez (Android SavingsSourceDialog). */
  function confirmAdd(fromBudget: boolean) {
    const value = pendingAdd
    setPendingAdd(null)
    if (value === null) return
    const amount = round2(Math.min(value, remaining))
    if (amount <= 0) return setNote({ text: t('web_target_already_reached'), error: true })
    void saveBudget(uid, budget, { ...budget, savingsCurrent: round2(Math.min(target, current + amount)) })
    void saveContribution(uid, { id: newId(), amount, timestamp: Date.now(), fromBudget })
    setAddDraft('')
    setNote({ text: t('birikim_kumbarasina_eklendi', money(amount)) + (amount < value ? ' ' + t('web_amount_capped') : '') })
  }

  function saveTarget(e: FormEvent) {
    e.preventDefault()
    const v = targetDraft?.trim() ? parseAmount(targetDraft, settings.country) : 0
    if (!Number.isFinite(v) || v < 0) return
    void saveBudget(uid, budget, { ...budget, savingsTarget: round2(v) })
    setTargetDraft(null)
  }

  function saveCurrent(e: FormEvent) {
    e.preventDefault()
    const v = currentDraft?.trim() ? parseAmount(currentDraft, settings.country) : 0
    if (!Number.isFinite(v) || v < 0) return
    void saveBudget(uid, budget, { ...budget, savingsCurrent: round2(v) })
    setCurrentDraft(null)
  }

  function remove(id: string, amount: number) {
    void deleteContribution(uid, id)
    void saveBudget(uid, budget, { ...budget, savingsCurrent: round2(Math.max(0, current - amount)) })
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
            <div className="text-xs font-semibold text-gf-secondary">{t('kumbara_birikim_hedefi')}</div>
            <div className="text-3xl font-extrabold tracking-tight mt-1">
              {money(current)}
              {target > 0 && <span className="text-base font-semibold text-gf-secondary"> / {money(target)}</span>}
            </div>
            {target > 0 ? (
              <>
                <div className="mt-3"><Progress ratio={ratio} color="var(--color-gf-blue)" label={t('kumbara_birikim_hedefi')} /></div>
                <div className="flex justify-between text-xs text-gf-secondary mt-1.5">
                  <span>{t('web_percent_done', formatPercent(Math.min(100, ratio * 100)))}</span>
                  <span>{reached ? `${t('hedef_tamam')} 🎉` : t('kalan', money(remaining))}</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-gf-secondary mt-2">{t('web_no_target_yet')}</p>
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
          <h3 className="font-bold flex items-center gap-2"><Plus size={16} className="text-gf-green" /> {t('web_add_to_savings')}</h3>
          {pendingAdd === null ? (
            <>
              <input className="input" inputMode="decimal" placeholder={t('tutar')} aria-label={t('tutar')} value={addDraft} onChange={(e) => setAddDraft(e.target.value)} />
              <button type="submit" className="btn-primary w-full" disabled={target <= 0 || reached}>{t('ekle')}</button>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">{t('birikim_kaynak_sor')}</p>
              <p className="text-xs text-gf-secondary">{money(round2(Math.min(pendingAdd, remaining)))}</p>
              <button type="button" className="btn-primary w-full" onClick={() => confirmAdd(true)}>{t('birikim_kaynak_butce')}</button>
              <button type="button" className="btn-ghost w-full" onClick={() => confirmAdd(false)}>{t('birikim_kaynak_disari')}</button>
              <button type="button" className="text-xs text-gf-secondary hover:underline w-full" onClick={() => setPendingAdd(null)}>{t('iptal')}</button>
            </>
          )}
        </form>

        <form onSubmit={saveTarget} className="card p-5 space-y-3">
          <h3 className="font-bold flex items-center gap-2"><Target size={16} className="text-gf-blue" /> {t('web_target')}</h3>
          <input
            className="input"
            inputMode="decimal"
            placeholder={t('hedef_tutar', settings.mainCurrency)}
            aria-label={t('hedef_tutar', settings.mainCurrency)}
            value={targetDraft ?? asInput(target)}
            onChange={(e) => setTargetDraft(e.target.value)}
          />
          <button type="submit" className="btn-ghost w-full" disabled={targetDraft === null}>{t('kaydet')}</button>
        </form>

        <form onSubmit={saveCurrent} className="card p-5 space-y-3">
          <h3 className="font-bold flex items-center gap-2"><PiggyBank size={16} className="text-gf-secondary" /> {t('mevcut_birikim', settings.mainCurrency)}</h3>
          <input
            className="input"
            inputMode="decimal"
            placeholder="0"
            aria-label={t('mevcut_birikim', settings.mainCurrency)}
            value={currentDraft ?? asInput(current)}
            onChange={(e) => setCurrentDraft(e.target.value)}
          />
          <button type="submit" className="btn-ghost w-full" disabled={currentDraft === null}>{t('kaydet')}</button>
          <p className="text-xs text-gf-secondary">{t('web_savings_fix_hint')}</p>
        </form>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="font-bold">{t('web_contribution_history')}</h3>
          <span className="text-xs text-gf-secondary">
            {periodLabel(thisPeriod, settings.budgetStartDay)}: <b className="text-white">{money(thisPeriodTotal)}</b>
          </span>
        </div>
        {sorted.length === 0 ? (
          <Empty icon={<PiggyBank size={22} />} title={t('web_no_contributions')} text={t('web_no_contributions_text')} />
        ) : (
          <ul className="divide-y divide-gf-divider">
            {sorted.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <span className="w-8 h-8 rounded-lg bg-gf-blue/15 text-gf-blue grid place-items-center"><Plus size={15} /></span>
                <span className="flex-1 text-sm text-gf-secondary">{formatDate(c.timestamp)}</span>
                <span className="text-xs text-gf-secondary">{c.fromBudget ? t('birikim_etiket_butce') : t('birikim_etiket_disari')}</span>
                <span className="font-bold text-sm">{money(c.amount)}</span>
                <button type="button" onClick={() => remove(c.id, c.amount)} className="p-1.5 text-gf-secondary hover:text-gf-red" aria-label={t('sil')}>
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
