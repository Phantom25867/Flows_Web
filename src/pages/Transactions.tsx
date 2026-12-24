import { CheckSquare, Download, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { t as tr, tp, uiLocale, weekdayName } from '../i18n'
import { paymentLabel } from '../components/TransactionDialog'
import { TransactionRow } from '../components/TransactionRow'
import { findCategory, shownTitle, subCategoryName } from '../lib/categories'
import { amountInput, csvAmount, csvFormat, toDateInput } from '../lib/format'
import { periodOf, samePeriod, type Period } from '../lib/period'
import { accountName, withDefaultAccount } from '../lib/accounts'
import { deleteTransactions, restoreTransactions } from '../lib/repo'
import { showToast } from '../lib/toast'

/** ISO tarih ve saat (2026-12-16 14:30): her dildeki Excel tarih olarak okur (telefondaki CSV ile aynı). */
function csvDateTime(millis: number): string {
  const d = new Date(millis)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${toDateInput(millis)} ${p(d.getHours())}:${p(d.getMinutes())}`
}

interface Props {
  period: Period
  onEdit: (t: DisplayTransaction) => void
}

// Android QuickFilter ile aynı sıra: Tümü, Gelirler, Giderler, AI Fişli, Tekrarlayan.
type TypeFilter = 'ALL' | 'INCOME' | 'EXPENSE' | 'AI' | 'RECURRING'
const QUICK_FILTERS: { id: TypeFilter; key: string }[] = [
  { id: 'ALL', key: 'tumu' },
  { id: 'INCOME', key: 'gelirler' },
  { id: 'EXPENSE', key: 'giderler' },
  { id: 'AI', key: 'ai_fisli' },
  { id: 'RECURRING', key: 'sabit_tekrarlayan' },
]

function matchesQuick(t: DisplayTransaction, f: TypeFilter): boolean {
  switch (f) {
    case 'ALL': return true
    case 'INCOME': return t.type === 'INCOME'
    case 'EXPENSE': return t.type === 'EXPENSE'
    case 'AI': return t.isAiScanned
    case 'RECURRING': return t.isRecurring
  }
}

const startOfDay = (millis: number) => {
  const d = new Date(millis)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Gün başlığı (Android formatDayGroupHeader): "Bugün • 24 Aralık Perşembe", "Dün • …", "22 Ara • Salı". */
function dayHeader(millis: number): [string, string] {
  const day = startOfDay(millis)
  const today = startOfDay(Date.now())
  const yesterday = startOfDay(today - 12 * 3600 * 1000)
  const dayMonth = new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(day)
  if (day === today || day === yesterday) {
    const long = new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short', weekday: 'long' }).format(day)
    return [tr(day === today ? 'bugun' : 'dun'), long]
  }
  return [dayMonth, weekdayName(new Date(day).getDay() + 1)]
}

export function Transactions({ period, onEdit }: Props) {
  const { uid, display, transactions, categories, settings, money, accounts } = useApp()
  const [query, setQuery] = useState('')
  // Toplu silme (Android: uzun basınca seçim modu). null = seçim modu kapalı.
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [type, setType] = useState<TypeFilter>('ALL')
  const [categoryId, setCategoryId] = useState('')
  const [allTime, setAllTime] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR')
    return display.filter((t) => {
      if (!allTime && !samePeriod(periodOf(t.timestamp, settings.budgetStartDay), period)) return false
      if (!matchesQuick(t, type)) return false
      if (categoryId && t.categoryId !== categoryId) return false
      if (q) {
        // Android gibi tutar da aranır ("250", "1.250,5").
        const amountText = `${amountInput(t.amount, settings.country)} ${Math.round(t.amount)}`
        const hay = `${t.type === 'TRANSFER' ? t.title : shownTitle(t.title, findCategory(categories, t.categoryId).name)} ${t.note} ${findCategory(categories, t.categoryId).name} ${subCategoryName(categories, t.categoryId, t.subCategoryId) ?? ''} ${amountText}`
        if (!hay.toLocaleLowerCase('tr-TR').includes(q)) return false
      }
      return true
    })
  }, [display, query, type, categoryId, allTime, period, settings.budgetStartDay, settings.country, categories])

  // Filtre ya da dönem değişince seçim temizlenir (görünmeyen kayıt yanlışlıkla silinmesin).
  useEffect(() => {
    setSelected(null)
  }, [query, type, categoryId, allTime, period])

  const groups = useMemo(() => {
    const map = new Map<string, DisplayTransaction[]>()
    for (const t of filtered) {
      const key = toDateInput(t.timestamp)
      map.set(key, [...(map.get(key) ?? []), t])
    }
    return [...map.entries()]
  }, [filtered])

  const totals = useMemo(() => {
    let income = 0
    let expense = 0
    for (const t of filtered) {
      if (t.mainAmount === null) continue
      if (t.type === 'INCOME') income += t.mainAmount
      else if (t.type === 'EXPENSE') expense += t.mainAmount
    }
    return { income, expense }
  }, [filtered])

  function exportCsv() {
    const csv = csvFormat(settings.country)
    // Sütunlar Android ve iOS'taki CSV ile aynı sırada.
    const accountList = withDefaultAccount(accounts, settings.mainCurrency)
    const accountOf = (id: string) => {
      const a = accountList.find((x) => x.id === (id || 'default'))
      return a ? accountName(a, tr('acc_default_name')) : id
    }
    const rows = [[tr('tarih'), tr('baslik'), tr('kategori'), tr('alt_kategori_adi'), tr('tur'), tr('tutar'), tr('acc_currency'), tr('acc_field'), tr('odeme_yontemi'), tr('tekrarlayan'), tr('fam_tx_note')]]
    for (const t of filtered) {
      rows.push([
        csvDateTime(t.timestamp),
        t.type === 'TRANSFER' ? t.title : shownTitle(t.title, findCategory(categories, t.categoryId).name),
        t.type === 'TRANSFER' ? tr('transfer') : findCategory(categories, t.categoryId).name,
        subCategoryName(categories, t.categoryId, t.subCategoryId) ?? '',
        t.type === 'INCOME' ? tr('gelir') : t.type === 'EXPENSE' ? tr('gider') : tr('transfer'),
        csvAmount(t.amount, csv.decimal),
        t.currencyCode,
        t.type === 'TRANSFER' && t.transferToAccountId ? `${accountOf(t.accountId)} → ${accountOf(t.transferToAccountId)}` : accountOf(t.accountId),
        paymentLabel(t.paymentMethod),
        t.isRecurring ? (t.recurringPeriod ?? 'MONTHLY') : '-',
        t.note,
      ])
    }
    const text = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(csv.delimiter)).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `flows-islemler-${toDateInput(Date.now())}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev ?? [])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function deleteSelected() {
    if (!selected?.size) return
    // Geri alınca gösterim kopyası değil, özgün kayıtlar geri yazılır.
    const removed = transactions.filter((t) => selected.has(t.id))
    void deleteTransactions(uid, removed.map((t) => t.id))
    setSelected(null)
    showToast(tp('islem_silindi', removed.length, removed.length), { label: tr('geri_al'), run: () => void restoreTransactions(uid, removed) })
  }

  const typeCategories = categories.filter((c) => (type === 'INCOME' || type === 'EXPENSE' ? c.type === type : c.type !== 'TRANSFER'))
  const hasFilter = query.trim() !== '' || type !== 'ALL' || categoryId !== ''
  const clearFilters = () => {
    setQuery('')
    setType('ALL')
    setCategoryId('')
  }
  const net = totals.income - totals.expense

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gf-secondary" />
          <input className="input pl-9" placeholder={tr('aciklama_kategori_veya_not')} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="input w-auto" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label={tr('kategori_filtresi')}>
          <option value="">{tr('tum_kategoriler')}</option>
          {typeCategories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-gf-secondary cursor-pointer">
          <input type="checkbox" className="accent-[#10B981]" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} />
          {tr('web_all_time')}
        </label>
        <button type="button" onClick={exportCsv} className="btn-ghost flex items-center gap-1.5" disabled={filtered.length === 0}>
          <Download size={15} /> CSV
        </button>
        <button type="button" onClick={() => setSelected(selected ? null : new Set())} className="btn-ghost flex items-center gap-1.5" disabled={filtered.length === 0} aria-pressed={selected !== null}>
          <CheckSquare size={15} /> {tr('web_select')}
        </button>
      </div>

      {selected && (
        <div className="card p-3 flex flex-wrap items-center gap-2 sticky top-2 z-20 border border-gf-green/40">
          <span className="text-sm font-semibold mr-auto">{tp('islem_secildi', selected.size, selected.size)}</span>
          <button type="button" className="btn-ghost py-1.5" onClick={() => setSelected(new Set(filtered.map((t) => t.id)))}>
            {tr('web_select_all')}
          </button>
          <button type="button" className="btn-primary py-1.5 bg-gf-red flex items-center gap-1.5" disabled={selected.size === 0} onClick={deleteSelected}>
            <Trash2 size={15} /> {tr('toplu_sil')}
          </button>
          <button type="button" className="btn-ghost py-1.5 flex items-center gap-1.5" onClick={() => setSelected(null)}>
            <X size={15} /> {tr('secimi_iptal_et')}
          </button>
        </div>
      )}

      {/* Hızlı filtreler (Android çipleri): Gelirler yeşil, Giderler kırmızı dolgu. */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="radiogroup" aria-label={tr('islemler')}>
        {QUICK_FILTERS.map((f) => {
          const active = type === f.id
          const activeCls = f.id === 'INCOME' ? 'bg-gf-green text-gf-on-accent border-gf-green' : f.id === 'EXPENSE' ? 'bg-gf-red text-[#fff] border-gf-red' : 'bg-gf-card-active text-white border-gf-green'
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => { setType(f.id); setCategoryId('') }}
              className={`shrink-0 rounded-xl border px-4 py-2 text-sm font-semibold transition ${active ? activeCls : 'border-gf-divider text-gf-secondary hover:text-white'}`}
            >
              {tr(f.key)}
            </button>
          )
        })}
      </div>

      {/* Dönem özeti (Android MonthlyFlowSummaryCard): Gelir / Gider / Net Akış. */}
      <div className="card p-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <div className="text-xs text-gf-secondary">{tr('gelir')}</div>
          <div className="font-bold text-gf-green truncate">+{money(totals.income)}</div>
        </div>
        <div>
          <div className="text-xs text-gf-secondary">{tr('gider')}</div>
          <div className="font-bold text-gf-red truncate">-{money(totals.expense)}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gf-secondary">{tr('net_akis')}</div>
          <div className={`font-bold truncate ${net >= 0 ? 'text-gf-green' : 'text-gf-red'}`}>{net >= 0 ? '+' : '-'}{money(Math.abs(net))}</div>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-sm font-bold">{tr(hasFilter ? 'filtreye_uygun_islem_bulunamadi' : 'bu_donemde_henuz_islem')}</p>
          <p className="text-xs text-gf-secondary mt-1">{tr(hasFilter ? 'arama_kelimesini_veya_secili' : 'genel_bakis_ekranindaki_gelir')}</p>
          {hasFilter && (
            <button type="button" className="btn-ghost mt-4 text-gf-green border-gf-green" onClick={clearFilters}>{tr('filtreleri_temizle')}</button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map(([day, items]) => {
            const [primary, secondary] = dayHeader(items[0].timestamp)
            // Günün net toplamı (transferler sayılmaz), ana para biriminde.
            const dayNet = items.reduce((sum, x) => sum + (x.mainAmount === null ? 0 : x.type === 'INCOME' ? x.mainAmount : x.type === 'EXPENSE' ? -x.mainAmount : 0), 0)
            const hasFlow = items.some((x) => x.type !== 'TRANSFER' && x.mainAmount !== null)
            return (
            <section key={day} className="card p-3">
              <h4 className="flex items-baseline gap-1.5 px-2 pb-1">
                <span className="text-sm font-bold">{primary}</span>
                <span className="text-xs text-gf-secondary mr-auto">• {secondary}</span>
                {hasFlow && (
                  <span className={`text-xs font-bold ${dayNet >= 0 ? 'text-gf-green' : 'text-gf-red'}`}>{dayNet >= 0 ? '+' : '-'}{money(Math.abs(dayNet))}</span>
                )}
              </h4>
              <ul className="divide-y divide-gf-divider">
                {items.map((t) => (
                  <TransactionRow
                    key={t.id}
                    t={t}
                    selected={selected ? selected.has(t.id) : undefined}
                    timeOnly
                    onClick={() => (selected ? toggle(t.id) : onEdit(t))}
                  />
                ))}
              </ul>
            </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
