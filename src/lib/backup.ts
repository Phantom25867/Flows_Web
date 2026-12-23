// Android ve iOS ile aynı biçimde JSON yedek (flows_yedek.json). İç bölümler Android'deki gibi
// JSON metni olarak saklanır ("transactions_json": "[...]"); böylece üç uygulama birbirinin yedeğini
// geri yükleyebilir. Saf modül, vitest ile test edilir. Biçim: Android buildBackupJson, iOS BackupCodec.
import { BUILT_IN_CATEGORIES } from './builtInCategories'
import type {
  Account,
  AccountType,
  Asset,
  AssetKind,
  AssetSource,
  AssetTrade,
  Contribution,
  CustomCategory,
  CustomSubCategory,
  PaymentMethod,
  RecurringPeriod,
  Transaction,
  TxType,
} from './model'

/** Yerleşik kategori kimliği ↔ Android TransactionCategory adı (yedekteki "category" alanı ve limit anahtarları). */
const ENUM_BY_ID: Record<string, string> = {
  exp_dining: 'DINING', exp_housing: 'HOUSING', exp_transport: 'TRANSPORT', exp_shopping: 'SHOPPING',
  exp_subscriptions: 'SUBSCRIPTIONS', exp_health: 'HEALTH', exp_lifestyle: 'LIFESTYLE', exp_finance: 'FINANCE',
  exp_family: 'FAMILY', exp_general: 'GENERAL', inc_salary: 'SALARY', inc_business: 'BUSINESS',
  inc_investments: 'INVESTMENTS', inc_rental: 'RENTAL', inc_digital: 'DIGITAL', inc_benefits: 'BENEFITS',
  inc_other: 'OTHER_INCOME', transfer: 'TRANSFER',
}
const ID_BY_ENUM: Record<string, string> = Object.fromEntries(Object.entries(ENUM_BY_ID).map(([id, e]) => [e, id]))

const KNOWN_KEYS = [
  'transactions_json', 'category_limits_json', 'savings_contributions_json', 'savings_target',
  'savings_current', 'main_currency', 'accounts_json', 'investments_json', 'custom_categories_json',
]
const TX_TYPES: TxType[] = ['EXPENSE', 'INCOME', 'TRANSFER']
const PAYMENT_METHODS: PaymentMethod[] = ['CREDIT_CARD', 'DEBIT_CARD', 'CASH']
const PERIODS: RecurringPeriod[] = ['DAILY', 'WEEKLY', 'MONTHLY']
const ACCOUNT_TYPES: AccountType[] = ['CASH', 'BANK', 'CREDIT_CARD', 'SAVINGS']
const ASSET_KINDS: AssetKind[] = ['GOLD', 'SILVER', 'STOCK', 'CRYPTO']
const ASSET_SOURCES: AssetSource[] = ['ALTINKAYNAK', 'GOLD_API', 'YAHOO', 'COINGECKO']
const CURRENCY = /^[A-Z]{3}$/

export const BACKUP_FILE_NAME = 'flows_yedek.json'

/** Yedekte olmayan bölüm undefined'dır; geri yüklemede o bölüme dokunulmaz (Android ile aynı). */
export interface BackupPayload {
  transactions?: Transaction[]
  /** Anahtar: kategori kimliği (exp_dining …). */
  categoryLimits?: Record<string, number>
  contributions?: Contribution[]
  savingsTarget?: number
  savingsCurrent?: number
  mainCurrency?: string
  accounts?: Account[]
  assets?: Asset[]
  trades?: AssetTrade[]
  customCategories?: CustomCategory[]
  customSubs?: CustomSubCategory[]
}

const fallbackCategory = (type: TxType) => (type === 'INCOME' ? 'inc_other' : type === 'TRANSFER' ? 'transfer' : 'exp_general')
const isBuiltIn = (id: string) => id in ENUM_BY_ID

// ---------- Yazma ----------

