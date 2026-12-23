// Ortak veri modeli: Android'deki CloudModels.kt ile birebir aynı alanlar.
// Ayrıntılar: docs/veri-modeli.md, kurallar: firestore.rules

import { countryForLanguages } from './countries'

export type TxType = 'EXPENSE' | 'INCOME' | 'TRANSFER'
export type PaymentMethod = 'CREDIT_CARD' | 'DEBIT_CARD' | 'CASH'
export type RecurringPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY'

export const SOURCE = 'web'

export interface Transaction {
  id: string
  title: string
  amount: number
  currencyCode: string
  type: TxType
  categoryId: string
  subCategoryId: string | null
  accountId: string
  timestamp: number
  note: string
  paymentMethod: PaymentMethod
  isAiScanned: boolean
  isRecurring: boolean
  recurringPeriod: RecurringPeriod | null
  recurringDayOfWeek: number
  recurringDayOfMonth: number
  recurringId: string | null
  /** Yalnızca transferde: paranın girdiği hesap ve o hesabın biriminde giren tutar. */
  transferToAccountId?: string | null
  transferToAmount?: number | null
}

export interface CustomCategory {
  id: string
  type: TxType
  name: string
  iconName: string
  colorHex: string
  sortOrder: number
}

export interface CustomSubCategory {
  id: string
  parentCategoryId: string
  name: string
  iconName: string
  sortOrder: number
}

export interface Budget {
  categoryLimits: Record<string, number>
  savingsTarget: number
  savingsCurrent: number
  /** Dönemin tamamı için toplam harcama sınırı (ana birimde); 0 ya da yoksa sınır yok. */
  monthlyLimit?: number
}

export interface Contribution {
  id: string
  amount: number
  timestamp: number
  /**
   * true: tutar harcanabilir bütçeden düşer; false: bütçe dışından (ör. birikimden) eklendi.
   * Bulutta isteğe bağlı alan; yoksa true sayılır (eski veriler ve eski sürümler).
   */
  fromBudget: boolean
}

export interface SharedSettings {
  mainCurrency: string
  country: string
  budgetStartDay: number
  storyHorizonDays: number
  budgetAlertsEnabled: boolean
  paymentRemindersEnabled: boolean
  /** Fişten fiyatları ortak listeye isimsiz paylaşma onayı (yoksa false). */
  sharePrices: boolean
  /** Ürün aramasında ve paylaşılan fiyatlarda kullanılan şehir (görünen ad, ≤ 40); yoksa null = tüm şehirler. */
  city: string | null
}

export const DEFAULT_SETTINGS: SharedSettings = {
  mainCurrency: 'TRY',
  country: 'tr-TR',
  budgetStartDay: 1,
  storyHorizonDays: 7,
  budgetAlertsEnabled: true,
  paymentRemindersEnabled: true,
  sharePrices: false,
  city: null,
}

/**
 * Bulutta henüz ayar yoksa (web'de ilk kez kayıt olan kullanıcı) ülke ve ana para birimi
 * tarayıcı dilinden seçilir; Brezilya'daki kullanıcı R$, Polonya'daki zł görür, ₺ değil.
 */
export function browserDefaultSettings(
  languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language],
): SharedSettings {
  const c = countryForLanguages(languages)
  return { ...DEFAULT_SETTINGS, country: c.tag, mainCurrency: c.currency }
}

export const EMPTY_BUDGET: Budget = { categoryLimits: {}, savingsTarget: 0, savingsCurrent: 0 }

const TX_TYPES: TxType[] = ['EXPENSE', 'INCOME', 'TRANSFER']
const PAYMENT_METHODS: PaymentMethod[] = ['CREDIT_CARD', 'DEBIT_CARD', 'CASH']
const PERIODS: RecurringPeriod[] = ['DAILY', 'WEEKLY', 'MONTHLY']
const CURRENCY = /^[A-Z]{3}$/
const COLOR = /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/

type Raw = Record<string, unknown>

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined)
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const money = (v: number) => (Number.isFinite(v) ? clamp(v, 0, 999_999_999_999) : 0)
/** Kurallar tamsayı bekleyen alanlar için: ondalık değer gönderilmesin. */
const int = (v: number) => Math.round(v)

// ---------- İşlemler ----------

