import { Download, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { TransactionRow } from '../components/TransactionRow'
import { findCategory, subCategoryName } from '../lib/categories'
import { formatDate, toDateInput } from '../lib/format'
import { periodOf, samePeriod, type Period } from '../lib/period'

interface Props {
  period: Period
  onEdit: (t: DisplayTransaction) => void
}

type TypeFilter = 'ALL' | 'EXPENSE' | 'INCOME'

export function Transactions({ period, onEdit }: Props) {
  const { display, categories, settings, money } = useApp()
  const [query, setQuery] = useState('')
  const [type, setType] = useState<TypeFilter>('ALL')
  const [categoryId, setCategoryId] = useState('')
  const [allTime, setAllTime] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR')
    return display.filter((t) => {
      if (!allTime && !samePeriod(periodOf(t.timestamp, settings.budgetStartDay), period)) return false
      if (type !== 'ALL' && t.type !== type) return false
      if (categoryId && t.categoryId !== categoryId) return false
      if (q) {
        const hay = `${t.title} ${t.note} ${findCategory(categories, t.categoryId).name} ${subCategoryName(categories, t.categoryId, t.subCategoryId) ?? ''}`
        if (!hay.toLocaleLowerCase('tr-TR').includes(q)) return false
      }
      return true
    })
  }, [display, query, type, categoryId, allTime, period, settings.budgetStartDay, categories])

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
    const rows = [['Tarih', 'Tür', 'Başlık', 'Kategori', 'Alt kategori', 'Tutar', 'Para birimi', 'Ödeme', 'Not']]
    for (const t of filtered) {
      rows.push([
        toDateInput(t.timestamp),
        t.type === 'INCOME' ? 'Gelir' : t.type === 'EXPENSE' ? 'Gider' : 'Transfer',
        t.title,
        findCategory(categories, t.categoryId).name,
        subCategoryName(categories, t.categoryId, t.subCategoryId) ?? '',
        String(t.amount).replace('.', ','),
        t.currencyCode,
        t.paymentMethod,
        t.note,
      ])
    }
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `flows-islemler-${toDateInput(Date.now())}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const typeCategories = categories.filter((c) => type === 'ALL' || c.type === type)

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gf-secondary" />
          <input className="input pl-9" placeholder="Başlık, not ya da kategori ara" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="input w-auto" value={type} onChange={(e) => { setType(e.target.value as TypeFilter); setCategoryId('') }}>
          <option value="ALL">Tümü</option>
          <option value="EXPENSE">Giderler</option>
          <option value="INCOME">Gelirler</option>
        </select>
        <select className="input w-auto" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Bütün kategoriler</option>
          {typeCategories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-gf-secondary cursor-pointer">
          <input type="checkbox" className="accent-[#10B981]" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} />
          Tüm zamanlar
        </label>
        <button type="button" onClick={exportCsv} className="btn-ghost flex items-center gap-1.5" disabled={filtered.length === 0}>
          <Download size={15} /> CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-4 text-sm px-1">
        <span className="text-gf-secondary">{filtered.length} işlem</span>
        <span className="text-gf-green">Gelir {money(totals.income)}</span>
        <span className="text-gf-red">Gider {money(totals.expense)}</span>
      </div>

      {groups.length === 0 ? (
        <div className="card p-8 text-center text-sm text-gf-secondary">Bu filtrelere uyan işlem yok.</div>
      ) : (
        <div className="space-y-4">
          {groups.map(([day, items]) => (
            <section key={day} className="card p-3">
              <h4 className="text-xs font-semibold text-gf-secondary px-2 pb-1">{formatDate(items[0].timestamp, settings.country)}</h4>
              <ul className="divide-y divide-gf-divider">
                {items.map((t) => (
                  <TransactionRow key={t.id} t={t} onClick={() => onEdit(t)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
