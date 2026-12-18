// Firestore yazımları. Her yazım updatedAt (sunucu zamanı) ve updatedBy: 'web' taşır.
import { collection, deleteDoc, deleteField, doc, getDocsFromServer, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import { deleteSharedPrices } from './priceRepo'
import { reportWriteFailure } from './writeErrors'
import {
  type Account,
  type Budget,
  type Contribution,
  type CustomCategory,
  type CustomSubCategory,
  type SharedSettings,
  type Transaction,
  accountToDoc,
  budgetToDoc,
  categoryToDoc,
  contributionToDoc,
  settingsPatchToDoc,
  subCategoryToDoc,
  transactionToDoc,
} from './model'

const meta = <T extends object>(data: T) => ({ ...data, updatedAt: serverTimestamp() })
const userCol = (uid: string, name: string) => collection(db, 'users', uid, name)

// Yazımlar beklenmez: çevrimdışıyken de yerel önbelleğe hemen yansır.
const fireAndLog = (p: Promise<unknown>, what: string) => p.catch((e) => reportWriteFailure(what, e))

export function saveTransaction(uid: string, t: Transaction) {
  return fireAndLog(setDoc(doc(userCol(uid, 'transactions'), t.id), meta(transactionToDoc(t))), 'İşlem')
}

export function deleteTransaction(uid: string, id: string) {
  return fireAndLog(deleteDoc(doc(userCol(uid, 'transactions'), id)), 'İşlem silme')
}

/** Toplu yazım (en fazla 400'lük parçalar). */
export async function saveTransactions(uid: string, list: Transaction[]) {
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db)
    for (const t of list.slice(i, i + 400)) batch.set(doc(userCol(uid, 'transactions'), t.id), meta(transactionToDoc(t)))
    await fireAndLog(batch.commit(), 'Toplu işlem')
  }
}

export function saveCategory(uid: string, c: CustomCategory) {
  return fireAndLog(setDoc(doc(userCol(uid, 'categories'), c.id), meta(categoryToDoc(c))), 'Kategori')
}

export function saveSubCategory(uid: string, s: CustomSubCategory) {
  return fireAndLog(setDoc(doc(userCol(uid, 'subcategories'), s.id), meta(subCategoryToDoc(s))), 'Alt kategori')
}

export function saveBudget(uid: string, b: Budget) {
  return fireAndLog(setDoc(doc(db, 'users', uid, 'budget', 'current'), meta(budgetToDoc(b))), 'Bütçe')
}

export function saveContribution(uid: string, c: Contribution) {
  return fireAndLog(setDoc(doc(userCol(uid, 'savingsContributions'), c.id), meta(contributionToDoc(c))), 'Birikim katkısı')
}

export function deleteContribution(uid: string, id: string) {
  return fireAndLog(deleteDoc(doc(userCol(uid, 'savingsContributions'), id)), 'Birikim katkısı silme')
}

export function saveAccount(uid: string, a: Account) {
  return fireAndLog(setDoc(doc(userCol(uid, 'accounts'), a.id), meta(accountToDoc(a))), 'Hesap')
}

/** Varsayılan hesap ve kaydı olan hesap silinmez (çağıran denetler; kurallar varsayılanı ayrıca korur). */
export function deleteAccount(uid: string, id: string) {
  return fireAndLog(deleteDoc(doc(userCol(uid, 'accounts'), id)), 'Hesap silme')
}

export function saveSettings(uid: string, patch: Partial<SharedSettings>) {
  return fireAndLog(
    setDoc(doc(db, 'users', uid, 'settings', 'preferences'), meta(settingsPatchToDoc(patch)), { merge: true }),
    'Ayarlar',
  )
}

/**
 * Ana para birimi değişimi: limitler, birikim ve katkılar yeni birime çevrilip ayarla
 * birlikte tek toplu yazımda gider (yarım kalmasın diye).
 */
export function changeMainCurrency(
  uid: string,
  newCurrency: string,
  budget: Budget,
  contributions: Contribution[],
) {
  const batch = writeBatch(db)
  batch.set(doc(db, 'users', uid, 'settings', 'preferences'), meta(settingsPatchToDoc({ mainCurrency: newCurrency })), { merge: true })
  batch.set(doc(db, 'users', uid, 'budget', 'current'), meta(budgetToDoc(budget)))
  for (const c of contributions.slice(0, 450)) batch.set(doc(userCol(uid, 'savingsContributions'), c.id), meta(contributionToDoc(c)))
  return fireAndLog(batch.commit(), 'Para birimi değişimi')
}

/** Kullanıcı profili (Android'deki AuthUserManager ile aynı alanlar). */
export function touchProfile(uid: string, email: string, displayName: string, isNew: boolean) {
  const data: Record<string, unknown> = { uid, email, lastLoginAt: serverTimestamp() }
  // Boş ad, uygulamada girilmiş adın üzerine yazılmasın.
  if (displayName.trim()) data.displayName = displayName.trim()
  if (isNew) data.createdAt = serverTimestamp()
  return fireAndLog(setDoc(doc(db, 'users', uid), data, { merge: true }), 'Profil')
}

/** Ad ve soyadı kaydeder; görünen ad (displayName) ikisinden oluşur, telefon da onu gösterir. */
export function saveProfileName(uid: string, firstName: string, lastName: string, displayName: string) {
  return fireAndLog(
    setDoc(doc(db, 'users', uid), { uid, firstName, lastName, displayName }, { merge: true }),
    'Profil adı',
  )
}

/** Profil fotoğrafını kaydeder; null verilirse siler. */
export function saveProfilePhoto(uid: string, photoData: string | null) {
  return fireAndLog(
    setDoc(doc(db, 'users', uid), { uid, photoData: photoData ?? deleteField() }, { merge: true }),
    'Profil fotoğrafı',
  )
}

/** Hesap silinirken temizlenen bütün alt koleksiyonlar (docs/veri-modeli.md → Hesap silme). */
export const USER_COLLECTIONS = [
  'transactions', 'categories', 'subcategories', 'budget', 'savingsContributions',
  'settings', 'accounts', 'assets', 'assetTrades',
  // Ortak market fiyatları: prices belgeleri bunlardan önce silinir (deleteSharedPrices).
  'priceClaims', 'labelKeys', 'scanCredits',
] as const

/**
 * Kullanıcının Firestore'daki bütün verisini siler. Önce profile deletingAt yazılır (kurallar
 * varsayılan hesabı, bütçeyi ve ayarları ancak bundan sonra sildirir), sonra paylaşılan fiyatlar, alt koleksiyonlar
 * 400'lük toplu silmelerle, en son profil silinir. Bu yazımlar beklenir: yarıda kalırsa hata fırlatır
 * ve kullanıcı tekrar deneyebilir. Firebase Auth kullanıcısını çağıran siler.
 */
export async function deleteAllUserData(uid: string) {
  await setDoc(doc(db, 'users', uid), { uid, deletingAt: serverTimestamp() }, { merge: true })
  // Paylaşılan fiyatlar sahiplik kayıtları (priceClaims) silinmeden önce silinmeli.
  await deleteSharedPrices(uid)
  for (const name of USER_COLLECTIONS) {
    const snap = await getDocsFromServer(userCol(uid, name))
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db)
      for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref)
      await batch.commit()
    }
  }
  await deleteDoc(doc(db, 'users', uid))
}
