// Ortak market fiyatları: ana sayfa "Ürünler" kartı ve Ürünler (arama) sayfasında ortak parçalar.
// Fiyatlar herkese açık veridir; "bakiyeleri gizle" bunları maskelemez.
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import basketArt from '../assets/urunler-sepet.svg'
import { t, tp } from '../i18n'
import { formatMoney } from '../lib/format'
import { type PriceReport, chainDisplayName, cityKey, daysAgo } from '../lib/marketPrices'
import { cleanCity } from '../lib/model'
import { saveSettings } from '../lib/repo'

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

/**
 * Ana sayfa "Ürünler" kartı (Android/iOS ile aynı MARKET_PRICES kartı; adı spec EK 2 ile değişti).
 * Sepet resmi kartı kaplar (sağa hizalı); üstünde soldan sağa siyah %62 → %0 karartma (genişliğin
 * %65'ine kadar), yazılar beyaz; tema ne olursa olsun aynı görünür.
 * Özellik henüz etkin değil (Android b7951e9, iOS #21): kart %45 opaklıkla çizilir, ortasında "Yakında"
 * yazar ve tıklanınca bir şey açılmaz.
 */
export function MarketPricesCard() {
  return (
    <section
      className="card relative overflow-hidden min-h-44 p-5 text-[#fff] grid place-items-center"
      role="img"
      aria-label={`${t('products_title')}, ${t('products_coming_soon')}`}
    >
      <div aria-hidden="true" className="absolute inset-0 opacity-45 pointer-events-none select-none">
        <img
          src={basketArt}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover object-right"
        />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.62)_0%,rgba(0,0,0,0)_65%)]" />
        <div className="relative flex flex-col gap-3 w-[60%] min-w-56 max-w-sm p-5 [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">
          <h3 className="text-lg font-bold">{t('products_title')}</h3>
          <div className="flex items-center gap-2 rounded-xl border border-[#fff]/30 bg-black/45 px-3 py-2.5 text-sm text-[#fff]/90 [text-shadow:none]">
            <Search size={16} className="shrink-0" />
            <span className="truncate">{t('products_search_hint')}</span>
          </div>
        </div>
      </div>
      <span
        aria-hidden="true"
        className="relative rounded-full border border-gf-divider bg-gf-card px-3.5 py-1.5 text-sm font-bold text-white shadow-lg"
      >
        {t('products_coming_soon')}
      </span>
    </section>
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