/** Firestore'a yazılacak alanlar (updatedAt yazım sırasında eklenir). */
export function transactionToDoc(t: Transaction): Raw {
  return {
    id: t.id,
    title: t.title.slice(0, 200),
    amount: money(t.amount),
    currencyCode: CURRENCY.test(t.currencyCode) ? t.currencyCode : 'TRY',
    type: t.type,
    categoryId: t.categoryId,
    subCategoryId: t.subCategoryId,
    accountId: t.accountId || 'default',
    timestamp: int(Math.max(0, t.timestamp)),
    note: t.note.slice(0, 2000),
    paymentMethod: PAYMENT_METHODS.includes(t.paymentMethod) ? t.paymentMethod : 'CREDIT_CARD',
    isAiScanned: t.isAiScanned,
    isRecurring: t.isRecurring,
    recurringPeriod: t.isRecurring ? (t.recurringPeriod && PERIODS.includes(t.recurringPeriod) ? t.recurringPeriod : 'MONTHLY') : null,
    recurringDayOfWeek: int(clamp(t.recurringDayOfWeek, 1, 7)),
    recurringDayOfMonth: int(clamp(t.recurringDayOfMonth, 1, 31)),
    recurringId: t.recurringId,
    // Telefonda girilen transferler web'de düzenlense de alan hesap bilgisi kaybolmasın.
    // Kurallar transferde ikisini de zorunlu tutar; eksikse (eski kayıt) Android gibi varsayılanla yazılır,
    // yoksa yazım reddedilip kayıt sessizce kaybolurdu.
    transferToAccountId: t.type === 'TRANSFER' ? (t.transferToAccountId || 'default') : null,
    transferToAmount: t.type === 'TRANSFER' ? money(t.transferToAmount ?? t.amount) : null,
    updatedBy: SOURCE,
  }
}

/** Firestore belgesini okur; eksik ya da bozuksa null. */
export function transactionFromDoc(id: string, d: Raw): Transaction | null {
  const type = str(d.type) as TxType | undefined
  if (!type || !TX_TYPES.includes(type)) return null
  const amount = num(d.amount)
  const categoryId = str(d.categoryId)
  const timestamp = num(d.timestamp)
  if (amount === undefined || !categoryId || timestamp === undefined) return null
  const isRecurring = bool(d.isRecurring) ?? false
  const period = str(d.recurringPeriod) as RecurringPeriod | undefined
  const pm = str(d.paymentMethod) as PaymentMethod | undefined
  return {
    id,
    title: str(d.title) ?? '',
    amount,
    currencyCode: (str(d.currencyCode) ?? 'TRY').toUpperCase(),
    type,
    categoryId,
    subCategoryId: str(d.subCategoryId) ?? null,
    accountId: str(d.accountId) || 'default',
    timestamp,
    note: str(d.note) ?? '',
    paymentMethod: pm && PAYMENT_METHODS.includes(pm) ? pm : 'CREDIT_CARD',
    isAiScanned: bool(d.isAiScanned) ?? false,
    isRecurring,
    recurringPeriod: isRecurring ? (period && PERIODS.includes(period) ? period : 'MONTHLY') : null,
    recurringDayOfWeek: clamp(num(d.recurringDayOfWeek) ?? 1, 1, 7),
    recurringDayOfMonth: clamp(num(d.recurringDayOfMonth) ?? 1, 1, 31),
    recurringId: str(d.recurringId) ?? null,
    ...(type === 'TRANSFER'
      ? { transferToAccountId: str(d.transferToAccountId) ?? null, transferToAmount: num(d.transferToAmount) ?? null }
      : {}),
  }
}

/** Eski web sürümünün biçimi: { category: 'Beslenme', date: '2026-12-13', paymentMethod: 'Kredi Kartı' }. */
export function isLegacyWebDoc(d: Raw): boolean {
  return d.timestamp === undefined && typeof d.date === 'string'
}

const LEGACY_PAYMENT: Record<string, PaymentMethod> = {
  'Kredi Kartı': 'CREDIT_CARD',
  'Banka Kartı': 'DEBIT_CARD',
  Nakit: 'CASH',
}

/**
 * Eski web kaydını yeni modele çevirir. Kategori adı yerleşik bir kategoriyle eşleşmezse
 * "Genel" (gider) ya da "Diğer Gelirler" (gelir) kullanılır ve eski ad nota eklenir.
 */
