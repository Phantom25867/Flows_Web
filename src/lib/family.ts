// Aile bütçesi: saf modeller ve hesaplar. Android: data/family/FamilyModels.kt, iOS: Domain/FamilyModels.swift.
// Veri modeli: docs/veri-modeli.md → "Aile bütçesi".
import { t } from '../i18n'
import { BUILT_IN_CATEGORIES } from './builtInCategories'
import { shownTitle } from './categories'
import { type Budget, type Transaction, transactionFromDoc } from './model'

export const MAX_MEMBERS = 6
export const INVITE_DAYS = 7
export const FAMILY_ACCOUNT_ID = 'family'
/** Karışan 0 O 1 I L yok (kurallardaki desenle aynı). */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const INVITE_RE = /^[A-HJKMNP-Z2-9]{6}$/

export interface Household {
  id: string
  name: string
  ownerUid: string
  memberUids: string[]
  memberNames: Record<string, string>
  /** Ayrılan ya da çıkarılan üyelerin adları: eklediği kayıtlarda adı görünmeye devam eder. */
  formerNames: Record<string, string>
  mainCurrency: string
  createdAt: number
  /** Ailenin ortak dönem başlangıç günü (1..28). Yoksa (eski aileler) her üye kendi gününü kullanır. */
  periodStartDay: number | null
}

export interface FamilyTransaction extends Transaction {
  createdBy: string
}

export interface Invite {
  code: string
  householdId: string
  createdBy: string
  createdAt: number
  expiresAt: number
}

type Raw = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function householdFromDoc(id: string, d: Raw): Household | null {
  const owner = str(d.ownerUid)
  const members = Array.isArray(d.memberUids) ? d.memberUids.filter((x): x is string => typeof x === 'string') : []
  if (!owner || members.length === 0) return null
  const names = stringMap(d.memberNames)
  return {
    id,
    name: str(d.name) || 'Ailem',
    ownerUid: owner,
    memberUids: members,
    memberNames: names,
    formerNames: stringMap(d.formerNames),
    mainCurrency: (str(d.mainCurrency) ?? 'TRY').toUpperCase(),
    createdAt: num(d.createdAt) ?? 0,
    periodStartDay: parsePeriodStartDay(d.periodStartDay),
  }
}

function stringMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Raw)) if (typeof x === 'string') out[k] = x
  }
  return out
}

/** Kurallardaki sınır: en çok 50 eski üye adı saklanır. */
export const MAX_FORMER_NAMES = 50

/**
 * Ayrılırken ya da çıkarılırken saklanacak eski üye adı; ad yoksa ya da yer kalmadıysa null.
 * Hesap silinirken ad saklanmaz.
 */
export function formerNameToKeep(h: Household, uid: string): string | null {
  const name = h.memberNames[uid]?.trim().slice(0, 100)
  if (!name) return null
  if (!(uid in h.formerNames) && Object.keys(h.formerNames).length >= MAX_FORMER_NAMES) return null
  return name
}

/** Aile limitlerini yalnızca yönetici değiştirir (kurallar da böyle). */
export const canEditFamilyLimits = (h: Household, uid: string) => h.ownerUid === uid

/**
 * Aile kayıtlarının CSV satırları (ilk satır başlık). Aile kayıtları yedeğe girmediği için
 * her üye kendi kopyasını indirebilir. Noktalı virgül ayraçlı, Excel uyumlu.
 */
export function familyCsv(h: Household, txs: FamilyTransaction[]): string {
  const rows: string[][] = [[t('tarih'), t('tur'), t('baslik'), t('kategori'), t('web_subcategory'), t('tutar'), t('acc_currency'), t('fam_tx_note'), t('fam_csv_added_by')]]
  for (const x of [...txs].sort((a, b) => a.timestamp - b.timestamp)) {
    rows.push([
      csvDate(x.timestamp),
      x.type === 'INCOME' ? t('gelir') : t('gider'),
      shownTitle(x.title, t(x.categoryId)),
      t(x.categoryId),
      x.subCategoryId ? t(x.subCategoryId) : '',
      String(x.amount).replace('.', ','),
      x.currencyCode,
      x.note ?? '',
      memberName(h, x.createdBy),
    ])
  }
  return rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n')
}

