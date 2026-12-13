import { Trash2, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { CURRENCIES } from '../lib/currency'
import { fromDateInput, parseAmount, toDateInput } from '../lib/format'
import { type PaymentMethod, type RecurringPeriod, type Transaction, type TxType, newId } from '../lib/model'
import { deleteTransaction, saveTransaction } from '../lib/repo'

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  CREDIT_CARD: 'Kredi Kartı',
  DEBIT_CARD: 'Banka Kartı',
  CASH: 'Nakit',
}

const PERIOD_LABELS: Record<RecurringPeriod, string> = { DAILY: 'Her gün', WEEKLY: 'Her hafta', MONTHLY: 'Her ay' }
const WEEKDAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']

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
    // Android: 1 = Pazartesi … 7 = Pazar
    recurringDayOfWeek: ((now.getDay() + 6) % 7) + 1,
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
  const { uid, categories } = useApp()
  const [t, setT] = useState<Transaction>(initial)
  const [amountText, setAmountText] = useState(isNew ? '' : String(initial.amount).replace('.', ','))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const typeCategories = useMemo(() => categories.filter((c) => c.type === (t.type === 'INCOME' ? 'INCOME' : 'EXPENSE')), [categories, t.type])
  const selectedCategory = categories.find((c) => c.id === t.categoryId)

  const update = (patch: Partial<Transaction>) => setT((prev) => ({ ...prev, ...patch }))

  function setType(type: TxType) {
    if (type === t.type) return
    const first = categories.find((c) => c.type === (type === 'INCOME' ? 'INCOME' : 'EXPENSE'))
    update({ type, categoryId: first?.id ?? t.categoryId, subCategoryId: null })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const amount = parseAmount(amountText)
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
        className="card w-full sm:max-w-lg max-h-[92vh] overflow-y-auto p-6 rounded-b-none sm:rounded-b-2xl"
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
                placeholder="0,00"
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="category">Kategori</label>
              <select
                id="category"
                className="input"
                value={t.categoryId}
                onChange={(e) => update({ categoryId: e.target.value, subCategoryId: null })}
              >
                {!selectedCategory && <option value={t.categoryId}>Bilinmeyen kategori</option>}
                {typeCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sub">Alt kategori</label>
              <select
                id="sub"
                className="input"
                value={t.subCategoryId ?? ''}
                onChange={(e) => update({ subCategoryId: e.target.value || null })}
              >
                <option value="">—</option>
                {selectedCategory?.subcategories.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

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
                    {WEEKDAYS.map((d, i) => (
                      <option key={d} value={i + 1}>{d}</option>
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

        <div className="flex items-center gap-3 mt-6">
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