export function legacyToTransaction(
  id: string,
  d: Raw,
  categoryIdByName: (name: string, type: TxType) => string | undefined,
  mainCurrency: string,
): Transaction | null {
  const type: TxType = d.type === 'INCOME' ? 'INCOME' : 'EXPENSE'
  const amount = typeof d.amount === 'number' ? d.amount : Number(d.amount)
  if (!Number.isFinite(amount) || amount < 0) return null
  const parsed = Date.parse(String(d.date))
  if (Number.isNaN(parsed)) return null
  const label = str(d.category) ?? ''
  const matched = label ? categoryIdByName(label, type) : undefined
  const fallback = type === 'INCOME' ? 'inc_other' : 'exp_general'
  const note = [str(d.note), !matched && label ? `Kategori: ${label}` : undefined].filter(Boolean).join(' · ')
  return {
    id,
    title: str(d.title) ?? '',
    amount,
    currencyCode: mainCurrency,
    type,
    categoryId: matched ?? fallback,
    subCategoryId: null,
    accountId: 'default',
    // Gün içindeki saati bilinmediği için öğlen 12:00 alınır (saat dilimi kaymasın).
    timestamp: parsed + 12 * 3_600_000,
    note,
    paymentMethod: LEGACY_PAYMENT[str(d.paymentMethod) ?? ''] ?? 'CREDIT_CARD',
    isAiScanned: false,
    isRecurring: false,
    recurringPeriod: null,
    recurringDayOfWeek: 1,
    recurringDayOfMonth: 1,
    recurringId: null,
  }
}

// ---------- Kategoriler ----------

export function categoryToDoc(c: CustomCategory): Raw {
  return {
    id: c.id,
    type: c.type,
    name: c.name.trim().slice(0, 60) || '?',
    iconName: c.iconName.slice(0, 64) || 'category',
    colorHex: COLOR.test(c.colorHex) ? c.colorHex : '#FF10B981',
    sortOrder: int(c.sortOrder),
    updatedBy: SOURCE,
  }
}

export function categoryFromDoc(id: string, d: Raw): CustomCategory | null {
  const type = str(d.type) as TxType | undefined
  const name = str(d.name)
  if (!type || !TX_TYPES.includes(type) || !name?.trim()) return null
  return {
    id,
    type,
    name,
    iconName: str(d.iconName) ?? 'category',
    colorHex: str(d.colorHex) ?? '#FF10B981',
    sortOrder: num(d.sortOrder) ?? 999,
  }
}

export function subCategoryToDoc(s: CustomSubCategory): Raw {
  return {
    id: s.id,
    parentCategoryId: s.parentCategoryId,
    name: s.name.trim().slice(0, 60) || '?',
    iconName: s.iconName.slice(0, 64) || 'category',
    sortOrder: int(s.sortOrder),
    updatedBy: SOURCE,
  }
}

export function subCategoryFromDoc(id: string, d: Raw): CustomSubCategory | null {
  const parent = str(d.parentCategoryId)
  const name = str(d.name)
  if (!parent || !name?.trim()) return null
  return { id, parentCategoryId: parent, name, iconName: str(d.iconName) ?? 'category', sortOrder: num(d.sortOrder) ?? 999 }
}

// ---------- Bütçe, birikim, ayarlar ----------

export function budgetToDoc(b: Budget): Raw {
  const limits: Record<string, number> = {}
  for (const [k, v] of Object.entries(b.categoryLimits)) if (Number.isFinite(v) && v > 0) limits[k] = money(v)
  const d: Raw = { categoryLimits: limits, savingsTarget: money(b.savingsTarget), savingsCurrent: money(b.savingsCurrent), updatedBy: SOURCE }
  // Yalnızca konduysa yazılır; böylece alanı tanımayan eski kurallar sınırı olmayan bütçeyi reddetmez.
  if (b.monthlyLimit !== undefined && Number.isFinite(b.monthlyLimit) && b.monthlyLimit > 0) d.monthlyLimit = money(b.monthlyLimit)
  return d
}

/** Telefonların kendiliğinden işlediği tekrar kaydının kimliği (`auto_<plan>_<yyyyMMdd>`); silinince `autoRecordDismissals`'a yazılır. */
export function isDismissalId(id: string) {
  return id.startsWith('auto_') && id.length <= 300 && !id.includes('/')
}

/** Belge alan yolunda güvenle kullanılabilen limit anahtarı (yerleşik kimlik ya da UUID). */
const FIELD_KEY = /^[A-Za-z0-9_-]{1,128}$/