export function encodeBackup(p: BackupPayload): string {
  const root: Record<string, unknown> = {}
  if (p.transactions) root.transactions_json = JSON.stringify(p.transactions.map(transactionObject))
  if (p.categoryLimits) {
    const limits: Record<string, number> = {}
    for (const [id, amount] of Object.entries(p.categoryLimits)) {
      const name = ENUM_BY_ID[id]
      if (name && name !== 'TRANSFER' && Number.isFinite(amount) && amount > 0) limits[name] = amount
    }
    root.category_limits_json = JSON.stringify(limits)
  }
  if (p.contributions) {
    root.savings_contributions_json = JSON.stringify(p.contributions.map((c) => ({ id: c.id, amount: c.amount, timestampMillis: c.timestamp, fromBudget: c.fromBudget !== false })))
  }
  if (p.savingsTarget !== undefined) root.savings_target = p.savingsTarget
  if (p.savingsCurrent !== undefined) root.savings_current = p.savingsCurrent
  if (p.mainCurrency) root.main_currency = p.mainCurrency
  if (p.accounts) {
    root.accounts_json = JSON.stringify(
      p.accounts.map((a) => ({
        id: a.id, name: a.name, type: a.type, currencyCode: a.currencyCode, openingBalance: a.openingBalance,
        colorHex: a.colorHex, sortOrder: a.sortOrder, isArchived: a.isArchived, createdAt: a.createdAt,
      })),
    )
  }
  if (p.assets) {
    root.investments_json = JSON.stringify({
      assets: p.assets.map((a) => ({
        id: a.id, kind: a.kind, source: a.source, symbol: a.symbol, name: a.name, unit: a.unit,
        currencyCode: a.currencyCode, sortOrder: a.sortOrder, createdAt: a.createdAt,
      })),
      trades: (p.trades ?? []).map((t) => ({
        id: t.id, assetId: t.assetId, side: t.side, quantity: t.quantity, unitPrice: t.unitPrice, timestamp: t.timestamp,
        note: t.note, ...(t.accountId ? { accountId: t.accountId } : {}), ...(t.cashAmount != null ? { cashAmount: t.cashAmount } : {}),
      })),
    })
  }
  if (p.customCategories || p.customSubs) root.custom_categories_json = JSON.stringify(categoryObjects(p.customCategories ?? [], p.customSubs ?? []))
  return JSON.stringify(root, null, 2)
}

function transactionObject(t: Transaction) {
  const categoryId = t.type === 'TRANSFER' ? 'transfer' : t.categoryId
  const enumId = isBuiltIn(categoryId) ? categoryId : fallbackCategory(t.type)
  return {
    id: t.id,
    title: t.title,
    amount: t.amount,
    type: t.type,
    category: ENUM_BY_ID[enumId],
    categoryId,
    subCategoryId: t.subCategoryId,
    currencyCode: t.currencyCode,
    accountId: t.accountId,
    receiptUri: null,
    paymentMethod: t.paymentMethod,
    timestampMillis: t.timestamp,
    isAiScanned: t.isAiScanned,
    isRecurring: t.isRecurring,
    recurringFrequency: t.recurringPeriod ?? 'MONTHLY',
    recurringDayOfWeek: t.recurringDayOfWeek,
    recurringDayOfMonth: t.recurringDayOfMonth,
    note: t.note,
    recurringId: t.recurringId,
    ...(t.type === 'TRANSFER' ? { transferToAccountId: t.transferToAccountId ?? null, transferToAmount: t.transferToAmount ?? null } : {}),
  }
}

/** Özel kategoriler ve özel alt kategorisi olan yerleşik kategoriler (Android CustomCategoryBackup). */
function categoryObjects(categories: CustomCategory[], subs: CustomSubCategory[]) {
  const subsOf = (id: string) =>
    subs.filter((s) => s.parentCategoryId === id).map((s) => ({ id: s.id, name: s.name, icon: s.iconName, sort: s.sortOrder }))
  const custom = categories.map((c) => ({
    id: c.id, type: c.type, name: c.name, icon: c.iconName, color: c.colorHex, custom: true, sort: c.sortOrder, subs: subsOf(c.id),
  }))
  const builtIn = BUILT_IN_CATEGORIES.filter((b) => subs.some((s) => s.parentCategoryId === b.id)).map((b) => ({
    id: b.id, type: b.type, name: b.name, icon: b.icon, color: b.color, custom: false, sort: b.sortOrder, subs: subsOf(b.id),
  }))
  return [...custom, ...builtIn]
}

// ---------- Okuma ----------

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' && v !== '' && v !== 'null' ? v : undefined)
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : undefined
}
const bool = (v: unknown) => v === true || (typeof v === 'number' && v !== 0)
const clampInt = (v: unknown, min: number, max: number, fallback: number) => Math.min(max, Math.max(min, Math.round(num(v) ?? fallback)))
const round2 = (v: number) => Math.round(v * 100) / 100

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Boş metin "bu yedekte yok" demektir. Bozuk bölüm tüm yedeği geçersiz kılar (Android BackupValidation). */
function section(root: Obj, key: string, array: boolean): unknown[] | Obj | undefined | null {
  const raw = root[key]
  if (raw === undefined) return undefined
  if (typeof raw !== 'string') return null
  if (!raw.trim()) return undefined
  const value = parse(raw)
  if (array) return Array.isArray(value) ? value : null
  return isObj(value) ? value : null
}

