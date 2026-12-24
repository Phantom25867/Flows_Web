import { CalendarDays, Copy, Crown, Download, Lock, LogOut, Minus, Pencil, Plus, Share2, Trash2, UserMinus, Users, X } from 'lucide-react'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useApp } from '../AppContext'
import { t } from '../i18n'
import { Empty, Progress, StatCard } from '../components/ui'
import { useFamily } from '../hooks/useFamily'
import { BUILT_IN_CATEGORIES } from '../lib/builtInCategories'
import { editableTitle, shownTitle } from '../lib/categories'
import { convert } from '../lib/currency'
import {
  type FamilyTransaction,
  type Household,
  FAMILY_ACCOUNT_ID,
  MAX_MEMBERS,
  canEditFamilyLimits,
  canEditFamilyTx,
  familyCsv,
  familyLimitState,
  familyStartDay,
  isOwner,
  memberName,
  normalizeInviteCode,
  summarizeFamily,
} from '../lib/family'
import {
  FamilyError,
  createHousehold,
  createInvite,
  deleteFamilyTransaction,
  deleteHousehold,
  joinWithCode,
  lastOpenInvite,
  removeMember,
  renameHousehold,
  saveFamilyBudget,
  saveFamilyTransaction,
  setPeriodStartDay,
  transferOwnership,
} from '../lib/familyRepo'
import { amountInput, formatDate, fromDateInput, moneyInput, parseAmount, roundToCurrency, toDateInput } from '../lib/format'
import { iconFor } from '../lib/icons'
import { type Budget, newId } from '../lib/model'
import { type Period, periodRange } from '../lib/period'

// FamilyRow'da `t` işlem parametresi olduğu için çeviri fonksiyonunun takma adı.
const tr = t

const errorText = (e: unknown) => {
  if (e instanceof FamilyError) return e.message
  const code = (e as { code?: string }).code
  if (code === 'unavailable') return t('fam_err_offline')
  if (code === 'permission-denied') return t('fam_err_denied')
  return t('fam_err_generic')
}

/** Aile işlemleri yalnızca yerleşik kategorileri kullanır; ad arayüz dilindedir. */
const categoryOf = (id: string) => {
  const c = BUILT_IN_CATEGORIES.find((x) => x.id === id)
  return c ? { ...c, name: t(c.id) } : { id, name: t('diger'), icon: 'category', color: '#8A94A6', type: 'EXPENSE' as const }
}

export function Family({ period }: { period: Period }) {
  const { uid } = useApp()
  const family = useFamily(uid)
  // Aile okunamadıysa kurma/katılma formu gösterilmez (ailesi olan biri ikinci aile kurmasın).
  if (family.household === undefined && family.error) return <FamilyLoadError message={family.error} />
  if (family.household === undefined) return <div className="skeleton h-64" aria-busy="true" aria-label={t('fam_loading')} />
  if (family.household === null) return <NoFamily />
  return <FamilyHome h={family.household} transactions={family.transactions} budget={family.budget} period={period} />
}

function useMyName() {
  const { profile, user } = useApp()
  return profile.displayName || user.displayName || user.email?.split('@')[0] || ''
}

function FamilyLoadError({ message }: { message: string }) {
  return (
    <section className="card p-5 max-w-3xl space-y-3" role="alert">
      <div className="flex items-center gap-2 font-bold"><Users size={18} className="text-gf-orange" /> {t('fam_title')}</div>
      <p className="text-sm text-gf-secondary">{message}</p>
      <button type="button" className="btn-primary" onClick={() => window.location.reload()}>{t('tekrar_dene')}</button>
    </section>
  )
}

// ---------- Aile yokken: kur ya da katıl ----------

