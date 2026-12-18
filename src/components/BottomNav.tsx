import { LayoutDashboard, ListOrdered, Menu, Minus, Plus, WalletCards, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../i18n'
import type { TxType } from '../lib/model'
import type { Page } from './Sidebar'

interface Props {
  page: Page
  onNavigate: (p: Page) => void
  onOpenMenu: () => void
  onAdd: (type: Extract<TxType, 'INCOME' | 'EXPENSE'>) => void
}

const TABS: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: t('genel_bakis'), icon: LayoutDashboard },
  { id: 'transactions', label: t('islemler'), icon: ListOrdered },
]
const TABS_RIGHT: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [{ id: 'budget', label: t('butce'), icon: WalletCards }]

/**
 * Telefon için alt menü: en sık kullanılan sayfalar başparmakla erişilecek yerde,
 * ortada işlem ekleme butonu. Diğer sayfalar "Menü"deki çekmecede.
 */
export function BottomNav({ page, onNavigate, onOpenMenu, onAdd }: Props) {
  const [sheet, setSheet] = useState(false)

  useEffect(() => {
    if (!sheet) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheet])

  // Alt menüde olmayan bir sayfadaysak "Menü" sekmesi seçili görünür.
  const inMenu = ![...TABS, ...TABS_RIGHT].some((t) => t.id === page)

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
        <div role="dialog" aria-label={t('hizli_islem_ekle')} className="fixed z-50 md:hidden inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => add('INCOME')}
            className="card flex flex-col items-center gap-2 py-5 font-bold text-gf-green border-gf-green/40 active:scale-[0.98] transition-transform"
          >
            <span className="w-11 h-11 rounded-2xl grid place-items-center bg-gf-green/15"><Plus size={22} /></span>
            {t('gelir_ekle')}
          </button>
          <button
            type="button"
            onClick={() => add('EXPENSE')}
            className="card flex flex-col items-center gap-2 py-5 font-bold text-gf-red border-gf-red/40 active:scale-[0.98] transition-transform"
          >
            <span className="w-11 h-11 rounded-2xl grid place-items-center bg-gf-red/15"><Minus size={22} /></span>
            {t('gider_ekle')}
          </button>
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
          <button
            type="button"
            onClick={onOpenMenu}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-14 text-[11px] font-semibold ${inMenu ? 'text-gf-green' : 'text-gf-secondary'}`}
          >
            <Menu size={21} />
            {t('web_menu')}
          </button>
        </div>
      </nav>
    </>
  )
}
