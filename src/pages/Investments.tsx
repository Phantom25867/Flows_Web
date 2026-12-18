import { Bitcoin, Coins, LineChart, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { Modal } from '../components/Modal'
import { t, tp, uiLocale } from '../i18n'
import { accountName, withDefaultAccount } from '../lib/accounts'
import { CURRENCIES, convert } from '../lib/currency'
import { formatDate, fromDateInput, parseAmount, toDateInput } from '../lib/format'
import {
  type MetalProduct,
  type Position,
  type Quote,
  type SearchResult,
  fetchQuotes,
  metalById,
  metalsForCountry,
  positionOf,
  priceKey,
  quoteFor,
  searchCrypto,
  searchStocks,
} from '../lib/investments'
import { type Asset, type AssetKind, type AssetTrade, type TradeSide, newId } from '../lib/model'
import { deleteAsset, deleteTrade, saveAsset, saveTrade } from '../lib/repo'

const KIND_COLOR: Record<AssetKind, string> = { GOLD: '#E0B33A', SILVER: '#A8B3BD', STOCK: '#38BDF8', CRYPTO: '#F7931A' }
const KindIcon = ({ kind, size = 18 }: { kind: AssetKind; size?: number }) =>
  kind === 'CRYPTO' ? <Bitcoin size={size} /> : kind === 'STOCK' ? <LineChart size={size} /> : <Coins size={size} />

/** Altın ürünlerinin adı arayüz dilinde; hisse ve kriptoda kaynaktan gelen ad (Android displayName). */
export function assetName(a: Pick<Asset, 'symbol' | 'name'>): string {
  const p = metalById(a.symbol)
  return p ? t(p.nameKey) : a.name || a.symbol
}

function subtitle(a: Asset): string {
  if (a.source === 'YAHOO') return a.symbol
  if (a.source === 'COINGECKO') return t('inv_kind_crypto')
  return a.kind === 'SILVER' ? t('inv_kind_silver') : t('inv_kind_gold')
}

function quantityText(q: number, unit: string, locale: string): string {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(Number.isFinite(q) ? q : 0)
  if (unit === 'GRAM') return `${n} ${t('inv_unit_gram')}`
  if (unit === 'OUNCE') return `${n} ${t('inv_unit_ounce')}`
  if (unit === 'COIN') return n
  return `${n} ${t('inv_unit_piece')}`
}

interface Holding {
  asset: Asset
  trades: AssetTrade[]
  position: Position
  unitPrice: number | null
  quote?: Quote
  valueMain: number | null
  profitMain: number | null
}

export function Investments() {
  const { uid, assets, trades, settings, rates, money } = useApp()
  const main = settings.mainCurrency
  const [quotes, setQuotes] = useState<Map<string, Quote>>(new Map())
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  const [trading, setTrading] = useState<{ asset: Asset; side: TradeSide; isNew: boolean } | null>(null)

  // Fiyatlar yalnızca varlık listesi ya da birimi değişince yenilenir (her eşitlemede değil).
  const assetsRef = useRef(assets)
  assetsRef.current = assets
  const assetKey = assets.map((a) => `${a.id}:${a.currencyCode}`).join('|')
  const refresh = useCallback(async () => {
    const list = assetsRef.current
    if (!list.length) return
    setRefreshing(true)
    const r = await fetchQuotes(list, main)
    setQuotes(r.quotes)
    setFailed(r.failed)
    setUpdatedAt(Date.now())
    setRefreshing(false)
  }, [main])
  useEffect(() => {
    void refresh()
  }, [refresh, assetKey])

  const holdings: Holding[] = useMemo(
    () =>
      assets.map((asset) => {
        const own = trades.filter((x) => x.assetId === asset.id)
        const position = positionOf(own)
        const quote = asset.currencyCode ? quoteFor(quotes, asset, asset.currencyCode) : undefined
        const raw = quote ? quote.price * priceKey(asset).factor : null
        const unitPrice = raw === null || !quote ? null : convert(raw, quote.currency, asset.currencyCode, rates)
        const valueMain = unitPrice === null ? null : convert(position.quantity * unitPrice, asset.currencyCode, main, rates)
        const profitMain = unitPrice === null ? null : convert(position.quantity * (unitPrice - position.averageCost), asset.currencyCode, main, rates)
        return { asset, trades: own, position, unitPrice, quote, valueMain, profitMain }
      }),
    [assets, trades, quotes, rates, main],
  )
  const open = holdings.filter((h) => h.position.quantity > 0)
  const closed = holdings.filter((h) => h.position.quantity <= 0)
  // Fiyatı alınamayan varlık maliyetiyle sayılır ve toplam "tahmini" işaretlenir (Android summarize).
  let total = 0
  let profit = 0
  let approximate = false
  for (const h of open) {
    if (h.valueMain === null || h.profitMain === null) {
      approximate = true
      total += convert(h.position.quantity * h.position.averageCost, h.asset.currencyCode, main, rates) ?? 0
    } else {
      total += h.valueMain
      profit += h.profitMain
    }
  }
  const selected = holdings.find((h) => h.asset.id === detail)

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <div className="text-xs font-semibold text-gf-secondary">{t('inv_total')}</div>
            <div className="text-3xl font-extrabold mt-1">{money(total)}</div>
            <div className={`text-sm font-semibold mt-1 ${profit > 0.004 ? 'text-gf-green' : profit < -0.004 ? 'text-gf-red' : 'text-gf-secondary'}`}>
              {t('inv_profit')}: {profit > 0.004 ? '+' : profit < -0.004 ? '−' : ''}{money(Math.abs(profit))}
              {approximate && <span className="text-gf-orange font-normal"> · {t('inv_approx')}</span>}
            </div>
            <div className="text-xs text-gf-secondary mt-1">{tp('inv_count', open.length, open.length)}</div>
          </div>
          <button type="button" className="btn-ghost flex items-center gap-1.5" onClick={() => void refresh()} disabled={refreshing || !assets.length} title={t('inv_refresh')}>
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> <span className="hidden sm:inline">{t('inv_refresh')}</span>
          </button>
          <button type="button" className="btn-primary flex items-center gap-1.5" onClick={() => setAdding(true)}>
            <Plus size={16} /> {t('inv_add')}
          </button>
        </div>
        {updatedAt && <p className="text-xs text-gf-secondary mt-3">{t('inv_updated', new Date(updatedAt).toLocaleTimeString())}</p>}
        {failed && <p className="text-xs text-gf-orange mt-1">{t('web_price_web_hint')}</p>}
      </section>

      {!assets.length && <p className="card p-6 text-sm text-gf-secondary text-center">{t('inv_empty')}</p>}

      {open.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {open.map((h) => (
            <HoldingRow key={h.asset.id} h={h} onOpen={() => setDetail(h.asset.id)} />
          ))}
        </div>
      )}
      {closed.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-gf-secondary">{t('inv_closed_section')}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {closed.map((h) => (
              <HoldingRow key={h.asset.id} h={h} onOpen={() => setDetail(h.asset.id)} />
            ))}
          </div>
        </section>
      )}
      <p className="text-xs text-gf-secondary">{t('inv_sources')}</p>

      {adding && (
        <AddAssetDialog
          onClose={() => setAdding(false)}
          onPick={(asset) => {
            setAdding(false)
            setTrading({ asset, side: 'BUY', isNew: true })
          }}
        />
      )}
      {selected && !trading && (
        <AssetDetail
          h={selected}
          onClose={() => setDetail(null)}
          onTrade={(side) => setTrading({ asset: selected.asset, side, isNew: false })}
          onDeleteTrade={(id) => void deleteTrade(uid, id)}
          onDeleteAsset={() => {
            void deleteAsset(uid, selected.asset.id, selected.trades.map((x) => x.id))
            setDetail(null)
          }}
        />
      )}
      {trading && (
        <TradeDialog
          asset={trading.asset}
          side={trading.side}
          available={trading.isNew ? 0 : positionOf(trades.filter((x) => x.assetId === trading.asset.id)).quantity}
          quote={trading.asset.currencyCode ? quoteFor(quotes, trading.asset, trading.asset.currencyCode) : undefined}
          onClose={() => setTrading(null)}
          onSave={(asset, trade) => {
            void saveAsset(uid, asset)
            void saveTrade(uid, trade)
            setTrading(null)
            if (trading.isNew) setDetail(asset.id)
          }}
        />
      )}
    </div>
  )
}

