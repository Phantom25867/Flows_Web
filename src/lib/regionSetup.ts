// İlk açılışta bölgesel ayarlar (Android RegionSetupDialog, iOS RegionSetupView ile aynı akış):
// önce ülke, sonra para birimi. İlk seçimler Ayarlar'daki listelerde en üstte gösterilir.

/** [pinned] listede varsa en başa alınır; kalanların sırası korunur. */
export function pinnedFirst<T>(list: readonly T[], pinned: T | null | undefined, same: (a: T, b: T) => boolean = Object.is): T[] {
  if (pinned == null) return [...list]
  const hit = list.find((x) => same(x, pinned))
  if (hit === undefined) return [...list]
  return [hit, ...list.filter((x) => !same(x, pinned))]
}

export interface RegionChoice {
  country: string
  currency: string
}

const key = (uid: string) => `flows_region_setup_${uid}`

/** Bu tarayıcıda ilk açılışta seçilen ülke ve para birimi (telefondaki gibi cihaza özel). */
export function loadRegionChoice(uid: string): RegionChoice | null {
  try {
    const raw = localStorage.getItem(key(uid))
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<RegionChoice>
    return typeof v.country === 'string' && typeof v.currency === 'string' ? { country: v.country, currency: v.currency } : null
  } catch {
    return null
  }
}

export function saveRegionChoice(uid: string, choice: RegionChoice) {
  try {
    localStorage.setItem(key(uid), JSON.stringify(choice))
  } catch {
    // Gizli pencerede depolama kapalı olabilir; yalnızca sabitleme kaybolur.
  }
}

/**
 * Soru yalnızca tamamen yeni hesaba sorulur: sunucu ayar belgesinin olmadığını söylemiş
 * (önbellek değil) ve hiç kayıt, bütçe ya da birikim yok. Telefonda ayar yapan ya da
 * web'de veri girmiş mevcut kullanıcılara sorulmaz.
 */
export function needsRegionSetup(s: {
  settingsDocExists: boolean | null
  loaded: boolean
  transactionCount: number
  hasBudget: boolean
  contributionCount: number
}): boolean {
  return s.settingsDocExists === false && s.loaded && s.transactionCount === 0 && !s.hasBudget && s.contributionCount === 0
}
