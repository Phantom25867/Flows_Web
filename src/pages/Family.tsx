import { Copy, Crown, LogOut, Minus, Pencil, Plus, Trash2, UserMinus, Users, X } from 'lucide-react'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useApp } from '../AppContext'
import { Empty, Progress, StatCard } from '../components/ui'
import { useFamily } from '../hooks/useFamily'
import { BUILT_IN_CATEGORIES } from '../lib/builtInCategories'
import { convert } from '../lib/currency'
import {
  type FamilyTransaction,
  type Household,
  FAMILY_ACCOUNT_ID,
  MAX_MEMBERS,
  familyLimitState,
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
  removeMember,
  renameHousehold,
  saveFamilyBudget,
  saveFamilyTransaction,
  transferOwnership,
} from '../lib/familyRepo'
import { amountInput, formatDate, fromDateInput, parseAmount, toDateInput } from '../lib/format'
import { iconFor } from '../lib/icons'
import { type Budget, newId } from '../lib/model'
import { type Period, periodRange } from '../lib/period'

const errorText = (e: unknown) =>
  e instanceof FamilyError
    ? e.message
    : (e as { code?: string }).code === 'unavailable'
      ? 'İnternet bağlantısı gerekli. Bağlanıp tekrar deneyin.'
      : 'İşlem yapılamadı. Lütfen tekrar deneyin.'

const categoryOf = (id: string) =>
  BUILT_IN_CATEGORIES.find((c) => c.id === id) ?? { id, name: 'Diğer', icon: 'category', color: '#8A94A6', type: 'EXPENSE' as const }

export function Family({ period }: { period: Period }) {
  const { uid } = useApp()
  const family = useFamily(uid)
  if (family.household === undefined) return <div className="skeleton h-64" aria-busy="true" aria-label="Aile yükleniyor" />
  if (family.household === null) return <NoFamily error={family.error} />
  return <FamilyHome h={family.household} transactions={family.transactions} budget={family.budget} period={period} />
}

function useMyName() {
  const { profile, user } = useApp()
  return profile.displayName || user.displayName || user.email?.split('@')[0] || ''
}

// ---------- Aile yokken: kur ya da katıl ----------