function HoldingRow({ h, onOpen }: { h: Holding; onOpen: () => void }) {
  const { money } = useApp()
  const color = KIND_COLOR[h.asset.kind]
  const pct = h.unitPrice !== null && h.position.averageCost > 0 ? ((h.unitPrice - h.position.averageCost) / h.position.averageCost) * 100 : null
  return (
    <button type="button" onClick={onOpen} className="card p-4 flex items-center gap-3 text-left hover:bg-gf-card-hover">
      <span className="w-10 h-10 rounded-full grid place-items-center shrink-0" style={{ background: `${color}26`, color }}>
        <KindIcon kind={h.asset.kind} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold truncate">{assetName(h.asset)}</span>
        <span className="block text-xs text-gf-secondary truncate">
          {subtitle(h.asset)} · {quantityText(h.position.quantity, h.asset.unit, uiLocale())}
        </span>
      </span>
      <span className="text-right">
        <span className="block font-bold">{h.valueMain !== null ? money(h.valueMain) : '—'}</span>
        {pct !== null && h.position.quantity > 0 && (
          <span className={`block text-xs font-semibold ${pct > 0.004 ? 'text-gf-green' : pct < -0.004 ? 'text-gf-red' : 'text-gf-secondary'}`}>
            {pct > 0 ? '+' : pct < 0 ? '−' : ''}
            {Math.abs(pct).toFixed(2)}%
          </span>
        )}
      </span>
    </button>
  )
}

