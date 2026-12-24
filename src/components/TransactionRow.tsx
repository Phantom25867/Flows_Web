import { ArrowLeftRight, Check, NotebookText, Repeat, Sparkles } from 'lucide-react'
import { t as tr, uiLocale } from '../i18n'
import { useApp, type DisplayTransaction } from '../AppContext'
import { findCategory, shownTitle, subCategoryName } from '../lib/categories'
import { formatDate } from '../lib/format'
import { iconFor } from '../lib/icons'
import { accountName, withDefaultAccount } from '../lib/accounts'
import { DEFAULT_ACCOUNT_ID } from '../lib/model'
import { paymentLabel } from './TransactionDialog'

/** Saat, arayüz dilinin 12/24 saat biçimiyle (Android formatTimeHHmm: "14:30", "2:30 PM"). */
const formatTime = (millis: number) => new Intl.DateTimeFormat(uiLocale(), { hour: 'numeric', minute: '2-digit' }).format(millis)

/**
 * İşlem satırı (Android SwipeableTransactionRow): başlık ya da transferde "Hesap A → Hesap B", altında
 * "kategori • saat" ve durum simgeleri, sağda tutar ile "≈ ana birim · hesap · ödeme yöntemi".
 * [selected] verilirse satır seçim modundadır: simgenin yerinde onay kutusu görünür.
 * [timeOnly]: gün başlıklı listede tarih yerine yalnızca saat yazılır.
 */
export function TransactionRow({ t, onClick, selected, timeOnly }: { t: DisplayTransaction; onClick: () => void; selected?: boolean; timeOnly?: boolean }) {
  const { categories, money, settings, accounts } = useApp()
  const category = findCategory(categories, t.categoryId)
  const sub = subCategoryName(categories, t.categoryId, t.subCategoryId)
  const isIncome = t.type === 'INCOME'
  // Transfer gelir de gider de değildir (telefondaki gibi): eksi işaretsiz, mavi ve ⇄ simgesiyle gösterilir.
  const isTransfer = t.type === 'TRANSFER'
  const Icon = isTransfer ? ArrowLeftRight : iconFor(category.icon)
  const color = isTransfer ? '#5B8DEF' : category.color
  const foreign = t.currencyCode !== settings.mainCurrency
  const accountList = withDefaultAccount(accounts, settings.mainCurrency)
  const nameOf = (id: string | null | undefined) => {
    const a = accountList.find((x) => x.id === (id || DEFAULT_ACCOUNT_ID))
    return a ? accountName(a, tr('acc_default_name')) : '?'
  }
  const title = isTransfer
    ? t.transferToAccountId ? `${nameOf(t.accountId)} → ${nameOf(t.transferToAccountId)}` : t.title || tr('transfer')
    : shownTitle(t.title, category.name)
  // Sağ alt satır: yabancı birimde ana birim karşılığı, birden fazla hesap varsa hesap, ödeme yöntemi.
  const multipleAccounts = accountList.filter((a) => !a.isArchived).length > 1
  const detail = [
    foreign && t.mainAmount !== null ? `≈ ${money(t.mainAmount)}` : null,
    multipleAccounts && !isTransfer ? nameOf(t.accountId) : null,
    isTransfer ? null : paymentLabel(t.paymentMethod),
  ].filter(Boolean).join(' · ')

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
          <span className="block text-sm font-semibold truncate">{title}</span>
          <span className="flex items-center gap-1.5 text-xs text-gf-secondary min-w-0">
            <span className="truncate">
              {isTransfer ? tr('transfer') : timeOnly ? category.name : (sub ?? category.name)} • {timeOnly ? formatTime(t.timestamp) : formatDate(t.timestamp)}
            </span>
            {t.isAiScanned && <Sparkles size={12} className="text-gf-green shrink-0" aria-label={tr('ai_fisli')} />}
            {t.isRecurring && <Repeat size={12} className="text-gf-blue shrink-0" aria-label={tr('tekrarlayan')} />}
            {t.note.trim() && <NotebookText size={12} className="shrink-0" aria-hidden />}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className={`block text-sm font-bold ${isIncome ? 'text-gf-green' : isTransfer ? 'text-gf-blue' : 'text-gf-red'}`}>
            {isIncome ? '+' : isTransfer ? '' : '−'}
            {money(t.amount, t.currencyCode)}
          </span>
          {detail && <span className="block text-[11px] text-gf-secondary">{detail}</span>}
        </span>
      </button>
    </li>
  )
}
