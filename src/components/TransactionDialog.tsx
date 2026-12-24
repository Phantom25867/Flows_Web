import { Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { iconFor } from '../lib/icons'
import { useApp } from '../AppContext'
import { t, weekdayName } from '../i18n'
import { CURRENCIES } from '../lib/currency'
import { fromDateInput, moneyInput, parseAmount, roundToCurrency, toDateInput } from '../lib/format'
import { type PaymentMethod, type RecurringPeriod, type Transaction, type TxType, newId, transferToAmountFor } from '../lib/model'
import { deleteTransaction, restoreTransactions, saveTransaction, saveTransactions } from '../lib/repo'
import { recurringKey, stopRecurringPlan } from '../lib/budget'
import { showToast } from '../lib/toast'
import { editableTitle, findCategory, shownTitle } from '../lib/categories'
import { accountName, withDefaultAccount } from '../lib/accounts'
import { useFamily } from '../hooks/useFamily'
import { familyCopyOf } from '../lib/family'
import { saveFamilyTransaction } from '../lib/familyRepo'

const PAYMENT_METHODS: PaymentMethod[] = ['CREDIT_CARD', 'DEBIT_CARD', 'CASH']
const PAYMENT_KEYS: Record<PaymentMethod, string> = { CREDIT_CARD: 'kredi_karti', DEBIT_CARD: 'banka_karti', CASH: 'nakit' }

/** Ödeme yönteminin arayüz dilindeki adı. */
export const paymentLabel = (p: PaymentMethod): string => t(PAYMENT_KEYS[p] ?? 'diger')

const PERIODS: RecurringPeriod[] = ['DAILY', 'WEEKLY', 'MONTHLY']
const PERIOD_KEYS: Record<RecurringPeriod, string> = { DAILY: 'gunluk', WEEKLY: 'haftalik', MONTHLY: 'aylik' }
// Android Calendar.DAY_OF_WEEK: 1 = Pazar, 2 = Pazartesi … 7 = Cumartesi. Liste Pazartesi'den başlar.
const WEEKDAYS = [2, 3, 4, 5, 6, 7, 1]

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
  const { uid, categories, settings, accounts, transactions } = useApp()
  // Eski kayıtta yerleşik kategori adı başlık alanına doldurulmaz (Android editableTitle); boş başlık boş kaydedilir.
  const [tx, setTx] = useState<Transaction>(() => (initial.type === 'TRANSFER' ? initial : { ...initial, title: editableTitle(initial.title) }))
  const [amountText, setAmountText] = useState(initial.amount > 0 ? moneyInput(initial.amount, settings.country, initial.currencyCode) : '')
  // Telefonda girilen transfer burada da düzenlenebilir; türü, kategorisi ve para birimi değişmez.
  const isTransfer = initial.type === 'TRANSFER'
  // Kaydedilmemiş değişiklikle kapatılırken sorulur (Android: "İşlem Kaydedilmedi").
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // "Aileye de ekle": yalnızca yeni gelir/gider kaydında ve kullanıcı bir aileye üyeyken.
  const household = useFamily(uid).household
  const [alsoFamily, setAlsoFamily] = useState(false)
  const canAlsoFamily = isNew && !!household && !isTransfer

  // Hesap seçici telefondaki gibi yalnızca birden fazla hesap varsa (ya da kayıt başka hesaptaysa) görünür.
  const accountChoices = useMemo(
    () => withDefaultAccount(accounts, settings.mainCurrency).filter((a) => !a.isArchived || a.id === initial.accountId),
    [accounts, settings.mainCurrency, initial.accountId],
  )
  const showAccount = !isTransfer && (accountChoices.length > 1 || (initial.accountId || 'default') !== 'default')

  const typeCategories = useMemo(() => categories.filter((c) => c.type === (tx.type === 'INCOME' ? 'INCOME' : 'EXPENSE')), [categories, tx.type])
  const selectedCategory = categories.find((c) => c.id === tx.categoryId)

  // Pencere açıkken arkadaki sayfa kaymaz (telefonda önemli).
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // Esc: kaydedilmemiş değişiklik varsa önce sorar; soru açıkken soruyu kapatır.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmLeave) setConfirmLeave(false)
      else requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const update = (patch: Partial<Transaction>) => setTx((prev) => ({ ...prev, ...patch }))

  const initialAmountText = initial.amount > 0 ? moneyInput(initial.amount, settings.country, initial.currencyCode) : ''
  const initialTx = useMemo(() => (initial.type === 'TRANSFER' ? initial : { ...initial, title: editableTitle(initial.title) }), [initial])
  const dirty = amountText !== initialAmountText || alsoFamily || JSON.stringify(tx) !== JSON.stringify(initialTx)
  /** X, Esc ya da arka plana tıklama: değişiklik varsa önce sorar (Android ile aynı). */
  const requestClose = () => (dirty ? setConfirmLeave(true) : onClose())

  /** Alandan çıkınca ya da birim değişince tutar binlik ayırıcılı yazılır ("60000" → "60.000,00"). */
  function reformatAmount(currency = tx.currencyCode) {
    const v = parseAmount(amountText, settings.country)
    if (Number.isFinite(v) && v > 0) setAmountText(moneyInput(v, settings.country, currency))
  }

  function setType(type: TxType) {
    if (type === tx.type) return
    const first = categories.find((c) => c.type === (type === 'INCOME' ? 'INCOME' : 'EXPENSE'))
    update({ type, categoryId: first?.id ?? tx.categoryId, subCategoryId: null })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    save()
  }

  function save() {
    setConfirmLeave(false)
    const amount = parseAmount(amountText, settings.country)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('web_invalid_amount'))
      return
    }
    // Para biriminin basamağına yuvarlanır: JPY/KRW'de kuruş saklanmaz.
    const rounded = roundToCurrency(amount, tx.currencyCode)
    if (rounded <= 0) {
      setError(t('web_invalid_amount'))
      return
    }
    // Kayıtlı bir kaydın tekrarı kapatılırsa planın tamamı sonlanır (Android ile aynı); yoksa eski kayıtlar
    // planı sürdürür. Yeni kayıtta (ör. "Ödendi" ile açılan kopya) plana dokunulmaz.
    const stopsPlan = !isNew && initial.isRecurring && !tx.isRecurring
    const saved: Transaction = {
      ...tx,
      title: tx.title.trim(),
      amount: rounded,
      // Transferde alan hesaba giren tutar da güncellenir: aynı birimde eşit, farklı birimde aynı kurla.
      ...(isTransfer ? { transferToAmount: transferToAmountFor(initial, rounded) } : {}),
      recurringPeriod: tx.isRecurring ? (tx.recurringPeriod ?? 'MONTHLY') : null,
      recurringId: tx.isRecurring ? (tx.recurringId ?? tx.id) : stopsPlan ? null : tx.recurringId,
    }
    void saveTransaction(uid, saved)
    if (stopsPlan) {
      const others = stopRecurringPlan(transactions, recurringKey(initial), saved.id)
      if (others.length) void saveTransactions(uid, others)
    }
    if (canAlsoFamily && alsoFamily && household) {
      // Tekrarlayan kayıtta da aileye yalnızca bu tek kopya gider.
      const copy = familyCopyOf(saved, newId(), uid)
      if (copy) void saveFamilyTransaction(household.id, copy)
    }
    onClose()
  }

  function remove() {
    // Android'deki gibi "Geri al": düzenlenmiş hali değil, açılıştaki özgün kayıt geri yazılır.
    const original = initial
    void deleteTransaction(uid, original.id)
    showToast(t('silindi', isTransfer ? original.title || t('transfer') : shownTitle(original.title, findCategory(categories, original.categoryId).name)), { label: t('geri_al'), run: () => void restoreTransactions(uid, [original]) })
    onClose()
  }

  const dialogTitle = !isNew ? t('islemi_duzenle') : tx.type === 'INCOME' ? t('gelir_ekle') : tx.type === 'EXPENSE' ? t('gider_ekle') : t('yeni_islem_ekle')

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4" onClick={requestClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={dialogTitle}
        className="card w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto p-5 sm:p-6 pb-0 sm:pb-0 rounded-b-none sm:rounded-b-2xl"
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold mr-auto">{dialogTitle}</h2>
          {/* Android'deki gibi silme başlıkta, onaysız; "Geri Al" ile geri alınır. */}
          {!isNew && (
            <button type="button" onClick={remove} className="p-1.5 mr-1 text-gf-secondary hover:text-gf-red" aria-label={t('sil')} title={t('sil')}>
              <Trash2 size={19} />
            </button>
          )}
          <button type="button" onClick={requestClose} className="text-gf-secondary hover:text-white" aria-label={t('kapat')}><X size={20} /></button>
        </div>

        {isTransfer ? (
          <p className="mb-5 rounded-xl border border-gf-divider bg-gf-bg px-3 py-2 text-sm font-semibold text-gf-blue">{t('transfer')}</p>
        ) : isNew ? null : (
        // Tür seçimi yalnızca düzenlemede (yeni kayıtta başlık "Gelir Ekle" / "Gider Ekle"); Gelir solda (Android).
        <div className="grid grid-cols-2 bg-gf-bg p-1 rounded-xl border border-gf-divider mb-5">
          {(['INCOME', 'EXPENSE'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setType(type)}
              className={`py-2 text-sm font-semibold rounded-lg transition ${
                tx.type === type ? (type === 'EXPENSE' ? 'bg-gf-red text-[#fff]' : 'bg-gf-green text-gf-on-accent') : 'text-gf-secondary hover:text-white'
              }`}
            >
              {type === 'EXPENSE' ? t('gider_2') : t('gelir_3')}
            </button>
          ))}
        </div>
        )}

        <div className="space-y-4">
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div>
              <label className="label" htmlFor="amount">{t('tutar')}</label>
              <input
                id="amount"
                inputMode="decimal"
                autoFocus={isNew}
                className="input text-lg font-bold"
                placeholder={moneyInput(0, settings.country, tx.currencyCode)}
                value={amountText}
                maxLength={20}
                onChange={(e) => setAmountText(e.target.value)}
                onBlur={() => reformatAmount()}
              />
            </div>
            <div>
              <label className="label" htmlFor="currency">{t('acc_currency')}</label>
              <select
                id="currency"
                className="input"
                value={tx.currencyCode}
                disabled={isTransfer}
                onChange={(e) => {
                  update({ currencyCode: e.target.value })
                  reformatAmount(e.target.value)
                }}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.code}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="title">{t('aciklama_istege_bagli')}</label>
            <input id="title" className="input" maxLength={200} placeholder={t('orn_migros_market_akaryakit')} value={tx.title} onChange={(e) => update({ title: e.target.value })} />
          </div>

          {!isTransfer && (
          <div>
            <span className="label">{t('kategori')}</span>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {!selectedCategory && (
                <CategoryChip name={t('web_unknown_category')} icon="category" color="#84918D" selected onClick={() => {}} />
              )}
              {typeCategories.map((c) => (
                <CategoryChip
                  key={c.id}
                  name={c.name}
                  icon={c.icon}
                  color={c.color}
                  selected={c.id === tx.categoryId}
                  onClick={() => update({ categoryId: c.id, subCategoryId: null })}
                />
              ))}
            </div>
          </div>
          )}

          {!isTransfer && selectedCategory && selectedCategory.subcategories.length > 0 && (
            <div>
              <span className="label">{t('web_subcategory')}</span>
              <div className="flex flex-wrap gap-2">
                {selectedCategory.subcategories.map((sub) => {
                  const Icon = iconFor(sub.icon)
                  const active = sub.id === tx.subCategoryId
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

          <div>
            <label className="label" htmlFor="date">{t('tarih')}</label>
            <input
              id="date"
              type="date"
              className="input"
              // İleri tarihli kayıt girilmez (Android: bugün ya da kaydın kendi tarihi en geç).
              max={toDateInput(Math.max(Date.now(), initial.timestamp))}
              value={toDateInput(tx.timestamp)}
              onChange={(e) => e.target.value && update({ timestamp: fromDateInput(e.target.value, tx.timestamp) })}
            />
          </div>

          {showAccount && (
            <div>
              <label className="label" htmlFor="account">{t('acc_field')}</label>
              <select id="account" className="input" value={tx.accountId || 'default'} onChange={(e) => update({ accountId: e.target.value })}>
                {accountChoices.map((a) => (
                  <option key={a.id} value={a.id}>{accountName(a, t('acc_default_name'))} ({a.currencyCode})</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="label" htmlFor="note">{t('transfer_note')}</label>
            <textarea id="note" rows={2} maxLength={2000} className="input resize-none" value={tx.note} onChange={(e) => update({ note: e.target.value })} />
          </div>

          {/* Ödeme yöntemi Android'deki gibi nottan sonra, üç seçenekli düğme grubu. */}
          <div>
            <span className="label">{t('odeme_yontemi')}</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('odeme_yontemi')}>
              {PAYMENT_METHODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={tx.paymentMethod === p}
                  onClick={() => update({ paymentMethod: p })}
                  className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${tx.paymentMethod === p ? 'border-gf-green bg-gf-green/15 text-white' : 'border-gf-divider text-gf-secondary hover:text-white'}`}
                >
                  {paymentLabel(p)}
                </button>
              ))}
            </div>
          </div>

          {canAlsoFamily && (
            <div className="rounded-xl border border-gf-divider p-3 space-y-1">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="accent-[#10B981] w-4 h-4" checked={alsoFamily} onChange={(e) => setAlsoFamily(e.target.checked)} />
                {t('fam_also_add')}
              </label>
              <p className="text-xs text-gf-secondary">{t('fam_also_add_hint')}</p>
            </div>
          )}

          <div className="rounded-xl border border-gf-divider p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="accent-[#10B981] w-4 h-4"
                checked={tx.isRecurring}
                onChange={(e) => update({ isRecurring: e.target.checked, recurringPeriod: e.target.checked ? (tx.recurringPeriod ?? 'MONTHLY') : null })}
              />
              {t('tekrarlayan')}
            </label>
            {tx.isRecurring && (
              <div className="grid grid-cols-2 gap-3">
                <select className="input" value={tx.recurringPeriod ?? 'MONTHLY'} onChange={(e) => update({ recurringPeriod: e.target.value as RecurringPeriod })}>
                  {PERIODS.map((p) => (
                    <option key={p} value={p}>{t(PERIOD_KEYS[p])}</option>
                  ))}
                </select>
                {tx.recurringPeriod === 'WEEKLY' && (
                  <select className="input" value={tx.recurringDayOfWeek} onChange={(e) => update({ recurringDayOfWeek: Number(e.target.value) })}>
                    {WEEKDAYS.map((d) => (
                      <option key={d} value={d}>{weekdayName(d)}</option>
                    ))}
                  </select>
                )}
                {(tx.recurringPeriod ?? 'MONTHLY') === 'MONTHLY' && (
                  <select className="input" value={tx.recurringDayOfMonth} onChange={(e) => update({ recurringDayOfMonth: Number(e.target.value) })}>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>{t('ayin_gunu', d)}</option>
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
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="btn-ghost">{t('vazgec')}</button>
          <button type="submit" className="btn-primary">{t('kaydet')}</button>
        </div>
      </form>
      {confirmLeave && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onClick={(e) => { e.stopPropagation(); setConfirmLeave(false) }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="leave-title" className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <h3 id="leave-title" className="font-bold text-base">{t('islem_kaydedilmedi')}</h3>
            <p className="text-sm text-gf-secondary mt-2">{t('islemi_kaydetmeden_cikiyorsunuz')}</p>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" className="btn-ghost text-gf-red" onClick={onClose}>{t('kaydi_sil')}</button>
              <button type="button" className="btn-primary" onClick={save}>{t('kaydet')}</button>
            </div>
          </div>
        </div>
      )}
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
