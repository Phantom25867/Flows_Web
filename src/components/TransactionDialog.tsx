import { Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { iconFor } from '../lib/icons'
import { useApp } from '../AppContext'
import { CURRENCIES } from '../lib/currency'
import { amountInput, decimalSeparator, fromDateInput, parseAmount, toDateInput } from '../lib/format'
import { type PaymentMethod, type RecurringPeriod, type Transaction, type TxType, newId } from '../lib/model'
import { deleteTransaction, saveTransaction } from '../lib/repo'

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  CREDIT_CARD: 'Kredi Kartı',
  DEBIT_CARD: 'Banka Kartı',
  CASH: 'Nakit',
}

const PERIOD_LABELS: Record<RecurringPeriod, string> = { DAILY: 'Her gün', WEEKLY: 'Her hafta', MONTHLY: 'Her ay' }
// Android Calendar.DAY_OF_WEEK: 1 = Pazar, 2 = Pazartesi … 7 = Cumartesi. Liste Pazartesi'den başlar.
const WEEKDAYS: { value: number; label: string }[] = [
  { value: 2, label: 'Pazartesi' },
  { value: 3, label: 'Salı' },
  { value: 4, label: 'Çarşamba' },
  { value: 5, label: 'Perşembe' },
  { value: 6, label: 'Cuma' },
  { value: 7, label: 'Cumartesi' },
  { value: 1, label: 'Pazar' },
]

export function newTransaction(type: TxType, currency: string): Transaction {
  const now = new Date()
  return {
    id: newId(),
    title: '',
    amount: 0,
    currencyCode: currency,
    type,
    categoryId: type === 'INCOME' ? 'inc_salary' : 'exp_dining',
    subCategoryId: null,
    accountId: 'default',
    timestamp: now.getTime(),
    note: '',
    paymentMethod: 'CREDIT_CARD',
    isAiScanned: false,
    isRecurring: false,
    recurringPeriod: null,
    // Android Calendar.DAY_OF_WEEK: 1 = Pazar … 7 = Cumartesi (JS getDay 0 = Pazar)
    recurringDayOfWeek: now.getDay() + 1,
    recurringDayOfMonth: now.getDate(),
    recurringId: null,
  }
}

interface Props {
  initial: Transaction
  isNew: boolean
  onClose: () => void
}

