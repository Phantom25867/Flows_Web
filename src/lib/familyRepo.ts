// Aile bütçesi yazımları. Üyelik işlemleri (kurma, katılma, ayrılma) beklenir ve hata fırlatır,
// çünkü sunucunun onayı gerekir; aile kayıtları ve limitler kişisel veride olduğu gibi beklenmez.
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { t } from '../i18n'
import { db } from './firebase'
import { reportWriteFailure } from './writeErrors'
import {
  type FamilyTransaction,
  type Household,
  clampPeriodStartDay,
  formerNameToKeep,
  INVITE_DAYS,
  generateInviteCode,
  householdFromDoc,
  inviteFromDoc,
  nextOwner,
} from './family'
import { type Budget, SOURCE, budgetToDoc, newId, transactionToDoc } from './model'

const hRef = (hid: string) => doc(db, 'households', hid)
const txCol = (hid: string) => collection(db, 'households', hid, 'transactions')
const writeMeta = () => ({ updatedAt: serverTimestamp(), updatedBy: SOURCE })
const fireAndLog = (p: Promise<unknown>, what: string) => p.catch((e) => reportWriteFailure(what, e))

/** Kullanıcıya gösterilecek hata. */
export class FamilyError extends Error {}

const cleanName = (n: string) => n.trim().slice(0, 100)

export async function createHousehold(uid: string, displayName: string, name: string, mainCurrency: string, periodStartDay: number): Promise<string> {
  // Telefonlardaki gibi: sunucuda zaten bir aile varsa ikincisi kurulmaz.
  const existing = await getDocsFromServer(query(collection(db, 'households'), where('memberUids', 'array-contains', uid)))
  if (!existing.empty) throw new FamilyError(t('fam_err_already'))
  const id = crypto.randomUUID()
  await setDoc(hRef(id), {
    id,
    name: name.trim().slice(0, 60) || 'Ailem',
    ownerUid: uid,
    memberUids: [uid],
    memberNames: { [uid]: cleanName(displayName) },
    mainCurrency,
    // Ailenin ortak dönem başlangıcı kurucunun kendi gününden başlar; yönetici sonra değiştirebilir.
    periodStartDay: clampPeriodStartDay(periodStartDay),
    createdAt: Date.now(),
    ...writeMeta(),
  })
  return id
}

/** Yeni davet kodu açar; kodu bu tarayıcıda hatırlar ki aile silinirken temizlensin. */
export async function createInvite(uid: string, hid: string): Promise<{ code: string; expiresAt: number }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateInviteCode()
    const ref = doc(db, 'invites', code)
    // Aynı kod başka aileye aitse üzerine yazılamaz (kural "update" izni vermez), yenisini dene.
    const existing = await getDoc(ref).catch(() => null)
    if (existing?.exists()) continue
    const now = Date.now()
    const expiresAt = now + INVITE_DAYS * 24 * 3_600_000 - 60_000
    await setDoc(ref, { code, householdId: hid, createdBy: uid, createdAt: now, expiresAt })
    rememberInvite(hid, code, expiresAt)
    return { code, expiresAt }
  }
  throw new FamilyError(t('fam_err_generic'))
}

export async function joinWithCode(uid: string, displayName: string, code: string): Promise<void> {
  const mine = await getDocsFromServer(query(collection(db, 'households'), where('memberUids', 'array-contains', uid)))
  if (!mine.empty) throw new FamilyError(t('fam_err_already'))
  const snap = await getDoc(doc(db, 'invites', code))
  const invite = snap.exists() ? inviteFromDoc(code, snap.data()) : null
  if (!invite) throw new FamilyError(t('fam_err_code_not_found'))
  if (invite.expiresAt <= Date.now()) throw new FamilyError(t('fam_err_code_expired'))
  try {
    await updateDoc(hRef(invite.householdId), {
      memberUids: arrayUnion(uid),
      [`memberNames.${uid}`]: cleanName(displayName),
      joinCode: code,
      ...writeMeta(),
    })
  } catch (e) {
    const c = (e as { code?: string }).code
    if (c === 'not-found') throw new FamilyError(t('fam_err_code_not_found'))
    if (c === 'permission-denied') throw new FamilyError(t('fam_err_full'))
    throw e
  }
}

/**
 * Üyeyi çıkarır (kendisi ayrılıyorsa da). Yönetici ayrılıyorsa yöneticilik sıradaki üyeye geçer.
 * Adı eski üye adı olarak saklanır, eklediği kayıtlarda görünmeye devam eder (hesap silinirken saklanmaz).
 */
