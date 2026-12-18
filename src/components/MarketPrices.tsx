// Ortak market fiyatları: ana sayfa "Ürünler" kartı ve Ürünler (arama) sayfasında ortak parçalar.
// Fiyatlar herkese açık veridir; "bakiyeleri gizle" bunları maskelemez.
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import basketArt from '../assets/urunler-sepet.svg'
import { t, tp } from '../i18n'
import { useScanCredits } from '../hooks/useMarketPrices'
import { formatMoney } from '../lib/format'
import { type PriceReport, chainDisplayName, cityKey, daysAgo, scanAllowance } from '../lib/marketPrices'
import { cleanCity } from '../lib/model'
import { saveSettings } from '../lib/repo'
import { TapCard } from './ui'

/** Zincirin görünen adı; bilinmeyen market adı yoksa "Diğer market". */
export const chainLabel = (e: Pick<PriceReport, 'chain' | 'storeName'>) => chainDisplayName(e.chain, e.storeName) ?? t('label_store_other')

/** "Bugün" ya da "3 gün önce". */
export function priceAge(observedAt: number, now = Date.now()): string {
  const days = daysAgo(observedAt, now)
  return days === 0 ? t('market_prices_today') : tp('market_prices_days_ago', days, days)
}

/** Fiyat, ülkenin sayı biçimi ve fiyatın kendi para birimiyle (binlik ayraç, para biriminin ondalığı). */
export function usePriceText() {
  const { settings } = useApp()
  return (e: Pick<PriceReport, 'price' | 'currency'>) => formatMoney(e.price, e.currency, settings.country)
}

/** Kalan fiş tarama hakkı: "Kalan tarama hakkı: 10" + "Bu ay 7 ücretsiz + 3 kazanılmış". Yüklenirken null. */
export function useScanCreditsText(): { title: string; detail: string | null } | null {
  const { uid } = useApp()
  const state = useScanCredits(uid)
  if (state === undefined) return null
  const a = scanAllowance(state, Date.now())
  return a.unlimited
    ? { title: t('scan_credits_unlimited'), detail: null }
    : { title: t('scan_credits_left', a.total), detail: t('scan_credits_detail', a.free, a.earned) }
}

/**
 * Ana sayfa "Ürünler" kartı (Android/iOS ile aynı MARKET_PRICES kartı; adı spec EK 2 ile değişti).
 * Sepet resmi kartı kaplar (sağa hizalı); üstünde soldan sağa siyah %62 → %0 karartma (genişliğin
 * %65'ine kadar), yazılar beyaz; tema ne olursa olsun aynı görünür. Arama kutusu yalnız görünümdür:
 * kartın tamamı Ürünler sayfasını açar, odak oradaki aramadadır.
 */
export function MarketPricesCard({ onOpen }: { onOpen: () => void }) {
  const credits = useScanCreditsText()
  return (
    <TapCard label={t('web_open', t('products_title'))} onOpen={onOpen} className="overflow-hidden min-h-44 p-5 text-[#fff]">
      <img
        src={basketArt}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-right pointer-events-none select-none"
      />
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none bg-[linear-gradient(to_right,rgba(0,0,0,0.62)_0%,rgba(0,0,0,0)_65%)]" />
      <div className="relative flex flex-col gap-3 w-[60%] min-w-56 max-w-sm [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">
        <h3 className="text-lg font-bold">{t('products_title')}</h3>
        <div className="flex items-center gap-2 rounded-xl border border-[#fff]/30 bg-black/45 px-3 py-2.5 text-sm text-[#fff]/90 backdrop-blur-sm [text-shadow:none]">
          <Search size={16} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{t('products_search_hint')}</span>
        </div>
        {credits?.detail && <p className="text-xs font-semibold text-[#fff]">{credits.detail}</p>}
      </div>
    </TapCard>
  )
}

/**
 * Şehir ayarı (settings/preferences.city): ürün aramasını bu şehre göre süzer; boşsa tüm şehirler.
 * Odak çıkınca ya da Enter'da kaydedilir.
 */
export function CityField({ id = 'city', autoFocus = false, onDone }: { id?: string; autoFocus?: boolean; onDone?: () => void }) {
  const { uid, settings } = useApp()
  const [value, setValue] = useState(settings.city ?? '')
  // Başka cihazdan değişirse alan da güncellenir.
  useEffect(() => setValue(settings.city ?? ''), [settings.city])
  const commit = () => {
    const city = cleanCity(value)
    if (city !== settings.city) void saveSettings(uid, { city })
    setValue(city ?? '')
    onDone?.()
  }
  return (
    <div>
      <label className="label" htmlFor={id}>{t('products_city')}</label>
      <input
        id={id}
        className="input w-full"
        value={value}
        maxLength={40}
        autoComplete="address-level2"
        placeholder={t('products_city_select')}
        autoFocus={autoFocus}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      <p className="text-xs text-gf-secondary mt-1">{t('products_city_hint')}</p>
    </div>
  )
}

/** Arama sonucu satırı: ürün adı; market · tarih · (kullanıcınınkinden farklıysa) şehir; fiyat. */
export function ProductResultRow({ report, userCity }: { report: PriceReport; userCity: string | null }) {
  const priceText = usePriceText()
  const otherCity = report.city && cityKey(report.city) !== cityKey(userCity) ? report.city : null
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold truncate" title={report.productName}>{report.productName}</div>
        <div className="text-xs text-gf-secondary truncate">
          {chainLabel(report)} · {priceAge(report.observedAt)}
          {otherCity && <> · {t('products_in_city', otherCity)}</>}
        </div>
      </div>
      <span className="shrink-0 font-bold tabular-nums">{priceText(report)}</span>
    </li>
  )
}