export function TransactionDialog({ initial, isNew, onClose }: Props) {
  const { uid, categories, settings } = useApp()
  const [t, setT] = useState<Transaction>(initial)
  const [amountText, setAmountText] = useState(initial.amount > 0 ? amountInput(initial.amount, settings.country) : '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const typeCategories = useMemo(() => categories.filter((c) => c.type === (t.type === 'INCOME' ? 'INCOME' : 'EXPENSE')), [categories, t.type])
  const selectedCategory = categories.find((c) => c.id === t.categoryId)

  // Esc ile kapanır; pencere açıkken arkadaki sayfa kaymaz (telefonda önemli).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  const update = (patch: Partial<Transaction>) => setT((prev) => ({ ...prev, ...patch }))

  function setType(type: TxType) {
    if (type === t.type) return
    const first = categories.find((c) => c.type === (type === 'INCOME' ? 'INCOME' : 'EXPENSE'))
    update({ type, categoryId: first?.id ?? t.categoryId, subCategoryId: null })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const amount = parseAmount(amountText, settings.country)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Geçerli bir tutar girin.')
      return
    }
    if (!t.title.trim()) {
      setError('Bir başlık girin.')
      return
    }
    const rounded = Math.round(amount * 100) / 100
    void saveTransaction(uid, {
      ...t,
      title: t.title.trim(),
      amount: rounded,
      recurringPeriod: t.isRecurring ? (t.recurringPeriod ?? 'MONTHLY') : null,
      recurringId: t.isRecurring ? (t.recurringId ?? t.id) : t.recurringId,
    })
    onClose()
  }

  function remove() {
    void deleteTransaction(uid, t.id)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Yeni İşlem' : 'İşlemi Düzenle'}
        className="card w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto p-5 sm:p-6 pb-0 sm:pb-0 rounded-b-none sm:rounded-b-2xl"
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">{isNew ? 'Yeni İşlem' : 'İşlemi Düzenle'}</h2>
          <button type="button" onClick={onClose} className="text-gf-secondary hover:text-white" aria-label="Kapat"><X size={20} /></button>
        </div>

        <div className="grid grid-cols-2 bg-gf-bg p-1 rounded-xl border border-gf-divider mb-5">
          {(['EXPENSE', 'INCOME'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setType(type)}
              className={`py-2 text-sm font-semibold rounded-lg transition ${
                t.type === type ? (type === 'EXPENSE' ? 'bg-gf-red/20 text-gf-red' : 'bg-gf-green/20 text-gf-green') : 'text-gf-secondary hover:text-white'
              }`}
            >
              {type === 'EXPENSE' ? 'Gider' : 'Gelir'}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div>
              <label className="label" htmlFor="amount">Tutar</label>
              <input
                id="amount"
                inputMode="decimal"
                autoFocus={isNew}
                className="input text-lg font-bold"
                placeholder={`0${decimalSeparator(settings.country)}00`}
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="currency">Para birimi</label>
              <select id="currency" className="input" value={t.currencyCode} onChange={(e) => update({ currencyCode: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.code}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="title">Başlık</label>
            <input id="title" className="input" maxLength={200} value={t.title} onChange={(e) => update({ title: e.target.value })} />
          </div>

          <div>
            <span className="label">Kategori</span>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {!selectedCategory && (
                <CategoryChip name="Bilinmeyen kategori" icon="category" color="#84918D" selected onClick={() => {}} />
              )}
              {typeCategories.map((c) => (
                <CategoryChip
                  key={c.id}
                  name={c.name}
                  icon={c.icon}
                  color={c.color}
                  selected={c.id === t.categoryId}
                  onClick={() => update({ categoryId: c.id, subCategoryId: null })}
                />
              ))}
            </div>
          </div>

          {selectedCategory && selectedCategory.subcategories.length > 0 && (
            <div>
              <span className="label">Alt kategori</span>
              <div className="flex flex-wrap gap-2">
                {selectedCategory.subcategories.map((sub) => {
                  const Icon = iconFor(sub.icon)
                  const active = sub.id === t.subCategoryId
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => update({ subCategoryId: active ? null : sub.id })}
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active ? 'text-white' : 'border-gf-divider text-gf-secondary hover:text-white'
                      }`}
                      style={active ? { borderColor: selectedCategory.color, background: `${selectedCategory.color.slice(0, 7)}33` } : undefined}
                    >
                      <Icon size={14} style={{ color: selectedCategory.color }} />
                      {sub.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="date">Tarih</label>
              <input
                id="date"
                type="date"
                className="input"
                value={toDateInput(t.timestamp)}
                onChange={(e) => e.target.value && update({ timestamp: fromDateInput(e.target.value, t.timestamp) })}
              />
            </div>
            <div>
              <label className="label" htmlFor="pm">Ödeme yöntemi</label>
              <select id="pm" className="input" value={t.paymentMethod} onChange={(e) => update({ paymentMethod: e.target.value as PaymentMethod })}>
                {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((p) => (
                  <option key={p} value={p}>{PAYMENT_LABELS[p]}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="note">Not</label>
            <textarea id="note" rows={2} maxLength={2000} className="input resize-none" value={t.note} onChange={(e) => update({ note: e.target.value })} />
          </div>

          <div className="rounded-xl border border-gf-divider p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="accent-[#10B981] w-4 h-4"
                checked={t.isRecurring}
                onChange={(e) => update({ isRecurring: e.target.checked, recurringPeriod: e.target.checked ? (t.recurringPeriod ?? 'MONTHLY') : null })}
              />
              Tekrarlayan işlem
            </label>
            {t.isRecurring && (
              <div className="grid grid-cols-2 gap-3">
                <select className="input" value={t.recurringPeriod ?? 'MONTHLY'} onChange={(e) => update({ recurringPeriod: e.target.value as RecurringPeriod })}>
                  {(Object.keys(PERIOD_LABELS) as RecurringPeriod[]).map((p) => (
                    <option key={p} value={p}>{PERIOD_LABELS[p]}</option>
                  ))}
                </select>
                {t.recurringPeriod === 'WEEKLY' && (
                  <select className="input" value={t.recurringDayOfWeek} onChange={(e) => update({ recurringDayOfWeek: Number(e.target.value) })}>
                    {WEEKDAYS.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                )}
                {(t.recurringPeriod ?? 'MONTHLY') === 'MONTHLY' && (
                  <select className="input" value={t.recurringDayOfMonth} onChange={(e) => update({ recurringDayOfMonth: Number(e.target.value) })}>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>Ayın {d}. günü</option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {error && <p className="text-xs text-gf-red">{error}</p>}
        </div>

        {/* Kaydet butonu telefonda da hep görünür: pencerenin altına yapışık. */}
        <div className="sticky bottom-0 -mx-5 sm:-mx-6 px-5 sm:px-6 py-4 mt-4 bg-gf-surface border-t border-gf-divider flex items-center gap-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {!isNew &&
            (confirmDelete ? (
              <button type="button" onClick={remove} className="btn-ghost text-gf-red border-gf-red/40">Silmeyi onayla</button>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="btn-ghost text-gf-red flex items-center gap-1.5">
                <Trash2 size={16} /> Sil
              </button>
            ))}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="btn-ghost">Vazgeç</button>
          <button type="submit" className="btn-primary">Kaydet</button>
        </div>
      </form>
    </div>
  )
}

function CategoryChip(props: { name: string; icon: string; color: string; selected: boolean; onClick: () => void }) {
  const Icon = iconFor(props.icon)
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition ${
        props.selected ? 'bg-gf-card-active' : 'border-gf-divider hover:bg-gf-card'
      }`}
      style={props.selected ? { borderColor: props.color } : undefined}
    >
      <span className="w-9 h-9 rounded-full grid place-items-center" style={{ background: `${props.color.slice(0, 7)}26`, color: props.color }}>
        <Icon size={18} />
      </span>
      <span className={`text-[11px] leading-tight font-semibold ${props.selected ? 'text-white' : 'text-gf-secondary'}`}>{props.name}</span>
    </button>
  )
}
