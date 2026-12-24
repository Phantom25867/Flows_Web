import { ChartColumn, House, Plus, ReceiptText, TrendingDown, TrendingUp, Wallet, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../i18n'
import type { TxType } from '../lib/model'
import type { Page } from './Sidebar'

interface Props {
  page: Page
  onNavigate: (p: Page) => void
  onAdd: (type: Extract<TxType, 'INCOME' | 'EXPENSE'>) => void
}

// Android alt çubuğuyla aynı: Genel Bakış, İşlemler, [+], Bütçe, Raporlar.
const TABS: { id: Page; label: string; icon: typeof House }[] = [
  { id: 'dashboard', label: t('genel_bakis'), icon: House },
  { id: 'transactions', label: t('islemler'), icon: ReceiptText },
]
const TABS_RIGHT: { id: Page; label: string; icon: typeof House }[] = [
  { id: 'budget', label: t('butce'), icon: Wallet },
  { id: 'reports', label: t('raporlar'), icon: ChartColumn },
]

/**
 * Telefon için alt menü (Android ile aynı sekmeler), ortada işlem ekleme butonu.
 * Diğer sayfalar üst çubuktaki menü düğmesinin açtığı çekmecede.
 */
export function BottomNav({ page, onNavigate, onAdd }: Props) {
  const [sheet, setSheet] = useState(false)

  useEffect(() => {
    if (!sheet) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheet])

  const add = (type: 'INCOME' | 'EXPENSE') => {
    setSheet(false)
    onAdd(type)
  }

  const tab = ({ id, label, icon: Icon }: (typeof TABS)[number]) => {
    const active = page === id
    return (
      <button
        key={id}
        type="button"
        onClick={() => onNavigate(id)}
        aria-current={active ? 'page' : undefined}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-14 text-[11px] font-semibold transition-colors ${active ? 'text-gf-green' : 'text-gf-secondary'}`}
      >
        <Icon size={21} strokeWidth={active ? 2.4 : 2} />
        {label}
      </button>
    )
  }

  return (
    <>
      {sheet && (
        <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setSheet(false)} aria-hidden="true" />
      )}
      {sheet && (
        <div role="dialog" aria-label={t('hizli_islem_ekle')} className="fixed z-50 md:hidden inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] card p-4">
          <p className="text-sm font-bold text-center mb-3">{t('hizli_islem_ekle')}</p>
          {/* Android'deki gibi Gider solda, Gelir sağda. */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => add('EXPENSE')}
              className="rounded-2xl border border-gf-red/40 bg-gf-red/10 flex flex-col items-center gap-2 py-5 font-bold text-gf-red active:scale-[0.98] transition-transform"
            >
              <span className="w-11 h-11 rounded-2xl grid place-items-center bg-gf-red/15"><TrendingDown size={22} /></span>
              {t('gider_ekle')}
            </button>
            <button
              type="button"
              onClick={() => add('INCOME')}
              className="rounded-2xl border border-gf-green/40 bg-gf-green/10 flex flex-col items-center gap-2 py-5 font-bold text-gf-green active:scale-[0.98] transition-transform"
            >
              <span className="w-11 h-11 rounded-2xl grid place-items-center bg-gf-green/15"><TrendingUp size={22} /></span>
              {t('gelir_ekle')}
            </button>
          </div>
        </div>
      )}

      <nav
        aria-label={t('web_main_menu')}
        className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-gf-surface/95 backdrop-blur border-t border-gf-divider pb-safe"
      >
        <div className="flex items-stretch px-1">
          {TABS.map(tab)}
          <div className="flex-1 grid place-items-center">
            <button
              type="button"
              onClick={() => setSheet(!sheet)}
              aria-label={sheet ? t('kapat') : t('hizli_islem_ekle')}
              aria-expanded={sheet}
              className={`-mt-6 w-14 h-14 rounded-2xl grid place-items-center shadow-lg shadow-black/40 transition-all ${sheet ? 'bg-gf-card-active text-white rotate-0' : 'bg-gf-green text-gf-on-accent'}`}
            >
              {sheet ? <X size={24} /> : <Plus size={26} strokeWidth={2.6} />}
            </button>
          </div>
          {TABS_RIGHT.map(tab)}
        </div>
      </nav>
    </>
  )
}
