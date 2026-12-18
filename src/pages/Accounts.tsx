import { Archive, ArrowLeftRight, Banknote, CreditCard, Landmark, PiggyBank, Plus, Trash2, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { t } from '../i18n'
import { accountHasRecords, accountName, computeBalances, suggestTransferAmount, totalBalance, withDefaultAccount } from '../lib/accounts'
import { CURRENCIES } from '../lib/currency'
import { formatDate, fromDateInput, moneyInput, parseAmount, roundToCurrency, toDateInput } from '../lib/format'
import { ACCOUNT_TYPES, DEFAULT_ACCOUNT_ID, type Account, type AccountType, type Transaction, newId } from '../lib/model'
import { deleteAccount, saveAccount, saveTransaction } from '../lib/repo'

// Telefondaki hesaplar ekranının web karşılığı (Android AccountsScreen, iOS AccountsView).
const TYPE_KEYS: Record<AccountType, string> = { CASH: 'acc_type_cash', BANK: 'acc_type_bank', CREDIT_CARD: 'acc_type_credit', SAVINGS: 'acc_type_savings' }
const TYPE_ICONS: Record<AccountType, LucideIcon> = { CASH: Banknote, BANK: Landmark, CREDIT_CARD: CreditCard, SAVINGS: PiggyBank }

export function Accounts({ onEdit }: { onEdit: (t: DisplayTransaction) => void }) {
  const { accounts: cloudAccounts, transactions, display, settings, rates, money } = useApp()
  const [editing, setEditing] = useState<{ account: Account; isNew: boolean } | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)

  const all = useMemo(() => withDefaultAccount(cloudAccounts, settings.mainCurrency), [cloudAccounts, settings.mainCurrency])
  const balances = useMemo(() => computeBalances(all, transactions, rates), [all, transactions, rates])
  const active = all.filter((a) => !a.isArchived)
  const archived = all.filter((a) => a.isArchived)
  const total = totalBalance(active, balances, settings.mainCurrency, rates)
  const transfers = display.filter((x) => x.type === 'TRANSFER').slice(0, 10)
  const nameOf = (id: string | null | undefined) => {
    const a = all.find((x) => x.id === (id || DEFAULT_ACCOUNT_ID))
    return a ? accountName(a, t('acc_default_name')) : '?'
  }

  const newAccount = (): Account => ({
    id: newId(),
    name: '',
    type: 'BANK',
    currencyCode: settings.mainCurrency,
    openingBalance: 0,
    colorHex: '#10B981',
    sortOrder: all.reduce((m, a) => Math.max(m, a.sortOrder), 0) + 1,
    isArchived: false,
    createdAt: Date.now(),
  })

  const row = (a: Account) => {
    const Icon = TYPE_ICONS[a.type]
    const b = balances.get(a.id)
    return (
      <li key={a.id}>
        <button type="button" onClick={() => setEditing({ account: a, isNew: false })} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gf-card rounded-xl">
          <span className="w-10 h-10 rounded-full grid place-items-center shrink-0" style={{ background: `${a.colorHex.slice(0, 7)}26`, color: a.colorHex.slice(0, 7) }}>
            <Icon size={18} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold truncate">{accountName(a, t('acc_default_name'))}</span>
            <span className="block text-xs text-gf-secondary">{t(TYPE_KEYS[a.type])} · {a.currencyCode}</span>
          </span>
          <span className={`font-bold tabular-nums ${(b?.balance ?? 0) < 0 ? 'text-gf-red' : ''}`}>
            {b?.approximate ? '≈ ' : ''}
            {money(b?.balance ?? 0, a.currencyCode)}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <section className="card p-6">
        <div className="text-xs font-semibold text-gf-secondary">{t('acc_total')}</div>
        <div className="text-3xl font-extrabold tracking-tight mt-1">
          {total.approximate ? '≈ ' : ''}
          {money(total.total)}
        </div>
        <p className="text-xs text-gf-secondary mt-1">{t('acc_total_hint', settings.mainCurrency)}</p>
        {total.approximate && <p className="text-xs text-gf-orange mt-1">{t('acc_approx')}</p>}
        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" className="btn-primary flex items-center gap-1.5" onClick={() => setEditing({ account: newAccount(), isNew: true })}>
            <Plus size={16} /> {t('acc_add')}
          </button>
          <button type="button" className="btn-ghost flex items-center gap-1.5" onClick={() => setTransferOpen(true)} disabled={active.length < 2} title={active.length < 2 ? t('transfer_need_two') : undefined}>
            <ArrowLeftRight size={16} /> {t('transfer_new')}
          </button>
        </div>
        {active.length < 2 && <p className="text-xs text-gf-secondary mt-2">{t('transfer_need_two')}</p>}
      </section>

      <section className="card p-2">
        <ul>{active.map(row)}</ul>
      </section>

      {archived.length > 0 && (
        <section className="card p-2">
          <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-gf-secondary flex items-center gap-1.5"><Archive size={14} /> {t('acc_archived_section')}</h3>
          <ul className="opacity-70">{archived.map(row)}</ul>
        </section>
      )}

      {transfers.length > 0 && (
        <section className="card p-2">
          <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-gf-secondary">{t('transfer')}</h3>
          <ul>
            {transfers.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => onEdit(x)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-gf-card rounded-xl">
                  <ArrowLeftRight size={16} className="text-gf-blue shrink-0" />
                  <span className="flex-1 min-w-0 text-sm truncate">
                    {nameOf(x.accountId)} → {nameOf(x.transferToAccountId)}
                    <span className="block text-xs text-gf-secondary">{formatDate(x.timestamp)}</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{money(x.amount, x.currencyCode)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="px-4 pb-3 pt-1 text-xs text-gf-secondary">{t('transfer_info')}</p>
        </section>
      )}

      {editing && (
        <AccountDialog
          account={editing.account}
          isNew={editing.isNew}
          hasRecords={!editing.isNew && accountHasRecords(editing.account.id, transactions)}
          onClose={() => setEditing(null)}
        />
      )}
      {transferOpen && <TransferDialog accounts={active} onClose={() => setTransferOpen(false)} />}
    </div>
  )
}

function Modal({ title, onClose, onSubmit, children, footer }: { title: string; onClose: () => void; onSubmit: (e: FormEvent) => void; children: ReactNode; footer: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <form onSubmit={onSubmit} role="dialog" aria-modal="true" aria-label={title} className="card w-full sm:max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-6 rounded-b-none sm:rounded-b-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="text-gf-secondary hover:text-white" aria-label={t('kapat')}><X size={20} /></button>
        </div>
        <div className="space-y-4">{children}</div>
        <div className="flex items-center gap-3 mt-6">{footer}</div>
      </form>
    </div>
  )
}

function AccountDialog({ account, isNew, hasRecords, onClose }: { account: Account; isNew: boolean; hasRecords: boolean; onClose: () => void }) {
  const { uid, settings } = useApp()
  const [a, setA] = useState(account)
  const isCredit = a.type === 'CREDIT_CARD'
  // Kredi kartında açılış bakiyesi "mevcut borç" olarak pozitif girilir, eksi saklanır (telefondaki gibi).
  const shownOpening = isCredit ? -a.openingBalance : a.openingBalance
  const [openingText, setOpeningText] = useState(shownOpening ? moneyInput(Math.abs(shownOpening), settings.country, a.currencyCode) : '')
  const [negative, setNegative] = useState(shownOpening < 0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isDefault = a.id === DEFAULT_ACCOUNT_ID

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!isDefault && !a.name.trim()) return setError(t('acc_name'))
    const raw = openingText.trim() ? parseAmount(openingText, settings.country) : 0
    if (!Number.isFinite(raw) || raw < 0) return setError(t('web_invalid_amount'))
    const signed = roundToCurrency(raw, a.currencyCode) * (negative ? -1 : 1)
    void saveAccount(uid, { ...a, name: a.name.trim(), openingBalance: isCredit ? -signed : signed })
    onClose()
  }

  function toggleArchive() {
    void saveAccount(uid, { ...a, isArchived: !a.isArchived })
    onClose()
  }

  function remove() {
    void deleteAccount(uid, a.id)
    onClose()
  }

  return (
    <Modal
      title={isNew ? t('acc_add') : t('acc_edit')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          {!isNew && !isDefault && !hasRecords &&
            (confirmDelete ? (
              <button type="button" onClick={remove} className="btn-ghost text-gf-red border-gf-red/40">{t('web_confirm_delete')}</button>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="btn-ghost text-gf-red flex items-center gap-1.5"><Trash2 size={16} /> {t('acc_delete')}</button>
            ))}
          {!isNew && !isDefault && (
            <button type="button" onClick={toggleArchive} className="btn-ghost">{a.isArchived ? t('acc_unarchive') : t('acc_archive')}</button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="btn-ghost">{t('vazgec')}</button>
          <button type="submit" className="btn-primary">{t('kaydet')}</button>
        </>
      }
    >
      <div>
        <label className="label" htmlFor="acc-name">{t('acc_name')}</label>
        <input id="acc-name" className="input" maxLength={60} placeholder={isDefault ? t('acc_default_name') : t('acc_name_hint')} value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} autoFocus={isNew} />
      </div>
      <div>
        <span className="label">{t('acc_type')}</span>
        <div className="grid grid-cols-2 gap-2">
          {ACCOUNT_TYPES.map((type) => {
            const Icon = TYPE_ICONS[type]
            const on = a.type === type
            return (
              <button key={type} type="button" aria-pressed={on} onClick={() => setA({ ...a, type })} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${on ? 'border-gf-green bg-gf-card-active text-white' : 'border-gf-divider text-gf-secondary hover:text-white'}`}>
                <Icon size={16} /> {t(TYPE_KEYS[type])}
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="acc-cur">{t('acc_currency')}</label>
        <select id="acc-cur" className="input" value={a.currencyCode} disabled={hasRecords} onChange={(e) => setA({ ...a, currencyCode: e.target.value })}>
          {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
        </select>
        {hasRecords && <p className="text-xs text-gf-secondary mt-1">{t('acc_currency_locked')}</p>}
      </div>
      <div>
        <label className="label" htmlFor="acc-open">{isCredit ? t('acc_opening_debt') : t('acc_opening')}</label>
        <div className="flex gap-2">
          {!isCredit && (
            <button type="button" className="btn-ghost w-12" aria-pressed={negative} onClick={() => setNegative(!negative)} aria-label="±">{negative ? '−' : '+'}</button>
          )}
          <input id="acc-open" className="input flex-1" inputMode="decimal" value={openingText} maxLength={20} onChange={(e) => setOpeningText(e.target.value)} />
        </div>
        <p className="text-xs text-gf-secondary mt-1">{t('acc_opening_hint')}</p>
      </div>
      {isDefault && <p className="text-xs text-gf-secondary">{t('acc_default_locked')}</p>}
      {!isNew && hasRecords && !isDefault && <p className="text-xs text-gf-secondary">{t('acc_has_records')}</p>}
      {error && <p className="text-xs text-gf-red">{error}</p>}
    </Modal>
  )
}

function TransferDialog({ accounts, onClose }: { accounts: Account[]; onClose: () => void }) {
  const { uid, settings, rates } = useApp()
  const [fromId, setFromId] = useState(accounts[0]?.id ?? DEFAULT_ACCOUNT_ID)
  const [toId, setToId] = useState(accounts[1]?.id ?? DEFAULT_ACCOUNT_ID)
  const [amountText, setAmountText] = useState('')
  const [receivedText, setReceivedText] = useState('')
  const [receivedTouched, setReceivedTouched] = useState(false)
  const [timestamp, setTimestamp] = useState(() => Date.now())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const from = accounts.find((a) => a.id === fromId)
  const to = accounts.find((a) => a.id === toId)
  const crossCurrency = !!from && !!to && from.currencyCode !== to.currencyCode

  // Farklı birimde alan tutar güncel kurla önerilir; kullanıcı elle değiştirirse dokunulmaz.
  useEffect(() => {
    if (!crossCurrency || receivedTouched || !from || !to) return
    const v = parseAmount(amountText, settings.country)
    const s = Number.isFinite(v) && v > 0 ? suggestTransferAmount(v, from.currencyCode, to.currencyCode, rates) : null
    setReceivedText(s != null ? moneyInput(s, settings.country, to.currencyCode) : '')
  }, [amountText, crossCurrency, receivedTouched, from, to, rates, settings.country])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!from || !to) return
    if (from.id === to.id) return setError(t('transfer_same_account'))
    const sentRaw = parseAmount(amountText, settings.country)
    if (!Number.isFinite(sentRaw) || sentRaw <= 0) return setError(t('web_invalid_amount'))
    const sent = roundToCurrency(sentRaw, from.currencyCode)
    let got = sent
    if (crossCurrency) {
      const r = parseAmount(receivedText, settings.country)
      if (!Number.isFinite(r) || r <= 0) return setError(t('web_invalid_amount'))
      got = roundToCurrency(r, to.currencyCode)
    }
    const now = new Date()
    const tx: Transaction = {
      id: newId(),
      title: t('transfer'),
      amount: sent,
      currencyCode: from.currencyCode,
      type: 'TRANSFER',
      categoryId: 'transfer',
      subCategoryId: null,
      accountId: from.id,
      timestamp,
      note: note.trim().slice(0, 120),
      paymentMethod: 'DEBIT_CARD',
      isAiScanned: false,
      isRecurring: false,
      recurringPeriod: null,
      recurringDayOfWeek: now.getDay() + 1,
      recurringDayOfMonth: now.getDate(),
      recurringId: null,
      transferToAccountId: to.id,
      transferToAmount: got,
    }
    void saveTransaction(uid, tx)
    onClose()
  }

  const select = (id: string, value: string, onChange: (v: string) => void, label: string) => (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{accountName(a, t('acc_default_name'))} ({a.currencyCode})</option>)}
      </select>
    </div>
  )

  return (
    <Modal
      title={t('transfer_new')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="btn-ghost">{t('vazgec')}</button>
          <button type="submit" className="btn-primary">{t('kaydet')}</button>
        </>
      }
    >
      {select('tr-from', fromId, setFromId, t('transfer_from'))}
      {select('tr-to', toId, setToId, t('transfer_to'))}
      <div>
        <label className="label" htmlFor="tr-amount">{t('transfer_amount')}{from ? ` (${from.currencyCode})` : ''}</label>
        <input id="tr-amount" className="input text-lg font-bold" inputMode="decimal" maxLength={20} value={amountText} onChange={(e) => setAmountText(e.target.value)} autoFocus />
      </div>
      {crossCurrency && to && (
        <div>
          <label className="label" htmlFor="tr-received">{t('transfer_received')} ({to.currencyCode})</label>
          <input id="tr-received" className="input" inputMode="decimal" maxLength={20} value={receivedText} onChange={(e) => { setReceivedTouched(true); setReceivedText(e.target.value) }} />
        </div>
      )}
      <div>
        <label className="label" htmlFor="tr-date">{t('tarih')}</label>
        <input id="tr-date" type="date" className="input" value={toDateInput(timestamp)} onChange={(e) => e.target.value && setTimestamp(fromDateInput(e.target.value, timestamp))} />
      </div>
      <div>
        <label className="label" htmlFor="tr-note">{t('transfer_note')}</label>
        <input id="tr-note" className="input" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p className="text-xs text-gf-secondary">{t('transfer_info')}</p>
      {error && <p className="text-xs text-gf-red">{error}</p>}
    </Modal>
  )
}