/** Yedek dosyasını çözer; Flows yedeği değilse ya da bir bölümü bozuksa null döner. */
export function decodeBackup(raw: string): BackupPayload | null {
  const root = parse(raw)
  if (!isObj(root) || !KNOWN_KEYS.some((k) => k in root)) return null
  const txs = section(root, 'transactions_json', true)
  const limits = section(root, 'category_limits_json', false)
  const contributions = section(root, 'savings_contributions_json', true)
  const accounts = section(root, 'accounts_json', true)
  const investments = section(root, 'investments_json', false)
  const categories = section(root, 'custom_categories_json', true)
  if ([txs, limits, contributions, accounts, investments, categories].includes(null)) return null

  const out: BackupPayload = {}
  if (txs) {
    out.transactions = decodeTransactions(txs as unknown[])
    // Kayıt içeren ama hiçbiri okunamayan dosya, mevcut işlemleri silmesin.
    if ((txs as unknown[]).length > 0 && out.transactions.length === 0) return null
  }
  if (limits) out.categoryLimits = decodeLimits(limits as Obj)
  if (contributions) out.contributions = decodeContributions(contributions as unknown[])
  for (const [key, field] of [['savings_target', 'savingsTarget'], ['savings_current', 'savingsCurrent']] as const) {
    if (root[key] === undefined) continue
    const value = num(root[key])
    if (value === undefined) return null
    if (value >= 0) out[field] = value
  }
  const main = str(root.main_currency)
  if (main && CURRENCY.test(main)) out.mainCurrency = main
  if (accounts) out.accounts = decodeAccounts(accounts as unknown[])
  if (investments) {
    const inv = decodeInvestments(investments as Obj)
    out.assets = inv.assets
    out.trades = inv.trades
  }
  if (categories) {
    const c = decodeCategories(categories as unknown[])
    out.customCategories = c.categories
    out.customSubs = c.subs
  }
  return out
}

function decodeTransactions(list: unknown[]): Transaction[] {
  const seen = new Set<string>()
  const out: Transaction[] = []
  for (const el of list) {
    if (!isObj(el)) continue
    const type = el.type as TxType
    const rawAmount = num(el.amount)
    if (!TX_TYPES.includes(type) || rawAmount === undefined || !(rawAmount > 0)) continue
    const id = str(el.id) ?? crypto.randomUUID()
    if (seen.has(id)) continue
    seen.add(id)
    out.push(readTransaction(el, id, type, round2(rawAmount)))
  }
  return out
}

function readTransaction(el: Obj, id: string, type: TxType, amount: number): Transaction {
  const stored = str(el.categoryId) ?? ''
  const fromEnum = ID_BY_ENUM[str(el.category) ?? '']
  const builtInType = (cid: string) => (cid === 'transfer' ? 'TRANSFER' : BUILT_IN_CATEGORIES.find((b) => b.id === cid)?.type)
  let categoryId = fallbackCategory(type)
  if (type !== 'TRANSFER') {
    // Özel kategori kimliği (custom_...) kaybolmasın; yerleşikse türü uymalı.
    if (stored.startsWith('custom_')) categoryId = stored
    else if (builtInType(stored) === type) categoryId = stored
    else if (fromEnum && builtInType(fromEnum) === type) categoryId = fromEnum
  }
  const isRecurring = bool(el.isRecurring)
  const period = el.recurringFrequency as RecurringPeriod
  const method = el.paymentMethod as PaymentMethod
  const title = (typeof el.title === 'string' ? el.title : '').trim()
  const isTransfer = type === 'TRANSFER'
  const toAmount = num(el.transferToAmount)
  return {
    id,
    title,
    amount,
    currencyCode: str(el.currencyCode) && CURRENCY.test(el.currencyCode as string) ? (el.currencyCode as string) : 'TRY',
    type,
    categoryId,
    subCategoryId: type === 'TRANSFER' ? null : (str(el.subCategoryId) ?? null),
    accountId: str(el.accountId) ?? 'default',
    timestamp: num(el.timestampMillis) ?? Date.now(),
    note: typeof el.note === 'string' ? el.note : '',
    paymentMethod: PAYMENT_METHODS.includes(method) ? method : 'CREDIT_CARD',
    isAiScanned: bool(el.isAiScanned),
    isRecurring,
    recurringPeriod: isRecurring ? (PERIODS.includes(period) ? period : 'MONTHLY') : null,
    recurringDayOfWeek: clampInt(el.recurringDayOfWeek, 1, 7, 1),
    recurringDayOfMonth: clampInt(el.recurringDayOfMonth, 1, 31, 1),
    recurringId: isRecurring ? (str(el.recurringId) ?? id) : null,
    transferToAccountId: isTransfer ? (str(el.transferToAccountId) ?? null) : null,
    transferToAmount: isTransfer && toAmount !== undefined && toAmount > 0 ? toAmount : null,
  }
}