/**
 * Bütçede [prev] (bilinen bulut değeri) → [next] arasında değişen alanlar (Android `budgetPatch`).
 * `set` alan yolu → değer (`categoryLimits.exp_dining`), `remove` silinecek alan yolları. Böylece
 * çevrimdışıyken yapılan bir değişiklik başka cihazda değişen limitleri ezmez. Güvenle yazılamayan
 * bir anahtar varsa null (tam belge yazılmalı).
 */
export function budgetPatch(prev: Budget, next: Budget): { set: Record<string, number>; remove: string[] } | null {
  const before = budgetToDoc(prev)
  const after = budgetToDoc(next)
  const oldLimits = before.categoryLimits as Record<string, number>
  const newLimits = after.categoryLimits as Record<string, number>
  const set: Record<string, number> = {}
  const remove: string[] = []
  for (const key of new Set([...Object.keys(oldLimits), ...Object.keys(newLimits)])) {
    if (oldLimits[key] === newLimits[key]) continue
    if (!FIELD_KEY.test(key)) return null
    if (newLimits[key] === undefined) remove.push(`categoryLimits.${key}`)
    else set[`categoryLimits.${key}`] = newLimits[key]
  }
  for (const field of ['savingsTarget', 'savingsCurrent', 'monthlyLimit'] as const) {
    if (before[field] === after[field]) continue
    if (after[field] === undefined) remove.push(field)
    else set[field] = after[field] as number
  }
  return { set, remove }
}

export function budgetFromDoc(d: Raw | undefined): Budget {
  if (!d) return EMPTY_BUDGET
  const limits: Record<string, number> = {}
  const raw = d.categoryLimits
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Raw)) {
      const n = num(v)
      if (n !== undefined && n > 0) limits[k] = n
    }
  }
  return {
    categoryLimits: limits,
    savingsTarget: Math.max(0, num(d.savingsTarget) ?? 0),
    savingsCurrent: Math.max(0, num(d.savingsCurrent) ?? 0),
    monthlyLimit: Math.max(0, num(d.monthlyLimit) ?? 0),
  }
}

export function contributionToDoc(c: Contribution): Raw {
  return { id: c.id, amount: money(c.amount), timestamp: int(Math.max(0, c.timestamp)), fromBudget: c.fromBudget !== false, updatedBy: SOURCE }
}

export function contributionFromDoc(id: string, d: Raw): Contribution | null {
  const amount = num(d.amount)
  const timestamp = num(d.timestamp)
  if (amount === undefined || amount < 0 || timestamp === undefined) return null
  return { id, amount, timestamp, fromBudget: d.fromBudget !== false }
}

// ---------- Profil (users/{uid}) ----------

export interface Profile {
  firstName: string
  lastName: string
  displayName: string
  /** Küçültülmüş profil fotoğrafı, "data:image/jpeg;base64,..." biçiminde; yoksa boş. */
  photoData: string
}

export const EMPTY_PROFILE: Profile = { firstName: '', lastName: '', displayName: '', photoData: '' }

export function profileFromDoc(d: Raw | undefined): Profile {
  if (!d) return EMPTY_PROFILE
  return {
    firstName: str(d.firstName) ?? '',
    lastName: str(d.lastName) ?? '',
    displayName: str(d.displayName) ?? '',
    photoData: str(d.photoData) ?? '',
  }
}

/** Ad ve soyaddan görünen ad: boşlukları toparlar. */
export function fullName(firstName: string, lastName: string): string {
  return [firstName, lastName].map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean).join(' ')
}

/** Eski kayıtlarda yalnızca görünen ad vardır: son kelime soyad, kalanı ad sayılır. */
export function splitName(displayName: string): { firstName: string; lastName: string } {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length <= 1) return { firstName: parts[0] ?? '', lastName: '' }
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1]! }
}

export function settingsFromDoc(d: Raw | undefined, defaults: SharedSettings = DEFAULT_SETTINGS): SharedSettings {
  if (!d) return defaults
  const cur = str(d.mainCurrency)
  return {
    mainCurrency: cur && CURRENCY.test(cur) ? cur : defaults.mainCurrency,
    country: str(d.country) || defaults.country,
    budgetStartDay: clamp(num(d.budgetStartDay) ?? 1, 1, 28),
    storyHorizonDays: clamp(num(d.storyHorizonDays) ?? 7, 3, 30),
    budgetAlertsEnabled: bool(d.budgetAlertsEnabled) ?? true,
    paymentRemindersEnabled: bool(d.paymentRemindersEnabled) ?? true,
    sharePrices: bool(d.sharePrices) ?? false,
    city: cleanCity(str(d.city)),
  }
}

