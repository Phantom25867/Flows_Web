// Aile bütçesi: saf modeller ve hesaplar. Android: data/family/FamilyModels.kt, iOS: Domain/FamilyModels.swift.
// Veri modeli: docs/veri-modeli.md → "Aile bütçesi".
import { t } from '../i18n'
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
  mainCurrency: string
  createdAt: number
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
  const names: Record<string, string> = {}
  if (d.memberNames && typeof d.memberNames === 'object') {
    for (const [k, v] of Object.entries(d.memberNames as Raw)) if (typeof v === 'string') names[k] = v
  }
  return {
    id,
    name: str(d.name) || 'Ailem',
    ownerUid: owner,
    memberUids: members,
    memberNames: names,
    mainCurrency: (str(d.mainCurrency) ?? 'TRY').toUpperCase(),
    createdAt: num(d.createdAt) ?? 0,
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
  return h.memberNames[uid]?.trim() || (h.memberUids.includes(uid) ? t('fam_unnamed_member') : t('fam_former_member'))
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