function NoFamily({ error }: { error: string | null }) {
  const { uid, settings } = useApp()
  const myName = useMyName()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  const [msg, setMsg] = useState<string | null>(error)

  async function create(e: FormEvent) {
    e.preventDefault()
    setBusy('create')
    setMsg(null)
    try {
      await createHousehold(uid, myName, name || 'Ailem', settings.mainCurrency)
    } catch (err) {
      setMsg(errorText(err))
    }
    setBusy(null)
  }

  async function join(e: FormEvent) {
    e.preventDefault()
    const c = normalizeInviteCode(code)
    if (!c) return setMsg('Davet kodu 6 karakterdir (harf ve rakam).')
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
        <div className="flex items-center gap-2 font-bold"><Users size={18} className="text-gf-green" /> Aile bütçesi</div>
        <p className="text-sm text-gf-secondary mt-1">
          Eşiniz ve ailenizle ortak harcamaları birlikte tutun: herkes kendi telefonundan ya da webden kayıt ekler, limitleri
          birlikte görürsünüz. Kişisel bütçeniz ayrı kalır, kimse göremez. En çok {MAX_MEMBERS} kişi.
        </p>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <form className="card p-5 space-y-3" onSubmit={create}>
          <h3 className="font-bold">Aile kur</h3>
          <div>
            <label className="label" htmlFor="fam-name">Aile adı</label>
            <input id="fam-name" className="input" maxLength={60} placeholder="Örn. Evimiz" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={busy !== null}>{busy === 'create' ? 'Kuruluyor…' : 'Aileyi kur'}</button>
        </form>
        <form className="card p-5 space-y-3" onSubmit={join}>
          <h3 className="font-bold">Davet koduyla katıl</h3>
          <div>
            <label className="label" htmlFor="fam-code">Davet kodu</label>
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
          <button type="submit" className="btn-primary w-full" disabled={busy !== null}>{busy === 'join' ? 'Katılınıyor…' : 'Katıl'}</button>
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

  const [start, end] = periodRange(period, settings.budgetStartDay)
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
        <StatCard icon={<Plus />} label="Aile geliri" value={fmt(summary.income)} tone="text-gf-green" />
        <StatCard icon={<Minus />} label="Aile gideri" value={fmt(summary.expense)} tone="text-gf-red" />
        <StatCard
          icon={<Users />}
          label="Limitten kalan"
          value={limit.total > 0 ? fmt(limit.left) : '—'}
          tone={limit.left < 0 ? 'text-gf-red' : 'text-gf-blue'}
          hint={limit.total > 0 ? `Toplam limit ${fmt(limit.total)}` : 'Henüz limit yok'}
        />
        <StatCard icon={<Users />} label={h.name} value={`${h.memberUids.length} üye`} tone="text-gf-secondary" hint={`Para birimi ${cur}`} />
      </div>
      {summary.unconverted > 0 && (
        <p className="text-xs text-gf-orange">{summary.unconverted} kaydın kuru bulunamadı, toplamlara katılmadı.</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <section className="card p-4 lg:col-span-3">
          <div className="flex items-center gap-2 mb-2">
            <h3 className="font-bold mr-auto">Aile kayıtları</h3>
            <button type="button" className="btn-ghost text-gf-green" onClick={() => setEditing({ t: newTx('INCOME'), isNew: true })}><Plus size={15} /> Gelir</button>
            <button type="button" className="btn-ghost text-gf-red" onClick={() => setEditing({ t: newTx('EXPENSE'), isNew: true })}><Minus size={15} /> Gider</button>
          </div>
          {inPeriod.length === 0 ? (
            <Empty icon={<Users size={22} />} title="Bu dönemde aile kaydı yok" text="Ortak harcamaları buraya ekleyin; bütün üyeler görür ve düzenleyebilir." />
          ) : (
            <ul>
              {inPeriod.map((t) => (
                <FamilyRow key={t.id} t={t} h={h} onClick={() => setEditing({ t, isNew: false })} />
              ))}
            </ul>
          )}
        </section>

        <div className="lg:col-span-2 space-y-4">
          <section className="card p-4">
            <h3 className="font-bold mb-3">Kim ne harcadı</h3>
            {Object.keys(summary.expenseByMember).length === 0 ? (
              <p className="text-sm text-gf-secondary">Bu dönemde gider yok.</p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(summary.expenseByMember)
                  .sort((a, b) => b[1] - a[1])
                  .map(([m, v]) => (
                    <li key={m}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-semibold">{memberName(h, m)}{m === uid ? ' (sen)' : ''}</span>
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
              <h3 className="font-bold mr-auto">Ortak limitler</h3>
              <button type="button" className="btn-ghost" onClick={() => setLimits(true)}><Pencil size={14} /> Düzenle</button>
            </div>
            {Object.keys(budget.categoryLimits).length === 0 ? (
              <p className="text-sm text-gf-secondary">Kategori limiti koyarak ailenin harcamasını birlikte izleyin.</p>
            ) : (
              <ul className="space-y-3">
                {Object.entries(budget.categoryLimits).map(([id, l]) => {
                  const spent = summary.expenseByCategory[id] ?? 0
                  const c = categoryOf(id)
                  return (
                    <li key={id}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-semibold">{c.name}</span>
                        <span className={spent > l ? 'text-gf-red' : 'text-gf-secondary'}>{fmt(spent)} / {fmt(l)}</span>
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

      <Members h={h} />

      {editing && <FamilyTxDialog hid={h.id} initial={editing.t} isNew={editing.isNew} currency={cur} onClose={() => setEditing(null)} />}
      {limits && <LimitsDialog hid={h.id} budget={budget} currency={cur} onClose={() => setLimits(false)} />}
    </div>
  )
}

function FamilyRow({ t, h, onClick }: { t: FamilyTransaction; h: Household; onClick: () => void }) {
  const { money, settings } = useApp()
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
          <span className="block text-sm font-semibold truncate">{t.title || c.name}</span>
          <span className="block text-xs text-gf-secondary truncate">
            {memberName(h, t.createdBy)} · {formatDate(t.timestamp, settings.country)}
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

function Members({ h }: { h: Household }) {
  const { uid } = useApp()
  const owner = isOwner(h, uid)
  const [invite, setInvite] = useState<{ code: string; expiresAt: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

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
        <h3 className="font-bold mr-auto">Üyeler</h3>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy}
          onClick={() => {
            const n = window.prompt('Aile adı', h.name)
            if (n && n.trim() && n.trim() !== h.name) void run(() => renameHousehold(h, n))
          }}
        >
          <Pencil size={14} /> Adı değiştir
        </button>
      </div>
      <ul className="divide-y divide-gf-divider">
        {h.memberUids.map((m) => (
          <li key={m} className="flex items-center gap-2 py-2">
            <span className="text-sm font-semibold mr-auto">
              {memberName(h, m)}
              {m === uid && <span className="text-gf-secondary font-normal"> (sen)</span>}
              {m === h.ownerUid && <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-gf-orange"><Crown size={12} /> Yönetici</span>}
            </span>
            {owner && m !== uid && (
              <>
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  disabled={busy}
                  onClick={() => window.confirm(`${memberName(h, m)} yönetici olsun mu? Siz üye olarak kalırsınız.`) && void run(() => transferOwnership(h, m))}
                >
                  <Crown size={13} /> Yönetici yap
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs text-gf-red"
                  disabled={busy}
                  onClick={() => window.confirm(`${memberName(h, m)} aileden çıkarılsın mı? Eklediği kayıtlar ailede kalır.`) && void run(() => removeMember(h, m))}
                >
                  <UserMinus size={13} /> Çıkar
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      <div className="rounded-xl bg-gf-bg p-3 space-y-2">
        <div className="text-sm font-semibold">Aileye davet et</div>
        {full ? (
          <p className="text-xs text-gf-secondary">Aile dolu ({MAX_MEMBERS} kişi).</p>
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
              <Copy size={13} /> {copied ? 'Kopyalandı' : 'Kopyala'}
            </button>
            <span className="text-xs text-gf-secondary w-full">
              Kodu mesajla siz paylaşın. Flows'ta Aile bölümünde "Davet koduyla katıl"a yazılır, {formatDate(invite.expiresAt, 'tr-TR')} tarihine kadar geçerli.
            </span>
          </div>
        ) : (
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => void run(async () => setInvite(await createInvite(uid, h.id)))}
          >
            Davet kodu oluştur
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {!alone && (
          <button
            type="button"
            className="btn-ghost text-gf-red"
            disabled={busy}
            onClick={() =>
              window.confirm(
                owner
                  ? `Aileden ayrılmak istiyor musunuz? Yöneticilik ${memberName(h, h.memberUids.find((m) => m !== uid) ?? '')} kişisine geçer.`
                  : 'Aileden ayrılmak istiyor musunuz? Aile kayıtlarını artık göremezsiniz.',
              ) && void run(() => removeMember(h, uid))
            }
          >
            <LogOut size={14} /> Aileden ayrıl
          </button>
        )}
        {owner && (
          <button
            type="button"
            className="btn-ghost text-gf-red"
            disabled={busy}
            onClick={() =>
              window.confirm('Aile ve bütün aile kayıtları herkes için kalıcı olarak silinsin mi? Kişisel bütçeler etkilenmez.') &&
              void run(() => deleteHousehold(h))
            }
          >
            <Trash2 size={14} /> Aileyi sil
          </button>
        )}
      </div>
      {msg && <p className="text-sm text-gf-red" role="alert">{msg}</p>}
    </section>
  )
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
          <button type="button" className="p-1.5 text-gf-secondary hover:text-white" aria-label="Kapat" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function FamilyTxDialog({ hid, initial, isNew, currency, onClose }: { hid: string; initial: FamilyTransaction; isNew: boolean; currency: string; onClose: () => void }) {
  const { settings } = useApp()
  const [t, setT] = useState(initial)
  const [amount, setAmount] = useState(isNew ? '' : amountInput(initial.amount, settings.country))
  const [err, setErr] = useState<string | null>(null)
  const cats = BUILT_IN_CATEGORIES.filter((c) => c.type === t.type)

  function save(e: FormEvent) {
    e.preventDefault()
    const v = parseAmount(amount, settings.country)
    if (!Number.isFinite(v) || v <= 0) return setErr('Geçerli bir tutar girin.')
    void saveFamilyTransaction(hid, { ...t, amount: v, currencyCode: isNew ? currency : t.currencyCode })
    onClose()
  }

  return (
    <Modal title={isNew ? `Aile ${t.type === 'INCOME' ? 'geliri' : 'gideri'} ekle` : 'Aile kaydını düzenle'} onClose={onClose}>
      <form className="space-y-3" onSubmit={save}>
        <div>
          <label className="label" htmlFor="ft-amount">Tutar ({isNew ? currency : t.currencyCode})</label>
          <input id="ft-amount" className="input text-lg font-bold" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ft-title">Açıklama</label>
          <input id="ft-title" className="input" maxLength={200} value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="ft-cat">Kategori</label>
          <select id="ft-cat" className="input" value={t.categoryId} onChange={(e) => setT({ ...t, categoryId: e.target.value, subCategoryId: null })}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ft-date">Tarih</label>
          <input id="ft-date" type="date" className="input" value={toDateInput(t.timestamp)} onChange={(e) => e.target.value && setT({ ...t, timestamp: fromDateInput(e.target.value, t.timestamp) })} />
        </div>
        <div>
          <label className="label" htmlFor="ft-note">Not</label>
          <input id="ft-note" className="input" maxLength={2000} value={t.note} onChange={(e) => setT({ ...t, note: e.target.value })} />
        </div>
        {err && <p className="text-sm text-gf-red" role="alert">{err}</p>}
        <div className="flex gap-2 pt-1">
          {!isNew && (
            <button
              type="button"
              className="btn-ghost text-gf-red"
              onClick={() => {
                if (!window.confirm('Bu aile kaydı herkes için silinsin mi?')) return
                void deleteFamilyTransaction(hid, t.id)
                onClose()
              }}
            >
              <Trash2 size={14} /> Sil
            </button>
          )}
          <button type="submit" className="btn-primary flex-1">Kaydet</button>
        </div>
      </form>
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
      if (Number.isFinite(v) && v > 0) limits[k] = v
    }
    void saveFamilyBudget(hid, { ...budget, categoryLimits: limits })
    onClose()
  }
  return (
    <Modal title={`Ortak limitler (${currency})`} onClose={onClose}>
      <form className="space-y-2" onSubmit={save}>
        <p className="text-xs text-gf-secondary mb-2">Boş bırakılan kategoride limit olmaz. Her dönem yeniden başlar.</p>
        {BUILT_IN_CATEGORIES.filter((c) => c.type === 'EXPENSE').map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <label htmlFor={`lim-${c.id}`} className="text-sm flex-1">{c.name}</label>
            <input
              id={`lim-${c.id}`}
              className="input w-36 text-right"
              inputMode="decimal"
              placeholder="Limit yok"
              value={values[c.id] ?? ''}
              onChange={(e) => setValues({ ...values, [c.id]: e.target.value })}
            />
          </div>
        ))}
        <button type="submit" className="btn-primary w-full mt-3">Kaydet</button>
      </form>
    </Modal>
  )
}
