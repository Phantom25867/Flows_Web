import { ArrowLeftRight, Check, Repeat, ScanLine } from 'lucide-react'
import { t as tr } from '../i18n'
import { useApp, type DisplayTransaction } from '../AppContext'
import { findCategory, subCategoryName } from '../lib/categories'
import { formatDate } from '../lib/format'
import { iconFor } from '../lib/icons'

/** [selected] verilirse satır seçim modundadır: simgenin yerinde onay kutusu görünür. */
export function TransactionRow({ t, onClick, selected }: { t: DisplayTransaction; onClick: () => void; selected?: boolean }) {
  const { categories, money, settings } = useApp()
  const category = findCategory(categories, t.categoryId)
  const sub = subCategoryName(categories, t.categoryId, t.subCategoryId)
  const isIncome = t.type === 'INCOME'
  // Transfer gelir de gider de değildir (telefondaki gibi): eksi işaretsiz, mavi ve ⇄ simgesiyle gösterilir.
  const isTransfer = t.type === 'TRANSFER'
  const Icon = isTransfer ? ArrowLeftRight : iconFor(category.icon)
  const color = isTransfer ? '#5B8DEF' : category.color
  const foreign = t.currencyCode !== settings.mainCurrency

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`w-full flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-gf-card text-left ${selected ? 'bg-gf-green/10' : ''}`}
      >
        {selected === undefined ? (
          <span
            className="w-9 h-9 shrink-0 rounded-xl grid place-items-center"
            style={{ background: `${color.slice(0, 7)}26`, color }}
          >
            <Icon size={18} />
          </span>
        ) : (
          <span className={`w-9 h-9 shrink-0 rounded-xl grid place-items-center border-2 ${selected ? 'bg-gf-green border-gf-green text-gf-on-accent' : 'border-gf-divider'}`}>
            {selected && <Check size={18} strokeWidth={3} />}
          </span>
        )}
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-semibold truncate">
            {t.title || (isTransfer ? tr('transfer') : category.name)}
            {t.isRecurring && <Repeat size={12} className="text-gf-secondary shrink-0" />}
            {t.isAiScanned && <ScanLine size={12} className="text-gf-secondary shrink-0" />}
          </span>
          <span className="block text-xs text-gf-secondary truncate">
            {isTransfer ? tr('transfer') : (sub ?? category.name)} · {formatDate(t.timestamp)}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className={`block text-sm font-bold ${isIncome ? 'text-gf-green' : isTransfer ? 'text-gf-blue' : 'text-white'}`}>
            {isIncome ? '+' : isTransfer ? '' : '−'}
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