function AssetDetail({ h, onClose, onTrade, onDeleteTrade, onDeleteAsset }: {
  h: Holding
  onClose: () => void
  onTrade: (side: TradeSide) => void
  onDeleteTrade: (id: string) => void
  onDeleteAsset: () => void
}) {
  const { money } = useApp()
  const [confirm, setConfirm] = useState(false)
  const cur = h.asset.currencyCode
  // Kripto gibi küçük birim fiyatlarında daha çok ondalık gösterilir (Android formatMoneyCode precise).
  const fmt = (v: number) =>
    !cur ? String(v) : Math.abs(v) > 0 && Math.abs(v) < 1 ? `${new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 8 }).format(v)} ${cur}` : money(v, cur)
  return (
    <Modal
      title={assetName(h.asset)}
      onClose={onClose}
      onSubmit={(e) => e.preventDefault()}
      footer={
        <>
          {confirm ? (
            <button type="button" onClick={onDeleteAsset} className="btn-ghost text-gf-red border-gf-red/40">{t('web_confirm_delete')}</button>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="btn-ghost text-gf-red flex items-center gap-1.5"><Trash2 size={16} /> {t('inv_delete_asset')}</button>
          )}
          <div className="flex-1" />
          {h.position.quantity > 0 && <button type="button" className="btn-ghost" onClick={() => onTrade('SELL')}>{t('inv_sell')}</button>}
          <button type="button" className="btn-primary" onClick={() => onTrade('BUY')}>{t('inv_buy')}</button>
        </>
      }
    >
      {confirm && <p className="text-sm text-gf-red">{t('inv_delete_asset_confirm', assetName(h.asset))}</p>}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <Fact label={t('inv_quantity')} value={quantityText(h.position.quantity, h.asset.unit, uiLocale())} />
        <Fact label={t('inv_avg_cost')} value={fmt(h.position.averageCost)} />
        <Fact label={t('inv_value')} value={h.unitPrice !== null ? fmt(h.position.quantity * h.unitPrice) : '—'} />
        <Fact label={t('inv_realized')} value={fmt(h.position.realizedProfit)} />
      </div>
      {h.unitPrice !== null && <p className="text-xs text-gf-secondary">{t('inv_current_price', fmt(h.unitPrice))}</p>}
      <div>
        <h4 className="text-sm font-bold mb-2">{t('inv_trades')}</h4>
        <ul className="divide-y divide-gf-divider">
          {h.trades.map((tr) => (
            <li key={tr.id} className="py-2 flex items-center gap-2 text-sm">
              <span className={`text-xs font-bold w-14 ${tr.side === 'BUY' ? 'text-gf-green' : 'text-gf-red'}`}>{tr.side === 'BUY' ? t('inv_trade_buy') : t('inv_trade_sell')}</span>
              <span className="flex-1 min-w-0">
                <span className="block">{quantityText(tr.quantity, h.asset.unit, uiLocale())} × {fmt(tr.unitPrice)}</span>
                <span className="block text-xs text-gf-secondary truncate">{formatDate(tr.timestamp)}{tr.note && ` · ${tr.note}`}</span>
              </span>
              <button type="button" onClick={() => onDeleteTrade(tr.id)} aria-label={t('sil')} className="p-1.5 rounded-lg text-gf-secondary hover:text-gf-red">
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl bg-gf-bg border border-gf-divider p-3">
    <div className="text-xs text-gf-secondary">{label}</div>
    <div className="font-semibold mt-0.5">{value}</div>
  </div>
)

function TradeDialog({ asset, side, available, quote, onClose, onSave }: {
  asset: Asset
  side: TradeSide
  available: number
  quote?: Quote
  onClose: () => void
  onSave: (asset: Asset, trade: AssetTrade) => void
}) {
  const { accounts, settings, rates, money } = useApp()
  const locale = settings.country
  const [currency, setCurrency] = useState(asset.currencyCode || quote?.currency || settings.mainCurrency)
  const suggested = quote ? (side === 'BUY' ? (quote.ask ?? quote.price) : quote.price) * priceKey(asset).factor : null
  const suggestedIn = suggested !== null && quote ? convert(suggested, quote.currency, currency, rates) : null
  const [qty, setQty] = useState('')
  const [price, setPrice] = useState(
    suggestedIn ? new Intl.NumberFormat(locale, { useGrouping: true, maximumFractionDigits: suggestedIn >= 1 ? 2 : 8 }).format(suggestedIn) : '',
  )
  const [timestamp, setTimestamp] = useState(Date.now())
  const [note, setNote] = useState('')
  const all = withDefaultAccount(accounts, settings.mainCurrency).filter((a) => !a.isArchived)
  const [link, setLink] = useState(false)
  const [accountId, setAccountId] = useState(all[0]?.id ?? 'default')
  const q = parseAmount(qty, locale)
  const p = parseAmount(price, locale)
  const totalAmount = q > 0 && p >= 0 ? q * p : null
  const account = all.find((a) => a.id === accountId)
  const cash = link && totalAmount !== null && account ? convert(totalAmount, currency, account.currencyCode, rates) : null
  const tooMuch = side === 'SELL' && q > available + 1e-9
  const canSave = q > 0 && p > 0 && !tooMuch && (!link || cash !== null)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    onSave(
      { ...asset, currencyCode: currency },
      {
        id: newId('trd_'),
        assetId: asset.id,
        side,
        quantity: side === 'SELL' ? Math.min(q, available) : q,
        unitPrice: p,
        timestamp,
        accountId: link && account ? account.id : null,
        cashAmount: link && cash !== null ? Math.round(cash * 100) / 100 : null,
        note: note.trim(),
      },
    )
  }

  return (
    <Modal
      title={t(side === 'BUY' ? 'inv_buy_title' : 'inv_sell_title', assetName(asset))}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <div className="flex-1" />
          <button type="button" className="btn-ghost" onClick={onClose}>{t('vazgec')}</button>
          <button type="submit" className="btn-primary" disabled={!canSave}>{t('kaydet')}</button>
        </>
      }
    >
      {side === 'SELL' && <p className="text-xs text-gf-secondary">{t('inv_available', quantityText(available, asset.unit, uiLocale()))}</p>}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="inv-qty">{t('inv_quantity')}</label>
          <input id="inv-qty" className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="inv-price">{t('inv_unit_price')}</label>
          <input id="inv-price" className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
      </div>
      {tooMuch && <p className="text-xs text-gf-red">{t('inv_sell_too_much')}</p>}
      {!quote && <p className="text-xs text-gf-secondary">{t('inv_price_unavailable')}</p>}
      {!asset.currencyCode && (
        <div>
          <label className="label" htmlFor="inv-cur">{t('acc_currency')}</label>
          <select id="inv-cur" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.code}</option>
            ))}
          </select>
        </div>
      )}
      {totalAmount !== null && <p className="text-sm font-semibold">{t('inv_total_amount', money(totalAmount, currency))}</p>}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="inv-date">{t('tarih')}</label>
          <input id="inv-date" type="date" className="input" value={toDateInput(timestamp)} onChange={(e) => e.target.value && setTimestamp(fromDateInput(e.target.value, timestamp))} />
        </div>
        <div>
          <label className="label" htmlFor="inv-note">{t('transfer_note')}</label>
          <input id="inv-note" className="input" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="accent-[#10B981] w-4 h-4 mt-0.5" checked={link} onChange={(e) => setLink(e.target.checked)} />
        <span>
          {t('inv_link_account')}
          <span className="block text-xs text-gf-secondary">{t('inv_link_account_hint')}</span>
        </span>
      </label>
      {link && (
        <div>
          <label className="label" htmlFor="inv-acc">{t('hesap')}</label>
          <select id="inv-acc" className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {all.map((a) => (
              <option key={a.id} value={a.id}>{accountName(a, t('acc_default_name'))} ({a.currencyCode})</option>
            ))}
          </select>
          {totalAmount !== null && account && (cash !== null ? (
            <p className="text-xs text-gf-secondary mt-1">{t(side === 'BUY' ? 'inv_cash_out' : 'inv_cash_in', money(cash, account.currencyCode))}</p>
          ) : (
            <p className="text-xs text-gf-orange mt-1">{t('inv_no_rate')}</p>
          ))}
        </div>
      )}
    </Modal>
  )
}

