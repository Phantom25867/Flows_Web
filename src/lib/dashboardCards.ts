// Genel Bakış kartlarının görünürlüğü (Android: Ana Ekran Kartlarını Yönet). Cihaza özeldir.
// Kimlikler Android DashboardCardType ile aynıdır; web'e özgü kart yalnızca "suggestion".

export const DASHBOARD_CARDS = [
  { id: 'suggestion', title: 'web_card_suggestion', description: 'web_card_suggestion_desc' },
  { id: 'limits', title: 'kategori_limitleri', description: 'market_yakit_ve_fatura' },
  { id: 'family', title: 'fam_title', description: 'fam_card_desc' },
  { id: 'market_prices', title: 'products_title', description: 'products_start' },
  { id: 'payments', title: 'odemeler', description: 'yaklasan_faturalar_ve_sabit' },
  { id: 'savings', title: 'birikim', description: 'hedeflenen_birikim_ve_kumbara' },
] as const

export type DashboardCardId = (typeof DASHBOARD_CARDS)[number]['id']

const KEY = 'flows_dashboard_hidden'

export function hiddenDashboardCards(): Set<DashboardCardId> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((x): x is DashboardCardId => DASHBOARD_CARDS.some((c) => c.id === x)) : [])
  } catch {
    return new Set()
  }
}

export function saveHiddenDashboardCards(hidden: Set<DashboardCardId>) {
  localStorage.setItem(KEY, JSON.stringify([...hidden]))
}