/** Ayarlar kısmen (merge) yazılır; yalnızca verilen alanlar gider. */
export function settingsPatchToDoc(patch: Partial<SharedSettings>): Raw {
  const out: Raw = { updatedBy: SOURCE }
  if (patch.mainCurrency !== undefined && CURRENCY.test(patch.mainCurrency)) out.mainCurrency = patch.mainCurrency
  if (patch.country !== undefined) out.country = patch.country.slice(0, 8)
  if (patch.budgetStartDay !== undefined) out.budgetStartDay = int(clamp(patch.budgetStartDay, 1, 28))
  if (patch.storyHorizonDays !== undefined) out.storyHorizonDays = int(clamp(patch.storyHorizonDays, 3, 30))
  if (patch.budgetAlertsEnabled !== undefined) out.budgetAlertsEnabled = patch.budgetAlertsEnabled
  if (patch.paymentRemindersEnabled !== undefined) out.paymentRemindersEnabled = patch.paymentRemindersEnabled
  if (patch.sharePrices !== undefined) out.sharePrices = patch.sharePrices
  if (patch.city !== undefined) out.city = cleanCity(patch.city)
  return out
}

/** Şehir ayarı: boşluklar toparlanır, en çok 40 karakter; boşsa null (kurallar: string ≤ 40 | null). */
export function cleanCity(city: string | null | undefined): string | null {
  const c = (city ?? '').trim().replace(/\s+/g, ' ').slice(0, 40).trim()
  return c || null
}

/** Android'deki kimlik biçimleri: custom_expense_<uuid>, custom_sub_<uuid>. */
export function newId(prefix = ''): string {
  const uuid = crypto.randomUUID()
  return prefix ? `${prefix}${uuid.replace(/-/g, '')}` : uuid
}

