import { t } from '../i18n'
import builtInCategoryNames from '../i18n/builtInCategoryNames.json'
import { BUILT_IN_CATEGORIES } from './builtInCategories'
import { type CustomCategory, type CustomSubCategory, type TxType, cssColor } from './model'

export interface CategoryView {
  id: string
  type: TxType
  name: string
  icon: string // Material ikon adı (Android ile aynı)
  color: string // CSS rengi
  isCustom: boolean
  sortOrder: number
  subcategories: { id: string; name: string; icon: string; isCustom: boolean }[]
}

/** Yerleşik ve kullanıcının eklediği kategorileri tek listede birleştirir. */
export function mergeCategories(custom: CustomCategory[], customSubs: CustomSubCategory[]): CategoryView[] {
  const list: CategoryView[] = BUILT_IN_CATEGORIES.map((c) => ({
    id: c.id,
    type: c.type,
    // Yerleşik kategorinin adı, kimliğiyle aynı çeviri anahtarındadır (Android: nameKey).
    name: t(c.id),
    icon: c.icon,
    color: c.color,
    isCustom: false,
    sortOrder: c.sortOrder,
    subcategories: c.subcategories.map((s) => ({ id: s.id, name: t(s.id), icon: s.icon, isCustom: false })),
  }))
  for (const c of custom) {
    if (list.some((x) => x.id === c.id)) continue
    list.push({ id: c.id, type: c.type, name: c.name, icon: c.iconName, color: cssColor(c.colorHex), isCustom: true, sortOrder: c.sortOrder, subcategories: [] })
  }
  for (const s of [...customSubs].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const parent = list.find((x) => x.id === s.parentCategoryId)
    if (parent && !parent.subcategories.some((x) => x.id === s.id)) parent.subcategories.push({ id: s.id, name: s.name, icon: s.iconName, isCustom: true })
  }
  return list.sort((a, b) => a.sortOrder - b.sortOrder)
}

const fallback = (): CategoryView => ({
  id: 'unknown', type: 'EXPENSE', name: t('web_unknown_category'), icon: 'category', color: '#84918D', isCustom: true, sortOrder: 999, subcategories: [],
})

export function findCategory(list: CategoryView[], id: string): CategoryView {
  return list.find((c) => c.id === id) ?? { ...fallback(), id }
}

export function subCategoryName(list: CategoryView[], categoryId: string, subId: string | null): string | null {
  if (!subId) return null
  return findCategory(list, categoryId).subcategories.find((s) => s.id === subId)?.name ?? null
}

/**
 * Eski web kayıtlarındaki kategori adını kimliğe çevirir (büyük/küçük harf duyarsız).
 * Eski kayıtlar Türkçe adla yazıldı; yerleşik kategorilerde Türkçe ad da, arayüz dilindeki ad da tanınır.
 */
export function categoryIdByName(list: CategoryView[], name: string, type: TxType): string | undefined {
  const n = name.trim().toLocaleLowerCase('tr-TR')
  const builtIn = BUILT_IN_CATEGORIES.find((c) => c.type === type && c.name.toLocaleLowerCase('tr-TR') === n)
  return builtIn?.id ?? list.find((c) => c.type === type && c.name.toLocaleLowerCase('tr-TR') === n)?.id
}

const BUILT_IN_NAMES: ReadonlySet<string> = new Set(builtInCategoryNames as string[])

/**
 * Başlığın gösterilecek hali (Android shownTitle, Flows_Android #56). Açıklama boşsa ya da eski bir kayıtta
 * yerleşik kategori adının herhangi bir dildeki karşılığıyla birebir aynıysa (eski telefon sürümleri kategori adını
 * o anki dilde başlığa yazıyordu) güncel dildeki kategori adı gösterilir. Veri değiştirilmez.
 */
export function shownTitle(title: string, categoryName: string, builtInNames: ReadonlySet<string> = BUILT_IN_NAMES): string {
  const trimmed = title.trim()
  return !trimmed || builtInNames.has(trimmed) ? categoryName : trimmed
}

/** Düzenleme formunun başlık alanına girecek değer: yerleşik kategori adı kullanıcının yazdığı metin değildir. */
export function editableTitle(title: string, builtInNames: ReadonlySet<string> = BUILT_IN_NAMES): string {
  const trimmed = title.trim()
  return !trimmed || builtInNames.has(trimmed) ? '' : trimmed
}