type Tab = 'metals' | 'stocks' | 'crypto'

function AddAssetDialog({ onClose, onPick }: { onClose: () => void; onPick: (asset: Asset) => void }) {
  const { settings, assets } = useApp()
  const [tab, setTab] = useState<Tab>('metals')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [failed, setFailed] = useState(false)
  const main = settings.mainCurrency
  const sortOrder = Math.max(-1, ...assets.map((a) => a.sortOrder)) + 1

  useEffect(() => {
    setResults([])
    setFailed(false)
    if (tab === 'metals' || query.trim().length < 2) return
    let cancelled = false
    const timer = setTimeout(() => {
      setSearching(true)
      ;(tab === 'crypto' ? searchCrypto(query) : searchStocks(query))
        .then((r) => !cancelled && setResults(r))
        .catch(() => !cancelled && setFailed(true))
        .finally(() => !cancelled && setSearching(false))
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [tab, query])

  const base = { id: newId('ast_'), name: '', sortOrder, createdAt: Date.now() }
  const pickMetal = (p: MetalProduct) =>
    // Aynı ürün zaten varsa yeni varlık açmadan ona alım eklenir.
    onPick(assets.find((a) => a.symbol === p.id) ?? { ...base, kind: p.kind, source: p.source, symbol: p.id, unit: p.unit, currencyCode: p.source === 'ALTINKAYNAK' ? 'TRY' : main })
  const pickResult = (r: SearchResult) => {
    const isStock = tab === 'stocks'
    const existing = assets.find((a) => a.symbol === r.symbol && a.source === (isStock ? 'YAHOO' : 'COINGECKO'))
    // Hissenin birimi ilk fiyatla öğrenilir; web'de fiyat alınamazsa alım penceresinde seçilir.
    onPick(existing ?? { ...base, kind: isStock ? 'STOCK' : 'CRYPTO', source: isStock ? 'YAHOO' : 'COINGECKO', symbol: r.symbol, name: r.name, unit: isStock ? 'SHARE' : 'COIN', currencyCode: isStock ? '' : main })
  }
  const manual = query.trim().toUpperCase().replace(/\s+/g, '')

  return (
    <Modal title={t('inv_add')} onClose={onClose} onSubmit={(e) => e.preventDefault()} footer={<><div className="flex-1" /><button type="button" className="btn-ghost" onClick={onClose}>{t('vazgec')}</button></>}>
      <div className="grid grid-cols-3 bg-gf-bg p-1 rounded-xl border border-gf-divider">
        {(['metals', 'stocks', 'crypto'] as const).map((k) => (
          <button key={k} type="button" onClick={() => { setTab(k); setQuery('') }} className={`py-1.5 text-xs sm:text-sm font-semibold rounded-lg ${tab === k ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white'}`}>
            {k === 'metals' ? t('inv_tab_metals') : k === 'stocks' ? t('inv_tab_stocks') : t('inv_tab_crypto')}
          </button>
        ))}
      </div>
      {tab === 'metals' ? (
        <ul className="divide-y divide-gf-divider">
          {metalsForCountry(settings.country).map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => pickMetal(p)} className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-gf-card-hover rounded-lg px-1">
                <span className="w-8 h-8 rounded-full grid place-items-center" style={{ background: `${KIND_COLOR[p.kind]}26`, color: KIND_COLOR[p.kind] }}><Coins size={16} /></span>
                <span className="flex-1 font-semibold text-sm">{t(p.nameKey)}</span>
                <span className="text-xs text-gf-secondary">{p.kind === 'SILVER' ? t('inv_kind_silver') : t('inv_kind_gold')}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gf-secondary" />
            <input className="input pl-9" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === 'crypto' ? t('inv_search_crypto_hint') : t('inv_search_stock_hint')} />
          </div>
          {searching && <div className="skeleton h-10" />}
          {failed && <p className="text-xs text-gf-orange">{tab === 'stocks' ? t('web_stock_search_blocked') : t('inv_search_failed')}</p>}
          {tab === 'stocks' && failed && manual.length >= 1 && (
            <button type="button" className="btn-ghost w-full" onClick={() => pickResult({ symbol: manual, name: manual, exchange: '' })}>{t('web_use_symbol', manual)}</button>
          )}
          {!searching && !failed && query.trim().length >= 2 && results.length === 0 && <p className="text-xs text-gf-secondary">{t('inv_no_results')}</p>}
          <ul className="divide-y divide-gf-divider">
            {results.map((r) => (
              <li key={r.symbol}>
                <button type="button" onClick={() => pickResult(r)} className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-gf-card-hover rounded-lg px-1">
                  <KindIcon kind={tab === 'crypto' ? 'CRYPTO' : 'STOCK'} size={16} />
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-sm truncate">{r.name}</span>
                    <span className="block text-xs text-gf-secondary">{tab === 'stocks' ? `${r.symbol} · ${r.exchange}` : r.exchange}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  )
}
