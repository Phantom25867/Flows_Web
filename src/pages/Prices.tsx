import { MapPin, Search, Smartphone, Tags } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../AppContext'
import { t } from '../i18n'
import { CityField, ProductResultRow, useScanCreditsText } from '../components/MarketPrices'
import { Empty } from '../components/ui'
import { useProductSearch } from '../hooks/useMarketPrices'

/**
 * Ürünler: ortak fiyat havuzunda arama (spec EK 2). Sorgu kullanıcının şehrine göre, şehirde sonuç
 * yoksa tüm şehirlerde yapılır; son 30 gün, zincir + ürün başına en yeni fiyat, ucuzdan pahalıya.
 * Fiyat ekleme (fiş, raf etiketi, ses) telefondadır.
 */
export function Prices() {
  const { settings } = useApp()
  const [text, setText] = useState('')
  const [editCity, setEditCity] = useState(false)
  const search = useProductSearch(text, settings.city)
  const credits = useScanCreditsText()

  return (
    <div className="max-w-3xl space-y-4">
      <div className="card p-4 space-y-3">
        <label className="relative block">
          <span className="sr-only">{t('market_prices_search')}</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gf-secondary pointer-events-none" />
          <input
            type="search"
            className="input w-full pl-9"
            placeholder={t('products_search_hint')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            autoFocus
          />
        </label>

        {editCity ? (
          <CityField id="products-city" autoFocus onDone={() => setEditCity(false)} />
        ) : (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-full border border-gf-divider px-3 py-1.5 text-xs font-semibold hover:border-gf-secondary/60"
            onClick={() => setEditCity(true)}
            aria-label={`${t('products_city')}: ${settings.city ?? t('products_city_select')}`}
          >
            <MapPin size={14} className="text-gf-green" aria-hidden="true" />
            {settings.city ?? t('products_city_select')}
          </button>
        )}

        <p className="flex items-start gap-2 text-xs text-gf-secondary">
          <Smartphone size={14} className="shrink-0 mt-0.5" /> {t('web_products_phone_hint')}
        </p>
        {credits && (
          <p className="text-xs text-gf-secondary">
            <span className="font-semibold text-white">{credits.title}</span>
            {credits.detail && <> · {credits.detail}</>}
          </p>
        )}
      </div>

      {search.status === 'idle' ? (
        <div className="card">
          <Empty icon={<Tags size={22} />} title={t('products_title')} text={t('products_start')} />
        </div>
      ) : search.status === 'loading' ? (
        <div className="card p-4 space-y-3" aria-busy="true" aria-label={t('web_loading')}>
          <div className="skeleton h-10" />
          <div className="skeleton h-10" />
          <div className="skeleton h-10" />
        </div>
      ) : search.status === 'error' ? (
        <p className="text-sm text-gf-red bg-gf-red/10 border border-gf-red/30 rounded-lg px-3 py-2">{t('web_prices_load_failed')}</p>
      ) : search.results.length === 0 ? (
        <div className="card">
          <Empty icon={<Tags size={22} />} title={t('products_title')} text={t('products_empty')} />
        </div>
      ) : (
        <section className="card p-4">
          <h2 className="text-xs font-bold text-gf-secondary flex items-center gap-1.5">
            <MapPin size={13} aria-hidden="true" />
            {search.allCities || !settings.city ? t('products_all_cities') : t('products_in_city', settings.city)}
          </h2>
          <ul className="mt-1 divide-y divide-gf-divider">
            {search.results.map((r) => (
              <ProductResultRow key={r.id} report={r} userCity={settings.city} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