/** Android'deki renk biçimi #AARRGGBB; CSS #RRGGBBAA ister. */
export function cssColor(hex: string): string {
  if (/^#[0-9A-Fa-f]{8}$/.test(hex)) return `#${hex.slice(3)}${hex.slice(1, 3)}`
  return hex
}

/** Düzenlenen transferin alan hesaba giren tutarı: aynı tutarsa eşit kalır, farklıysa aynı kurla ölçeklenir. */
export function transferToAmountFor(original: Transaction, newAmount: number): number {
  const to = original.transferToAmount
  if (to == null || !(original.amount > 0) || to === original.amount) return newAmount
  return Math.round((to * newAmount) / original.amount * 100) / 100
}

// ---------- Hesaplar ----------

export type AccountType = 'CASH' | 'BANK' | 'CREDIT_CARD' | 'SAVINGS'
export const ACCOUNT_TYPES: AccountType[] = ['CASH', 'BANK', 'CREDIT_CARD', 'SAVINGS']
/** Uygulamanın ilk (silinemeyen, arşivlenemeyen) hesabı; eski kayıtların tümü buna bağlıdır. */
export const DEFAULT_ACCOUNT_ID = 'default'

export interface Account {
  id: string
  name: string
  type: AccountType
  currencyCode: string
  openingBalance: number
  colorHex: string
  sortOrder: number
  isArchived: boolean
  createdAt: number
}

/** Android CloudModels.accountToMap ile aynı alanlar (updatedAt yazımda eklenir). */
export function accountToDoc(a: Account): Raw {
  const opening = Number.isFinite(a.openingBalance) ? clamp(a.openingBalance, -999_999_999_999, 999_999_999_999) : 0
  return {
    id: a.id,
    name: a.name.slice(0, 60),
    type: ACCOUNT_TYPES.includes(a.type) ? a.type : 'BANK',
    currencyCode: CURRENCY.test(a.currencyCode) ? a.currencyCode : 'TRY',
    openingBalance: opening,
    colorHex: COLOR.test(a.colorHex) ? a.colorHex : '#10B981',
    sortOrder: int(a.sortOrder),
    isArchived: a.id === DEFAULT_ACCOUNT_ID ? false : a.isArchived,
    createdAt: int(Math.max(0, a.createdAt)),
    updatedBy: SOURCE,
  }
}

export function accountFromDoc(id: string, d: Raw): Account | null {
  const currencyCode = str(d.currencyCode)
  if (!currencyCode || !CURRENCY.test(currencyCode)) return null
  const type = str(d.type) as AccountType | undefined
  return {
    id,
    name: str(d.name) ?? '',
    type: type && ACCOUNT_TYPES.includes(type) ? type : 'BANK',
    currencyCode,
    openingBalance: num(d.openingBalance) ?? 0,
    colorHex: str(d.colorHex) ?? '#10B981',
    sortOrder: num(d.sortOrder) ?? 0,
    isArchived: bool(d.isArchived) ?? false,
    createdAt: num(d.createdAt) ?? 0,
  }
}

// ---------- Yatırımlar ----------

export type AssetKind = 'GOLD' | 'SILVER' | 'STOCK' | 'CRYPTO'
export type AssetSource = 'ALTINKAYNAK' | 'GOLD_API' | 'YAHOO' | 'COINGECKO'
export type TradeSide = 'BUY' | 'SELL'
const ASSET_KINDS: AssetKind[] = ['GOLD', 'SILVER', 'STOCK', 'CRYPTO']
const ASSET_SOURCES: AssetSource[] = ['ALTINKAYNAK', 'GOLD_API', 'YAHOO', 'COINGECKO']

/** Android CloudModels.assetToMap ile aynı alanlar. */
export interface Asset {
  id: string
  kind: AssetKind
  source: AssetSource
  symbol: string
  name: string
  /** GRAM, PIECE, OUNCE … (Android AssetUnit). */
  unit: string
  currencyCode: string
  sortOrder: number
  createdAt: number
}

export interface AssetTrade {
  id: string
  assetId: string
  side: TradeSide
  quantity: number
  unitPrice: number
  timestamp: number
  /** Para çıkan/giren hesap; null ise hesaba yansımaz. */
  accountId: string | null
  /** Hesaba yansıyan tutar (hesabın biriminde); null ise quantity × unitPrice. */
  cashAmount: number | null
  note: string
}

export function assetToDoc(a: Asset): Raw {
  return {
    id: a.id,
    kind: ASSET_KINDS.includes(a.kind) ? a.kind : 'STOCK',
    source: ASSET_SOURCES.includes(a.source) ? a.source : 'YAHOO',
    symbol: a.symbol.trim().slice(0, 64) || '?',
    name: a.name.slice(0, 200),
    unit: a.unit.slice(0, 16) || 'PIECE',
    currencyCode: CURRENCY.test(a.currencyCode) ? a.currencyCode : 'TRY',
    sortOrder: int(a.sortOrder),
    createdAt: int(Math.max(0, a.createdAt)),
    updatedBy: SOURCE,
  }
}

export function assetFromDoc(id: string, d: Raw): Asset | null {
  const kind = str(d.kind) as AssetKind | undefined
  const source = str(d.source) as AssetSource | undefined
  const symbol = str(d.symbol)
  const currencyCode = str(d.currencyCode)
  if (!kind || !ASSET_KINDS.includes(kind) || !source || !ASSET_SOURCES.includes(source) || !symbol || !currencyCode) return null
  return {
    id,
    kind,
    source,
    symbol,
    name: str(d.name) ?? '',
    unit: str(d.unit) ?? 'PIECE',
    currencyCode,
    sortOrder: num(d.sortOrder) ?? 0,
    createdAt: num(d.createdAt) ?? 0,
  }
}

export function tradeToDoc(t: AssetTrade): Raw {
  return {
    id: t.id,
    assetId: t.assetId,
    side: t.side === 'SELL' ? 'SELL' : 'BUY',
    quantity: money(t.quantity),
    unitPrice: money(t.unitPrice),
    timestamp: int(Math.max(0, t.timestamp)),
    accountId: t.accountId ? t.accountId.slice(0, 128) : null,
    cashAmount: t.cashAmount == null ? null : money(t.cashAmount),
    note: t.note.slice(0, 2000),
    updatedBy: SOURCE,
  }
}

export function tradeFromDoc(id: string, d: Raw): AssetTrade | null {
  const assetId = str(d.assetId)
  const side = str(d.side)
  const quantity = num(d.quantity)
  const unitPrice = num(d.unitPrice)
  if (!assetId || (side !== 'BUY' && side !== 'SELL') || quantity == null || !(quantity > 0) || unitPrice == null) return null
  return {
    id,
    assetId,
    side,
    quantity,
    unitPrice,
    timestamp: num(d.timestamp) ?? 0,
    accountId: str(d.accountId) ?? null,
    cashAmount: num(d.cashAmount) ?? null,
    note: str(d.note) ?? '',
  }
}
