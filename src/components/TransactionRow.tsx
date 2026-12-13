import { Repeat, ScanLine } from 'lucide-react'
import { useApp, type DisplayTransaction } from '../AppContext'
import { findCategory, subCategoryName } from '../lib/categories'
import { formatDate } from '../lib/format'
import { iconFor } from '../lib/icons'

export function TransactionRow({ t, onClick }: { t: DisplayTransaction; onClick: () => void }) {
  const { categories, money, settings } = useApp()
  const category = findCategory(categories, t.categoryId)
  const sub = subCategoryName(categories, t.categoryId, t.subCategoryId)
  const isIncome = t.type === 'INCOME'
  const Icon = iconFor(category.icon)
  const foreign = t.currencyCode !== settings.mainCurrency

  return (
    <li>
      <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-gf-card text-left">
        <span
          className="w-9 h-9 shrink-0 rounded-xl grid place-items-center"
          style={{ background: `${category.color.slice(0, 7)}26`, color: category.color }}
        >
          <Icon size={18} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-semibold truncate">
            {t.title || category.name}
            {t.isRecurring && <Repeat size={12} className="text-gf-secondary shrink-0" />}
            {t.isAiScanned && <ScanLine size={12} className="text-gf-secondary shrink-0" />}
          </span>
          <span className="block text-xs text-gf-secondary truncate">
            {sub ?? category.name} · {formatDate(t.timestamp, settings.country)}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className={`block text-sm font-bold ${isIncome ? 'text-gf-green' : 'text-white'}`}>
            {isIncome ? '+' : '−'}
            {money(t.amount, t.currencyCode)}
          </span>
          {foreign && t.mainAmount !== null && (
            <span className="block text-[11px] text-gf-secondary">≈ {money(t.mainAmount)}</span>
          )}
        </span>
      </button>
    </li>
  )
}