function NoFamily() {
  const { uid, settings } = useApp()
  const myName = useMyName()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    setBusy('create')
    setMsg(null)
    try {
      await createHousehold(uid, myName, name || t('fam_title'), settings.mainCurrency, settings.budgetStartDay)
    } catch (err) {
      setMsg(errorText(err))
    }
    setBusy(null)
  }

  async function join(e: FormEvent) {
    e.preventDefault()
    const c = normalizeInviteCode(code)
    if (!c) return setMsg(t('fam_err_code_invalid'))
    setBusy('join')
    setMsg(null)
    try {
      await joinWithCode(uid, myName, c)
    } catch (err) {
      setMsg(errorText(err))
    }
    setBusy(null)
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <section className="card p-5">
        <div className="flex items-center gap-2 font-bold"><Users size={18} className="text-gf-green" /> {t('fam_intro_title')}</div>
        <p className="text-sm text-gf-secondary mt-1">{t('fam_intro_text')}</p>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <form className="card p-5 space-y-3" onSubmit={create}>
          <h3 className="font-bold">{t('fam_create_title')}</h3>
          <div>
            <label className="label" htmlFor="fam-name">{t('fam_name_label')}</label>
            <input id="fam-name" className="input" maxLength={60} placeholder={t('fam_name_hint')} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={busy !== null}>{busy === 'create' ? t('drive_isleniyor') : t('fam_create_title')}</button>
        </form>
        <form className="card p-5 space-y-3" onSubmit={join}>
          <h3 className="font-bold">{t('fam_join_title')}</h3>
          <p className="text-xs text-gf-secondary">{t('fam_join_hint')}</p>
          <div>
            <label className="label" htmlFor="fam-code">{t('fam_code_label')}</label>
            <input
              id="fam-code"
              className="input uppercase tracking-[0.3em] font-bold"
              maxLength={8}
              placeholder="ABC234"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={busy !== null}>{busy === 'join' ? t('drive_isleniyor') : t('fam_join_button')}</button>
        </form>
      </div>
      {msg && <p className="text-sm text-gf-red" role="alert">{msg}</p>}
    </div>
  )
}

// ---------- Aile ekranı ----------