function csvDate(millis: number): string {
  const d = new Date(millis)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 1..28 arası tam sayı değilse null. */
export function parsePeriodStartDay(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 28 ? v : null
}

export const clampPeriodStartDay = (day: number) => Math.min(28, Math.max(1, Math.round(day) || 1))

/** Aile hesaplarında kullanılan dönem başlangıcı: ailenin ortak günü, yoksa üyenin kendi günü. */
export const familyStartDay = (h: Household, personalStartDay: number) => h.periodStartDay ?? personalStartDay

/** Aile kaydını yalnızca ekleyen ya da yönetici düzenler/siler (kurallarla aynı). */
export const canEditFamilyTx = (h: Household, t: Pick<FamilyTransaction, 'createdBy'>, uid: string) =>
  t.createdBy === uid || h.ownerUid === uid

/**
 * "Aileye de ekle": kişisel kaydın aileye yazılacak kopyası. Transfer aileye gitmez (null).
 * Özel kategori ailede yoktur: giderde exp_general, gelirde inc_other kullanılır.
 */
export function familyCopyOf(p: Transaction, id: string, uid: string): FamilyTransaction | null {
  if (p.type === 'TRANSFER') return null
  const builtIn = BUILT_IN_CATEGORIES.find((c) => c.id === p.categoryId && c.type === p.type)
  const sub = builtIn && p.subCategoryId && builtIn.subcategories.some((s) => s.id === p.subCategoryId) ? p.subCategoryId : null
  return {
    ...p,
    id,
    accountId: FAMILY_ACCOUNT_ID,
    categoryId: builtIn ? builtIn.id : p.type === 'INCOME' ? 'inc_other' : 'exp_general',
    subCategoryId: sub,
    isAiScanned: false,
    isRecurring: false,
    recurringPeriod: null,
    recurringId: null,
    transferToAccountId: null,
    transferToAmount: null,
    createdBy: uid,
  }
}

export function familyTransactionFromDoc(id: string, d: Raw): FamilyTransaction | null {
  const t = transactionFromDoc(id, d)
  if (!t || t.type === 'TRANSFER') return null
  return { ...t, createdBy: str(d.createdBy) ?? '' }
}

export function inviteFromDoc(code: string, d: Raw): Invite | null {
  const householdId = str(d.householdId)
  const expiresAt = num(d.expiresAt)
  if (!householdId || expiresAt === undefined) return null
  return { code, householdId, createdBy: str(d.createdBy) ?? '', createdAt: num(d.createdAt) ?? 0, expiresAt }
}

/** 6 karakterlik davet kodu. random 0..1 aralığında sayı üretir (testte sabitlenebilir). */
export function generateInviteCode(random: () => number = secureRandom): string {
  let out = ''
  for (let i = 0; i < 6; i++) out += INVITE_ALPHABET[Math.floor(random() * INVITE_ALPHABET.length) % INVITE_ALPHABET.length]
  return out
}

function secureRandom(): number {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] / 2 ** 32
}

/** Kullanıcının yazdığı kodu düzeltir: boşluk ve tire atılır, büyük harfe çevrilir. Geçersizse null. */
export function normalizeInviteCode(text: string): string | null {
  const c = text.replace(/[\s-]/g, '').toUpperCase()
  return INVITE_RE.test(c) ? c : null
}

export const isOwner = (h: Household, uid: string) => h.ownerUid === uid

/** Yönetici ayrılırken yöneticilik bu üyeye geçer (en eski, yani listede ilk sıradaki diğer üye). */
export function nextOwner(h: Household, leavingUid: string): string | null {
  return h.memberUids.find((u) => u !== leavingUid) ?? null
}

export function memberName(h: Household, uid: string): string {
  const name = h.memberNames[uid]?.trim()
  if (name) return name
  if (h.memberUids.includes(uid)) return t('fam_unnamed_member')
  const former = h.formerNames[uid]?.trim()
  return former ? t('fam_former_named', former) : t('fam_former_member')
}

export interface FamilySummary {
  income: number
  expense: number
  /** Gider, kategori kimliğine göre. */
  expenseByCategory: Record<string, number>
  /** Gider, ekleyen üyeye göre. */
  expenseByMember: Record<string, number>
  /** Ailenin para biriminden farklı ve kuru bulunamayan kayıt sayısı. */
  unconverted: number
}

/** [start, end) aralığındaki aile kayıtlarının özeti; tutarlar convert ile ailenin birimine çevrilir. */
export function summarizeFamily(
  list: FamilyTransaction[],
  start: number,
  end: number,
  convert: (amount: number, from: string) => number | null,
): FamilySummary {
  const s: FamilySummary = { income: 0, expense: 0, expenseByCategory: {}, expenseByMember: {}, unconverted: 0 }
  for (const t of list) {
    if (t.timestamp < start || t.timestamp >= end) continue
    const v = convert(t.amount, t.currencyCode)
    if (v === null) {
      s.unconverted++
      continue
    }
    if (t.type === 'INCOME') s.income += v
    else if (t.type === 'EXPENSE') {
      s.expense += v
      s.expenseByCategory[t.categoryId] = (s.expenseByCategory[t.categoryId] ?? 0) + v
      s.expenseByMember[t.createdBy] = (s.expenseByMember[t.createdBy] ?? 0) + v
    }
  }
  return s
}

/** Limitler toplamı ve harcamaya göre kalan tutar. */
export function familyLimitState(budget: Budget, s: FamilySummary) {
  const total = Object.values(budget.categoryLimits).reduce((a, b) => a + (b > 0 ? b : 0), 0)
  const over = Object.entries(budget.categoryLimits).filter(([id, l]) => l > 0 && (s.expenseByCategory[id] ?? 0) > l).length
  return { total, spent: s.expense, left: total - s.expense, over }
}
