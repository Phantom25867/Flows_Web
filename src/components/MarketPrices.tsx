// Ortak market fiyatları: ana sayfa kartı ve fiyat listesinde ortak parçalar.
// Fiyatlar herkese açık veridir; "bakiyeleri gizle" bunları maskelemez.
import { Tags } from 'lucide-react'
import { useApp } from '../AppContext'
import { t, tp } from '../i18n'
import { useMyRecentPrices, useScanCredits } from '../hooks/useMarketPrices'
import { formatMoney } from '../lib/format'
import { type PriceEntry, type ProductPrices, chainDisplayName, daysAgo, scanAllowance } from '../lib/marketPrices'
import { CardChevron, TapCard } from './ui'

/** Zincirin görünen adı; bilinmeyen market adı yoksa "Diğer market". */
export const chainLabel = (e: Pick<PriceEntry, 'chain' | 'storeName'>) => chainDisplayName(e.chain, e.storeName) ?? t('label_store_other')

/** "Bugün" ya da "3 gün önce". */
export function priceAge(observedAt: number, now = Date.now()): string {
  const days = daysAgo(observedAt, now)
  return days === 0 ? t('market_prices_today') : tp('market_prices_days_ago', days, days)
}

/** Fiyat, ülkenin sayı biçimi ve fiyatın kendi para birimiyle (binlik ayraç, para biriminin ondalığı). */
export function usePriceText() {
  const { settings } = useApp()
  return (e: Pick<PriceEntry, 'price' | 'currency'>) => formatMoney(e.price, e.currency, settings.country)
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
 * Ana sayfa kartı (Android/iOS "Market fiyatları" kartı): kalan tarama hakkı ve kullanıcının son
 * paylaştığı en çok 3 ürünün en ucuz zinciri. Web'de etiket eklenmez; boşken telefonu ve listeyi gösterir.
 */
export function MarketPricesCard({ onOpen }: { onOpen: () => void }) {
  const { uid } = useApp()
  const credits = useScanCreditsText()
  const { products } = useMyRecentPrices(uid)
  const priceText = usePriceText()

  return (
    <TapCard label={t('web_open', t('market_prices_title'))} onOpen={onOpen} className="p-5">
      <div className="flex items-center justify-between mb-1">
        <h3 className="font-bold flex items-center gap-2"><Tags size={17} className="text-gf-green" /> {t('market_prices_title')}</h3>
        <CardChevron text={t('market_prices_open_list')} />
      </div>
      {credits && (
        <p className="text-xs text-gf-secondary mb-3">
          <span className="font-semibold text-white">{credits.title}</span>
          {credits.detail && <> · {credits.detail}</>}
        </p>
      )}
      {products === undefined ? (
        <div className="skeleton h-14" aria-busy="true" />
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gf-divider p-4 text-center">
          <p className="text-sm text-gf-secondary">{t('web_market_prices_empty_web')}</p>
          <button type="button" className="relative z-10 btn-ghost text-gf-green mt-2" onClick={onOpen}>
            {t('market_prices_open_list')}
          </button>
        </div>
      ) : (
        <ul className="grid sm:grid-cols-3 gap-2.5">
          {products.map((p) => (
            <CheapestTile key={p.productKey} product={p} priceText={priceText} />
          ))}
        </ul>
      )}
    </TapCard>
  )
}

function CheapestTile({ product, priceText }: { product: ProductPrices; priceText: (e: PriceEntry) => string }) {
  const best = product.prices[0]!
  return (
    <li className="rounded-xl bg-gf-bg/60 border border-gf-divider p-3 min-w-0">
      <span className="block text-sm font-semibold truncate" title={product.productName}>{product.productName}</span>
      <span className="block text-lg font-bold text-gf-green mt-0.5">{priceText(best)}</span>
      <span className="block text-xs text-gf-secondary truncate">{t('market_prices_cheapest', chainLabel(best))}</span>
      <span className="block text-[11px] text-gf-secondary/80">{priceAge(best.observedAt)}</span>
    </li>
  )
}

/** Fiyat listesinde bir ürün: zincir fiyatları ucuzdan pahalıya, en ucuzu vurgulu. */
export function ProductPriceCard({ product }: { product: ProductPrices }) {
  const priceText = usePriceText()
  const now = Date.now()
  return (
    <section className="card p-4">
      <h3 className="font-bold truncate" title={product.productName}>{product.productName}</h3>
      <ul className="mt-2 divide-y divide-gf-divider">
        {product.prices.map((e, i) => (
          <li key={e.key} className="flex items-center gap-3 py-2 text-sm">
            <span className={`flex-1 min-w-0 truncate ${i === 0 ? 'font-semibold' : ''}`}>{chainLabel(e)}</span>
            <span className="text-xs text-gf-secondary shrink-0">{priceAge(e.observedAt, now)}</span>
            <span className={`shrink-0 font-bold tabular-nums ${i === 0 ? 'text-gf-green' : ''}`}>{priceText(e)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
