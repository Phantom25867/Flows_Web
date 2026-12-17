import { Search, Smartphone, Tags } from 'lucide-react'
import { useMemo, useState } from 'react'
import { t } from '../i18n'
import { ProductPriceCard, useScanCreditsText } from '../components/MarketPrices'
import { Empty } from '../components/ui'
import { usePriceSearch } from '../hooks/useMarketPrices'
import { searchPrefix } from '../lib/marketPrices'

/**
 * Ortak fiyat listesi: ürün adıyla arama (productKey ön eki), her ürünün zincir fiyatları ucuzdan
 * pahalıya. Arama boşken en son güncellenen fiyatlar gösterilir. Etiket ekleme telefondadır.
 */
export function Prices() {
  const [text, setText] = useState('')
  const prefix = useMemo(() => searchPrefix(text), [text])
  const { products, error } = usePriceSearch(prefix)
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
            placeholder={t('market_prices_search')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
          />
        </label>
        <p className="flex items-start gap-2 text-xs text-gf-secondary">
          <Smartphone size={14} className="shrink-0 mt-0.5" /> {t('web_prices_list_hint')}
        </p>
        {credits && (
          <p className="text-xs text-gf-secondary">
            <span className="font-semibold text-white">{credits.title}</span>
            {credits.detail && <> · {credits.detail}</>}
          </p>
        )}
      </div>

      {!prefix && products !== undefined && products.length > 0 && (
        <h2 className="text-sm font-bold text-gf-secondary px-1">{t('web_prices_recent')}</h2>
      )}

      {products === undefined ? (
        <div className="space-y-3" aria-busy="true" aria-label={t('web_loading')}>
          <div className="skeleton h-28" />
          <div className="skeleton h-28" />
        </div>
      ) : error ? (
        <p className="text-sm text-gf-red bg-gf-red/10 border border-gf-red/30 rounded-lg px-3 py-2">{t('web_prices_load_failed')}</p>
      ) : products.length === 0 ? (
        <div className="card">
          <Empty
            icon={<Tags size={22} />}
            title={prefix ? t('market_prices_search') : t('market_prices_title')}
            text={prefix ? t('web_prices_no_results') : t('web_market_prices_empty_web')}
          />
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {products.map((p) => (
            <ProductPriceCard key={p.productKey} product={p} />
          ))}
        </div>
      )}
    </div>
  )
}