export async function removeMember(h: Household, uid: string, keepName = true): Promise<void> {
  const patch: Record<string, unknown> = {
    memberUids: arrayRemove(uid),
    [`memberNames.${uid}`]: deleteField(),
    ...writeMeta(),
  }
  const former = keepName ? formerNameToKeep(h, uid) : null
  if (former) patch[`formerNames.${uid}`] = former
  if (uid === h.ownerUid) {
    const next = nextOwner(h, uid)
    if (!next) throw new FamilyError(t('fam_leave_confirm_last'))
    patch.ownerUid = next
  }
  await updateDoc(hRef(h.id), patch)
}

export async function transferOwnership(h: Household, toUid: string): Promise<void> {
  await updateDoc(hRef(h.id), { ownerUid: toUid, ...writeMeta() })
}

/** Ailenin ortak dönem başlangıcı (yalnızca yönetici; kurallar da denetler). */
export async function setPeriodStartDay(h: Household, day: number): Promise<void> {
  await updateDoc(hRef(h.id), { periodStartDay: clampPeriodStartDay(day), ...writeMeta() })
}

export async function renameHousehold(h: Household, name: string): Promise<void> {
  await updateDoc(hRef(h.id), { name: name.trim().slice(0, 60) || 'Ailem', ...writeMeta() })
}

/** Aileyi tamamen siler: kayıtlar, limitler, bilinen davet kodları, sonra aile belgesi. */
export async function deleteHousehold(h: Household): Promise<void> {
  const snap = await getDocsFromServer(txCol(h.id))
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db)
    for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref)
    await batch.commit()
  }
  await deleteDoc(doc(db, 'households', h.id, 'budget', 'current'))
  const codes = new Set(knownInvites(h.id))
  const last = (await getDoc(hRef(h.id)).catch(() => null))?.get('joinCode')
  if (typeof last === 'string') codes.add(last)
  for (const code of codes) await deleteDoc(doc(db, 'invites', code)).catch(() => undefined)
  await deleteDoc(hRef(h.id))
  forgetInvites(h.id)
}

/**
 * Hesap silinmeden önce: tek üyeyse aile silinir, değilse ayrılınır (yöneticiyse yöneticilik devredilir).
 * Kullanıcının eklediği aile kayıtları ortak oldukları için ailede kalır.
 */
export async function leaveAllHouseholds(uid: string): Promise<void> {
  const snap = await getDocsFromServer(query(collection(db, 'households'), where('memberUids', 'array-contains', uid)))
  for (const d of snap.docs) {
    const h = householdFromDoc(d.id, d.data())
    if (!h) continue
    if (h.memberUids.length <= 1) await deleteHousehold(h)
    else await removeMember(h, uid, false)
  }
}

export function saveFamilyTransaction(hid: string, t: FamilyTransaction) {
  const { createdBy, ...plain } = t
  const id = t.id || newId()
  const data = { ...transactionToDoc({ ...plain, id, accountId: 'family' }), createdBy, updatedAt: serverTimestamp() }
  return fireAndLog(setDoc(doc(txCol(hid), id), data), 'Aile kaydı')
}

export function deleteFamilyTransaction(hid: string, id: string) {
  return fireAndLog(deleteDoc(doc(txCol(hid), id)), 'Aile kaydı silme')
}

export function saveFamilyBudget(hid: string, b: Budget) {
  return fireAndLog(
    setDoc(doc(db, 'households', hid, 'budget', 'current'), { ...budgetToDoc({ ...b, savingsTarget: 0, savingsCurrent: 0 }), updatedAt: serverTimestamp() }),
    'Aile limitleri',
  )
}

// Davet kodları listelenemez; bu tarayıcıda açılanları hatırlarız.
const inviteKey = (hid: string) => `flows_family_invites_${hid}`
const lastInviteKey = (hid: string) => `flows_family_last_invite_${hid}`
function knownInvites(hid: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(inviteKey(hid)) ?? '[]') as string[]
  } catch {
    return []
  }
}
function rememberInvite(hid: string, code: string, expiresAt: number) {
  localStorage.setItem(inviteKey(hid), JSON.stringify([...knownInvites(hid), code].slice(-20)))
  localStorage.setItem(lastInviteKey(hid), JSON.stringify({ code, expiresAt }))
}
function forgetInvites(hid: string) {
  localStorage.removeItem(inviteKey(hid))
  localStorage.removeItem(lastInviteKey(hid))
}

/** Bu tarayıcıda açılan, süresi dolmamış son davet kodu (sayfa yenilenince kod kaybolmasın). */
export function lastOpenInvite(hid: string, now = Date.now()): { code: string; expiresAt: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(lastInviteKey(hid)) ?? 'null') as { code?: unknown; expiresAt?: unknown } | null
    if (v && typeof v.code === 'string' && typeof v.expiresAt === 'number' && v.expiresAt > now) return { code: v.code, expiresAt: v.expiresAt }
  } catch {
    // bozuk kayıt: yok say
  }
  return null
}