function FamilyHome({ h, transactions, budget, period }: { h: Household; transactions: FamilyTransaction[]; budget: Budget; period: Period }) {
  const { uid, rates, money, settings } = useApp()
  const [editing, setEditing] = useState<{ t: FamilyTransaction; isNew: boolean } | null>(null)
  const [limits, setLimits] = useState(false)
  const cur = h.mainCurrency
  const fmt = (v: number) => money(v, cur)

  const [start, end] = periodRange(period, familyStartDay(h, settings.budgetStartDay))
  const summary = useMemo(
    () => summarizeFamily(transactions, start, end, (a, from) => convert(a, from, cur, rates)),
    [transactions, start, end, cur, rates],
  )
  const inPeriod = transactions.filter((t) => t.timestamp >= start && t.timestamp < end)
  const limit = familyLimitState(budget, summary)

  const newTx = (type: 'INCOME' | 'EXPENSE'): FamilyTransaction => ({
    id: newId(), title: '', amount: 0, currencyCode: cur, type,
    categoryId: type === 'INCOME' ? 'inc_salary' : 'exp_dining', subCategoryId: null, accountId: FAMILY_ACCOUNT_ID,
    timestamp: Date.now(), note: '', paymentMethod: 'CREDIT_CARD', isAiScanned: false, isRecurring: false,
    recurringPeriod: null, recurringDayOfWeek: 1, recurringDayOfMonth: 1, recurringId: null, createdBy: uid,
  })

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard icon={<Plus />} label={t('gelir')} value={fmt(summary.income)} tone="text-gf-green" />
        <StatCard icon={<Minus />} label={t('fam_period_expense')} value={fmt(summary.expense)} tone="text-gf-red" />
        <StatCard
          icon={<Users />}
          label={t('kalan_kategori_butcesi')}
          value={limit.total > 0 ? fmt(limit.left) : '—'}
          tone={limit.left < 0 ? 'text-gf-red' : 'text-gf-blue'}
          hint={limit.total > 0 ? t('fam_limit_of', fmt(limit.spent), fmt(limit.total)) : t('limit_tanimlanmadi')}
        />
        <StatCard icon={<Users />} label={h.name} value={t('fam_members_count', h.memberUids.length, MAX_MEMBERS)} tone="text-gf-secondary" hint={`${t('acc_currency')}: ${cur}`} />
      </div>
      {summary.unconverted > 0 && (
        <p className="text-xs text-gf-orange">{t('fam_unconverted', summary.unconverted)}</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <section className="card p-4 lg:col-span-3">
          <div className="flex items-center gap-2 mb-2">
            <h3 className="font-bold mr-auto">{t('fam_tab_transactions')}</h3>
            <button type="button" className="btn-ghost text-gf-green" onClick={() => setEditing({ t: newTx('INCOME'), isNew: true })}><Plus size={15} /> {t('gelir')}</button>
            <button type="button" className="btn-ghost text-gf-red" onClick={() => setEditing({ t: newTx('EXPENSE'), isNew: true })}><Minus size={15} /> {t('gider')}</button>
          </div>
          {inPeriod.length === 0 ? (
            <Empty icon={<Users size={22} />} title={t('fam_no_spending')} text={t('fam_intro_text')} />
          ) : (
            <ul>
              {inPeriod.map((t) => (
                <FamilyRow key={t.id} t={t} h={h} locked={!canEditFamilyTx(h, t, uid)} onClick={() => setEditing({ t, isNew: false })} />
              ))}
            </ul>
          )}
        </section>

        <div className="lg:col-span-2 space-y-4">
          <section className="card p-4">
            <h3 className="font-bold mb-3">{t('fam_by_member')}</h3>
            {Object.keys(summary.expenseByMember).length === 0 ? (
              <p className="text-sm text-gf-secondary">{t('fam_no_spending')}</p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(summary.expenseByMember)
                  .sort((a, b) => b[1] - a[1])
                  .map(([m, v]) => (
                    <li key={m}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-semibold">{m === uid ? t('fam_you_suffix', memberName(h, m)) : memberName(h, m)}</span>
                        <span>{fmt(v)}</span>
                      </div>
                      <Progress ratio={summary.expense > 0 ? v / summary.expense : 0} color="var(--color-gf-blue)" label={memberName(h, m)} />
                    </li>
                  ))}
              </ul>
            )}
          </section>

          <section className="card p-4">
            <div className="flex items-center mb-3">
              <h3 className="font-bold mr-auto">{t('fam_tab_limits')}</h3>
              {canEditFamilyLimits(h, uid) ? (
                <button type="button" className="btn-ghost" onClick={() => setLimits(true)}><Pencil size={14} /> {t('duzenle')}</button>
              ) : (
                <span className="text-xs text-gf-secondary inline-flex items-center gap-1"><Lock size={12} /> {t('fam_limits_owner_only')}</span>
              )}
            </div>
            {Object.keys(budget.categoryLimits).length === 0 ? (
              <p className="text-sm text-gf-secondary">{t('fam_limits_hint', cur)}</p>
            ) : (
              <ul className="space-y-3">
                {Object.entries(budget.categoryLimits).map(([id, l]) => {
                  const spent = summary.expenseByCategory[id] ?? 0
                  const c = categoryOf(id)
                  return (
                    <li key={id}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-semibold">{c.name}</span>
                        <span className={spent > l ? 'text-gf-red' : 'text-gf-secondary'}>{t('fam_limit_of', fmt(spent), fmt(l))}</span>
                      </div>
                      <Progress ratio={l > 0 ? spent / l : 0} color={spent > l ? 'var(--color-gf-red)' : c.color} label={c.name} />
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <Members h={h} transactions={transactions} />

      {editing && (
        <FamilyTxDialog
          hid={h.id}
          initial={editing.t}
          isNew={editing.isNew}
          readOnly={!editing.isNew && !canEditFamilyTx(h, editing.t, uid)}
          currency={cur}
          onClose={() => setEditing(null)}
        />
      )}
      {limits && canEditFamilyLimits(h, uid) && <LimitsDialog hid={h.id} budget={budget} currency={cur} onClose={() => setLimits(false)} />}
    </div>
  )
}

function FamilyRow({ t, h, locked, onClick }: { t: FamilyTransaction; h: Household; locked: boolean; onClick: () => void }) {
  const { money } = useApp()
  const c = categoryOf(t.categoryId)
  const Icon = iconFor(c.icon)
  const income = t.type === 'INCOME'
  return (
    <li>
      <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-gf-card text-left">
        <span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center" style={{ background: `${c.color.slice(0, 7)}26`, color: c.color }}>
          <Icon size={18} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold truncate">{shownTitle(t.title, c.name)}</span>
          <span className="block text-xs text-gf-secondary truncate">
            {locked && <Lock size={11} className="inline mr-1 -mt-0.5" aria-label={tr('fam_only_owner_edits')} />}
            {tr('fam_added_by', memberName(h, t.createdBy))} · {formatDate(t.timestamp)}
          </span>
        </span>
        <span className={`text-sm font-bold shrink-0 ${income ? 'text-gf-green' : 'text-white'}`}>
          {income ? '+' : '−'}
          {money(t.amount, t.currencyCode)}
        </span>
      </button>
    </li>
  )
}

// ---------- Üyeler ve davet ----------

function Members({ h, transactions }: { h: Household; transactions: FamilyTransaction[] }) {
  const { uid, settings } = useApp()
  const owner = isOwner(h, uid)
  const [invite, setInvite] = useState<{ code: string; expiresAt: number } | null>(() => lastOpenInvite(h.id))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  // Ayrılma ya da silme onayı: önce dışa aktarmayı teklif eder.
  const [confirm, setConfirm] = useState<{ title: string; text: string; action: () => Promise<unknown> } | null>(null)
  // Yönetici yapma / aileden çıkarma onayı (tarayıcının kendi penceresi yerine uygulamanın penceresi, Android gibi).
  const [ask, setAsk] = useState<{ title: string; text: string; action: () => Promise<unknown> } | null>(null)
  const exportCsv = () => downloadFamilyCsv(h, transactions)

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
    } catch (e) {
      setMsg(errorText(e))
    }
    setBusy(false)
  }

  const full = h.memberUids.length >= MAX_MEMBERS
  const alone = h.memberUids.length === 1

  return (
    <section className="card p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold mr-auto">{t('fam_tab_members')}</h3>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy}
          onClick={() => {
            const n = window.prompt(t('fam_name_label'), h.name)
            if (n && n.trim() && n.trim() !== h.name) void run(() => renameHousehold(h, n))
          }}
        >
          <Pencil size={14} /> {t('fam_rename')}
        </button>
      </div>
      <ul className="divide-y divide-gf-divider">
        {h.memberUids.map((m) => (
          <li key={m} className="flex items-center gap-2 py-2">
            <span className="text-sm font-semibold mr-auto">
              {m === uid ? t('fam_you_suffix', memberName(h, m)) : memberName(h, m)}
              {m === h.ownerUid && <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-gf-orange"><Crown size={12} /> {t('fam_admin_badge')}</span>}
            </span>
            {owner && m !== uid && (
              <>
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  disabled={busy}
                  onClick={() => setAsk({ title: t('fam_make_admin'), text: t('fam_make_admin_confirm', memberName(h, m)), action: () => transferOwnership(h, m) })}
                >
                  <Crown size={13} /> {t('fam_make_admin')}
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs text-gf-red"
                  disabled={busy}
                  onClick={() => setAsk({ title: t('fam_remove_member'), text: t('fam_remove_confirm', memberName(h, m)), action: () => removeMember(h, m) })}
                >
                  <UserMinus size={13} /> {t('fam_remove_member')}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      <div className="rounded-xl bg-gf-bg p-3 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays size={15} className="text-gf-secondary" />
          <label className="text-sm font-semibold mr-auto" htmlFor="fam-period-day">{t('fam_period_start')}</label>
          {owner ? (
            <select
              id="fam-period-day"
              className="input w-auto py-1"
              disabled={busy}
              value={familyStartDay(h, settings.budgetStartDay)}
              onChange={(e) => void run(() => setPeriodStartDay(h, Number(e.target.value)))}
            >
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{t('ayin_gunu', d)}</option>
              ))}
            </select>
          ) : (
            <span id="fam-period-day" className="text-sm">{t('ayin_gunu', familyStartDay(h, settings.budgetStartDay))}</span>
          )}
        </div>
        <p className="text-xs text-gf-secondary">{t('fam_period_start_hint')}</p>
      </div>

      <div className="rounded-xl bg-gf-bg p-3 space-y-2">
        <div className="text-sm font-semibold">{t('fam_invite_title')}</div>
        {full ? (
          <p className="text-xs text-gf-secondary">{t('fam_invite_full')}</p>
        ) : invite ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-2xl font-black tracking-[0.3em]">{invite.code}</span>
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => {
                void navigator.clipboard?.writeText(invite.code).then(() => setCopied(true))
              }}
            >
              <Copy size={13} /> {copied ? t('web_copied') : t('web_copy')}
            </button>
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => {
                const text = t('fam_invite_share_message', h.name, invite.code)
                if (navigator.share) void navigator.share({ text }).catch(() => undefined)
                else void navigator.clipboard?.writeText(text).then(() => setCopied(true))
              }}
            >
              <Share2 size={13} /> {t('fam_invite_share')}
            </button>
            <span className="text-xs text-gf-secondary w-full">
              {t('fam_invite_text')} {t('fam_invite_valid_until', formatDate(invite.expiresAt))}
            </span>
          </div>
        ) : (
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => void run(async () => setInvite(await createInvite(uid, h.id)))}
          >
            {t('fam_invite_create')}
          </button>
        )}
      </div>

      <div className="rounded-xl bg-gf-bg p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold mr-auto">{t('fam_export')}</span>
          <button type="button" className="btn-ghost text-xs" disabled={transactions.length === 0} onClick={exportCsv}>
            <Download size={13} /> CSV
          </button>
        </div>
        <p className="text-xs text-gf-secondary">{t('fam_export_hint')}</p>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {!alone && (
          <button
            type="button"
            className="btn-ghost text-gf-red"
            disabled={busy}
            onClick={() =>
              setConfirm({
                title: t('fam_leave'),
                text: owner
                  ? t('fam_leave_confirm_admin', memberName(h, h.memberUids.find((m) => m !== uid) ?? ''))
                  : t('fam_leave_confirm'),
                action: () => removeMember(h, uid),
              })
            }
          >
            <LogOut size={14} /> {t('fam_leave')}
          </button>
        )}
        {owner && (
          <button
            type="button"
            className="btn-ghost text-gf-red"
            disabled={busy}
            onClick={() =>
              setConfirm({
                title: t('fam_delete'),
                text: alone ? t('fam_leave_confirm_last') : t('fam_delete_confirm'),
                action: () => deleteHousehold(h),
              })
            }
          >
            <Trash2 size={14} /> {t('fam_delete')}
          </button>
        )}
      </div>
      {msg && <p className="text-sm text-gf-red" role="alert">{msg}</p>}
      {ask && (
        <ConfirmModal
          title={ask.title}
          text={ask.text}
          onCancel={() => setAsk(null)}
          onConfirm={() => {
            const action = ask.action
            setAsk(null)
            void run(action)
          }}
        />
      )}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <div className="space-y-3">
            <p className="text-sm">{confirm.text}</p>
            {transactions.length > 0 && <p className="text-xs text-gf-secondary">{t('fam_export_hint')}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {transactions.length > 0 && (
                <button type="button" className="btn-ghost" onClick={exportCsv}>
                  <Download size={14} /> {t('fam_export_first')}
                </button>
              )}
              <button type="button" className="btn-ghost" onClick={() => setConfirm(null)}>{t('iptal')}</button>
              <button
                type="button"
                className="btn-primary bg-gf-red"
                disabled={busy}
                onClick={() => {
                  const action = confirm.action
                  setConfirm(null)
                  void run(action)
                }}
              >
                {confirm.title}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}

/** Aile kayıtlarını CSV olarak indirir (Excel uyumlu, UTF-8 BOM). */
function downloadFamilyCsv(h: Household, transactions: FamilyTransaction[]) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + familyCsv(h, transactions)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `flows-aile-${toDateInput(Date.now())}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// ---------- Pencereler ----------

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="card w-full sm:max-w-md max-h-[92dvh] overflow-y-auto p-5 rounded-b-none sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center mb-4">
          <h2 className="font-bold text-lg mr-auto">{title}</h2>
          <button type="button" className="p-1.5 text-gf-secondary hover:text-white" aria-label={t('kapat')} onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Uygulama içi onay penceresi (window.confirm yerine). */
function ConfirmModal({ title, text, onConfirm, onCancel }: { title: string; text: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="text-sm">{text}</p>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" className="btn-ghost" onClick={onCancel}>{t('iptal')}</button>
        <button type="button" className="btn-primary bg-gf-red" onClick={onConfirm}>{title}</button>
      </div>
    </Modal>
  )
}

function FamilyTxDialog({ hid, initial, isNew, readOnly, currency, onClose }: { hid: string; initial: FamilyTransaction; isNew: boolean; readOnly: boolean; currency: string; onClose: () => void }) {
  const { settings } = useApp()
  const [tx, setTx] = useState(() => ({ ...initial, title: editableTitle(initial.title) }))
  const txCurrency = isNew ? currency : initial.currencyCode
  const [amount, setAmount] = useState(isNew ? '' : moneyInput(initial.amount, settings.country, txCurrency))
  const [err, setErr] = useState<string | null>(null)
  const [askDelete, setAskDelete] = useState(false)
  const cats = BUILT_IN_CATEGORIES.filter((c) => c.type === tx.type)

  function save(e: FormEvent) {
    e.preventDefault()
    if (readOnly) return onClose()
    const parsed = parseAmount(amount, settings.country)
    // Telefonlardaki gibi para biriminin basamağına yuvarlanır (eskiden 12,345 olduğu gibi kaydediliyordu).
    const v = Number.isFinite(parsed) ? roundToCurrency(parsed, txCurrency) : NaN
    if (!Number.isFinite(v) || v <= 0) return setErr(t('web_invalid_amount'))
    void saveFamilyTransaction(hid, { ...tx, title: tx.title.trim(), amount: v, currencyCode: txCurrency })
    onClose()
  }

  return (
    <Modal title={isNew ? t('fam_tx_add') : t('fam_tx_edit')} onClose={onClose}>
      <form className="space-y-3" onSubmit={save}>
        {readOnly && (
          <p className="text-xs text-gf-secondary flex items-center gap-1.5">
            <Lock size={12} /> {t('fam_only_owner_edits')}
          </p>
        )}
        <fieldset disabled={readOnly} className="space-y-3">
        <div>
          <label className="label" htmlFor="ft-amount">{t('fam_tx_amount')} ({txCurrency})</label>
          <input
            id="ft-amount"
            className="input text-lg font-bold"
            inputMode="decimal"
            autoFocus
            maxLength={20}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onBlur={() => {
              const v = parseAmount(amount, settings.country)
              if (Number.isFinite(v) && v > 0) setAmount(moneyInput(v, settings.country, txCurrency))
            }}
          />
        </div>
        <div>
          <label className="label" htmlFor="ft-title">{t('fam_tx_title')}</label>
          <input id="ft-title" className="input" maxLength={200} value={tx.title} onChange={(e) => setTx({ ...tx, title: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="ft-cat">{t('fam_tx_category')}</label>
          <select id="ft-cat" className="input" value={tx.categoryId} onChange={(e) => setTx({ ...tx, categoryId: e.target.value, subCategoryId: null })}>
            {cats.map((c) => <option key={c.id} value={c.id}>{t(c.id)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ft-date">{t('fam_tx_date')}</label>
          <input id="ft-date" type="date" className="input" value={toDateInput(tx.timestamp)} onChange={(e) => e.target.value && setTx({ ...tx, timestamp: fromDateInput(e.target.value, tx.timestamp) })} />
        </div>
        <div>
          <label className="label" htmlFor="ft-note">{t('fam_tx_note')}</label>
          <input id="ft-note" className="input" maxLength={2000} value={tx.note} onChange={(e) => setTx({ ...tx, note: e.target.value })} />
        </div>
        </fieldset>
        {err && <p className="text-sm text-gf-red" role="alert">{err}</p>}
        <div className="flex gap-2 pt-1">
          {!isNew && !readOnly && (
            <button
              type="button"
              className="btn-ghost text-gf-red"
              onClick={() => setAskDelete(true)}
            >
              <Trash2 size={14} /> {t('fam_tx_delete')}
            </button>
          )}
          <button type="submit" className="btn-primary flex-1">{readOnly ? t('kapat') : t('kaydet')}</button>
        </div>
      </form>
      {askDelete && (
        <ConfirmModal
          title={t('fam_tx_delete')}
          text={t('fam_tx_delete_confirm')}
          onCancel={() => setAskDelete(false)}
          onConfirm={() => {
            void deleteFamilyTransaction(hid, tx.id)
            onClose()
          }}
        />
      )}
    </Modal>
  )
}

function LimitsDialog({ hid, budget, currency, onClose }: { hid: string; budget: Budget; currency: string; onClose: () => void }) {
  const { settings } = useApp()
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(budget.categoryLimits).map(([k, v]) => [k, amountInput(v, settings.country)])),
  )
  function save(e: FormEvent) {
    e.preventDefault()
    const limits: Record<string, number> = {}
    for (const [k, s] of Object.entries(values)) {
      const v = parseAmount(s, settings.country)
      if (Number.isFinite(v) && v > 0) limits[k] = roundToCurrency(v, currency)
    }
    void saveFamilyBudget(hid, { ...budget, categoryLimits: limits })
    onClose()
  }
  return (
    <Modal title={`${t('fam_tab_limits')} (${currency})`} onClose={onClose}>
      <form className="space-y-2" onSubmit={save}>
        <p className="text-xs text-gf-secondary mb-2">{t('fam_limits_hint', currency)}</p>
        {BUILT_IN_CATEGORIES.filter((c) => c.type === 'EXPENSE').map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <label htmlFor={`lim-${c.id}`} className="text-sm flex-1">{t(c.id)}</label>
            <input
              id={`lim-${c.id}`}
              className="input w-36 text-right"
              inputMode="decimal"
              placeholder={t('fam_limit_none')}
              value={values[c.id] ?? ''}
              onChange={(e) => setValues({ ...values, [c.id]: e.target.value })}
            />
          </div>
        ))}
        <button type="submit" className="btn-primary w-full mt-3">{t('kaydet')}</button>
      </form>
    </Modal>
  )
}