function decodeLimits(obj: Obj): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(obj)) {
    const id = ID_BY_ENUM[key] ?? (isBuiltIn(key) ? key : undefined)
    const amount = num(value)
    if (!id || id === 'transfer' || amount === undefined || !(amount > 0)) continue
    out[id] = Math.max(out[id] ?? 0, amount)
  }
  return out
}

function decodeContributions(list: unknown[]): Contribution[] {
  const seen = new Set<string>()
  const out: Contribution[] = []
  for (const el of list) {
    if (!isObj(el)) continue
    const amount = num(el.amount)
    if (amount === undefined || !(amount > 0)) continue
    const id = str(el.id) ?? crypto.randomUUID()
    if (seen.has(id)) continue
    seen.add(id)
    // Android yedeği gibi: alan yoksa (eski yedek) tutar bütçeden düşülmüş sayılır.
    out.push({ id, amount: round2(amount), timestamp: num(el.timestampMillis) ?? Date.now(), fromBudget: el.fromBudget !== false })
  }
  return out
}

function decodeAccounts(list: unknown[]): Account[] {
  const seen = new Set<string>()
  const out: Account[] = []
  list.forEach((el, index) => {
    if (!isObj(el)) return
    const id = str(el.id)
    const currency = str(el.currencyCode)
    if (!id || !currency || !CURRENCY.test(currency) || seen.has(id)) return
    seen.add(id)
    const type = ACCOUNT_TYPES.includes(el.type as AccountType) ? (el.type as AccountType) : 'BANK'
    out.push({
      id,
      name: typeof el.name === 'string' ? el.name : '',
      type,
      currencyCode: currency,
      openingBalance: num(el.openingBalance) ?? 0,
      colorHex: str(el.colorHex) ?? '#38BDF8',
      sortOrder: Math.round(num(el.sortOrder) ?? index),
      isArchived: bool(el.isArchived),
      createdAt: num(el.createdAt) ?? Date.now(),
    })
  })
  return out
}

function decodeInvestments(obj: Obj): { assets: Asset[]; trades: AssetTrade[] } {
  const assets: Asset[] = []
  for (const el of Array.isArray(obj.assets) ? obj.assets : []) {
    if (!isObj(el)) continue
    const id = str(el.id)
    const kind = el.kind as AssetKind
    const source = el.source as AssetSource
    const symbol = str(el.symbol)
    const currency = str(el.currencyCode)
    if (!id || !ASSET_KINDS.includes(kind) || !ASSET_SOURCES.includes(source) || !symbol || !currency) continue
    assets.push({
      id, kind, source, symbol,
      name: typeof el.name === 'string' ? el.name : '',
      unit: str(el.unit) ?? 'PIECE',
      currencyCode: currency,
      sortOrder: Math.round(num(el.sortOrder) ?? 0),
      createdAt: num(el.createdAt) ?? 0,
    })
  }
  const trades: AssetTrade[] = []
  for (const el of Array.isArray(obj.trades) ? obj.trades : []) {
    if (!isObj(el)) continue
    const id = str(el.id)
    const assetId = str(el.assetId)
    const side = el.side
    const quantity = num(el.quantity)
    const unitPrice = num(el.unitPrice)
    if (!id || !assetId || (side !== 'BUY' && side !== 'SELL') || quantity === undefined || !(quantity > 0) || unitPrice === undefined) continue
    trades.push({
      id, assetId, side, quantity, unitPrice,
      timestamp: num(el.timestamp) ?? 0,
      accountId: str(el.accountId) ?? null,
      cashAmount: num(el.cashAmount) ?? null,
      note: typeof el.note === 'string' ? el.note : '',
    })
  }
  return { assets, trades }
}

function decodeCategories(list: unknown[]): { categories: CustomCategory[]; subs: CustomSubCategory[] } {
  const categories: CustomCategory[] = []
  const subs: CustomSubCategory[] = []
  for (const el of list) {
    if (!isObj(el)) continue
    const id = str(el.id)
    const type = el.type as TxType
    if (!id || !TX_TYPES.includes(type)) continue
    if (bool(el.custom)) {
      categories.push({
        id, type,
        name: (typeof el.name === 'string' ? el.name : '').trim() || '?',
        iconName: str(el.icon) ?? 'category',
        colorHex: str(el.color) ?? '#FF5FA8A0',
        sortOrder: Math.round(num(el.sort) ?? 0),
      })
    }
    for (const s of Array.isArray(el.subs) ? el.subs : []) {
      if (!isObj(s)) continue
      const subId = str(s.id)
      if (!subId) continue
      subs.push({
        id: subId,
        parentCategoryId: id,
        name: (typeof s.name === 'string' ? s.name : '').trim() || '?',
        iconName: str(s.icon) ?? 'category',
        sortOrder: Math.round(num(s.sort) ?? 0),
      })
    }
  }
  return { categories, subs }
}
