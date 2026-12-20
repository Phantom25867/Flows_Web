// Firestore yazımları. Her yazım updatedAt (sunucu zamanı) ve updatedBy: 'web' taşır.
import { collection, deleteDoc, deleteField, doc, getDocsFromServer, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import { deleteSharedPrices } from './priceRepo'
import { reportWriteFailure } from './writeErrors'
import {
  type Account,
  type Asset,
  type AssetTrade,
  type Budget,
  type Contribution,
  type CustomCategory,
  type CustomSubCategory,
  type SharedSettings,
  type Transaction,
  DEFAULT_ACCOUNT_ID,
  SOURCE,
  accountToDoc,
  assetToDoc,
  budgetPatch,
  budgetToDoc,
  isDismissalId,
  categoryToDoc,
  contributionToDoc,
  settingsPatchToDoc,
  subCategoryToDoc,
  tradeToDoc,
  transactionToDoc,
} from './model'
import type { BackupPayload } from './backup'

const meta = <T extends object>(data: T) => ({ ...data, updatedAt: serverTimestamp() })
const userCol = (uid: string, name: string) => collection(db, 'users', uid, name)

// Yazımlar beklenmez: çevrimdışıyken de yerel önbelleğe hemen yansır.
const fireAndLog = (p: Promise<unknown>, what: string) => p.catch((e) => reportWriteFailure(what, e))

export function saveTransaction(uid: string, t: Transaction) {
  return fireAndLog(setDoc(doc(userCol(uid, 'transactions'), t.id), meta(transactionToDoc(t))), 'İşlem')
}

export function deleteTransaction(uid: string, id: string) {
  // Telefonların kendiliğinden işlediği tekrar kaydı silinirse telefonlar onu yeniden üretmesin diye
  // silme kaydı bırakılır (autoRecordDismissals). Kuralları henüz yayınlanmamış olabilir: hata yalnızca günlüğe yazılır.
  if (isDismissalId(id)) {
    setDoc(doc(userCol(uid, 'autoRecordDismissals'), id), meta({ id, updatedBy: SOURCE })).catch((e) =>
      console.warn('[Flows] silinen otomatik kayıt yazılamadı', e),
    )
  }
  return fireAndLog(deleteDoc(doc(userCol(uid, 'transactions'), id)), 'İşlem silme')
}

/**
 * Birden çok işlemi siler (İşlemler → Toplu sil). Otomatik tekrar kayıtları için silme kaydı bırakılır,
 * böylece telefonlar onları yeniden üretmez. Geri almak için [restoreTransactions].
 */
export async function deleteTransactions(uid: string, ids: string[]) {
  const dismissals = ids.filter(isDismissalId)
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db)
    for (const id of ids.slice(i, i + 400)) batch.delete(doc(userCol(uid, 'transactions'), id))
    await fireAndLog(batch.commit(), 'İşlem silme')
  }
  for (const id of dismissals) {
    setDoc(doc(userCol(uid, 'autoRecordDismissals'), id), meta({ id, updatedBy: SOURCE })).catch((e) =>
      console.warn('[Flows] silinen otomatik kayıt yazılamadı', e),
    )
  }
}

/** Silinen işlemleri özgün halleriyle geri yazar; otomatik kayıtların silme kaydı da kaldırılır. */
export async function restoreTransactions(uid: string, list: Transaction[]) {
  for (const t of list.filter((x) => isDismissalId(x.id))) {
    deleteDoc(doc(userCol(uid, 'autoRecordDismissals'), t.id)).catch((e) => console.warn('[Flows] silme kaydı kaldırılamadı', e))
  }
  await saveTransactions(uid, list)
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

/**
 * Özel kategoriyi siler (Android `deleteCustomCategory`): kayıtları türüne uygun "Diğer"e taşır,
 * alt kategorilerini de siler. Taşıma ve silme tek toplu yazımdadır.
 */
export async function deleteCustomCategory(uid: string, category: CustomCategory, subIds: string[], transactions: Transaction[]) {
  const fallback = category.type === 'INCOME' ? 'inc_other' : 'exp_general'
  const moved = transactions
    .filter((t) => t.categoryId === category.id)
    .map((t) => ({ ...t, categoryId: fallback, subCategoryId: null }))
  await saveTransactions(uid, moved)
  const batch = writeBatch(db)
  for (const id of subIds) batch.delete(doc(userCol(uid, 'subcategories'), id))
  batch.delete(doc(userCol(uid, 'categories'), category.id))
  await fireAndLog(batch.commit(), 'Kategori silme')
}

/** Özel alt kategoriyi siler; ona bağlı kayıtlar kategorisinde kalır, yalnızca alt kategorisi boşalır. */
export async function deleteCustomSubCategory(uid: string, subId: string, transactions: Transaction[]) {
  const cleared = transactions.filter((t) => t.subCategoryId === subId).map((t) => ({ ...t, subCategoryId: null }))
  await saveTransactions(uid, cleared)
  await fireAndLog(deleteDoc(doc(userCol(uid, 'subcategories'), subId)), 'Alt kategori silme')
}

/**
 * Bütçe: yalnızca [prev] (ekrandaki bulut değeri) ile [next] arasında değişen alanlar yazılır. Böylece
 * çevrimdışıyken yapılan değişiklik bağlantı gelince başka cihazda değişen limitleri ezmez. Belge
 * yoksa (ilk yazım) tam belge yazılır.
 */
export function saveBudget(uid: string, prev: Budget, next: Budget) {
  const ref = doc(db, 'users', uid, 'budget', 'current')
  const full = () => fireAndLog(setDoc(ref, meta(budgetToDoc(next))), 'Bütçe')
  const patch = budgetPatch(prev, next)
  if (!patch) return full()
  if (!Object.keys(patch.set).length && !patch.remove.length) return Promise.resolve()
  const data: Record<string, unknown> = { ...patch.set, updatedBy: SOURCE, updatedAt: serverTimestamp() }
  for (const path of patch.remove) data[path] = deleteField()
  return updateDoc(ref, data).catch((e: unknown) => {
    if ((e as { code?: string })?.code === 'not-found') return full()
    return reportWriteFailure('Bütçe', e)
  })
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
export async function changeMainCurrency(
  uid: string,
  newCurrency: string,
  budget: Budget,
  contributions: Contribution[],
  records?: { accounts: Account[]; transactions: Transaction[]; trades: AssetTrade[] },
) {
  const batch = writeBatch(db)
  batch.set(doc(db, 'users', uid, 'settings', 'preferences'), meta(settingsPatchToDoc({ mainCurrency: newCurrency })), { merge: true })
  batch.set(doc(db, 'users', uid, 'budget', 'current'), meta(budgetToDoc(budget)))
  for (const c of contributions.slice(0, 450)) batch.set(doc(userCol(uid, 'savingsContributions'), c.id), meta(contributionToDoc(c)))
  await fireAndLog(batch.commit(), 'Para birimi değişimi')
  // "Tüm kayıtları çevir": dönüştürülen hesaplar, işlemler ve alım/satımlar ayrı toplu yazımlarla.
  if (!records) return
  type Op = { col: string; id: string; data: Record<string, unknown> }
  const ops: Op[] = [
    ...records.accounts.map((a) => ({ col: 'accounts', id: a.id, data: accountToDoc(a) })),
    ...records.transactions.map((t) => ({ col: 'transactions', id: t.id, data: transactionToDoc(t) })),
    ...records.trades.map((t) => ({ col: 'assetTrades', id: t.id, data: tradeToDoc(t) })),
  ]
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db)
    for (const op of ops.slice(i, i + 400)) b.set(doc(userCol(uid, op.col), op.id), meta(op.data))
    await fireAndLog(b.commit(), 'Kayıtları çevirme')
  }
}

/**
 * Tüm verileri sıfırlar (Android: Ayarlar → Oturum ve veriler → Tüm verileri sıfırla): işlemler, birikim
 * katkıları, hesaplar, yatırımlar silinir; bütçe boşalır. Varsayılan hesap silinemez, boş ana hesap olarak kalır.
 * Özel kategoriler, ayarlar ve profil kalır. Hata fırlatır; çağıran kullanıcıya gösterir.
 */
export async function resetAllData(uid: string, mainCurrency: string, defaultAccount: Account | null) {
  await replaceCollection(uid, 'transactions', [])
  await replaceCollection(uid, 'savingsContributions', [])
  await replaceCollection(uid, 'assetTrades', [])
  await replaceCollection(uid, 'assets', [])
  await replaceCollection(uid, 'accounts', [], [DEFAULT_ACCOUNT_ID])
  if (defaultAccount) {
    await setDoc(
      doc(userCol(uid, 'accounts'), DEFAULT_ACCOUNT_ID),
      meta(accountToDoc({ ...defaultAccount, name: '', currencyCode: mainCurrency, openingBalance: 0, isArchived: false })),
    )
  }
  await setDoc(doc(db, 'users', uid, 'budget', 'current'), meta(budgetToDoc({ categoryLimits: {}, savingsTarget: 0, savingsCurrent: 0, monthlyLimit: 0 })))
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
  // Kuralları henüz yayınlanmamış olabilecek yeni koleksiyon: hata hesap silmeyi durdurmaz.
  try {
    const snap = await getDocsFromServer(userCol(uid, 'autoRecordDismissals'))
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db)
      for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref)
      await batch.commit()
    }
  } catch (e) {
    console.warn('[Flows] silinen otomatik kayıtlar silinemedi', e)
  }
  await deleteDoc(doc(db, 'users', uid))
}

// ---------- Yatırımlar ve yedek ----------

export function saveAsset(uid: string, a: Asset) {
  return fireAndLog(setDoc(doc(userCol(uid, 'assets'), a.id), meta(assetToDoc(a))), 'Varlık')
}

export function saveTrade(uid: string, t: AssetTrade) {
  return fireAndLog(setDoc(doc(userCol(uid, 'assetTrades'), t.id), meta(tradeToDoc(t))), 'Alım/satım')
}

export function deleteTrade(uid: string, id: string) {
  return fireAndLog(deleteDoc(doc(userCol(uid, 'assetTrades'), id)), 'Alım/satım silme')
}

/** Varlığı ve bütün alım/satımlarını siler (Android: Varlığı sil). */
export async function deleteAsset(uid: string, assetId: string, tradeIds: string[]) {
  const batch = writeBatch(db)
  for (const id of tradeIds.slice(0, 450)) batch.delete(doc(userCol(uid, 'assetTrades'), id))
  batch.delete(doc(userCol(uid, 'assets'), assetId))
  await fireAndLog(batch.commit(), 'Varlık silme')
}

/**
 * Bir koleksiyonu yedektekiyle değiştirir: yedekte olmayan belgeler silinir, yedektekiler yazılır
 * (Android geri yüklemesi yerel veriyi değiştirir, eşitleme de silmeleri buluta taşır; web aynısını doğrudan yapar).
 * Hata fırlatır; çağıran kullanıcıya gösterir.
 */
async function replaceCollection(uid: string, name: string, items: { id: string; data: Record<string, unknown> }[], keep: string[] = []) {
  const wanted = new Set(items.map((i) => i.id))
  const snap = await getDocsFromServer(userCol(uid, name))
  const stale = snap.docs.filter((d) => !wanted.has(d.id) && !keep.includes(d.id))
  type Op = { kind: 'delete'; id: string } | { kind: 'set'; id: string; data: Record<string, unknown> }
  const ops: Op[] = [...stale.map((d) => ({ kind: 'delete' as const, id: d.id })), ...items.map((i) => ({ kind: 'set' as const, ...i }))]
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db)
    for (const op of ops.slice(i, i + 400)) {
      const ref = doc(userCol(uid, name), op.id)
      if (op.kind === 'delete') batch.delete(ref)
      else batch.set(ref, meta(op.data))
    }
    await batch.commit()
  }
}

/** Yedeği buluta geri yükler; yedekte olmayan bölümlere dokunmaz. Telefonlar değişikliği eşitlemeyle alır. */
export async function restoreBackup(uid: string, p: BackupPayload, currentBudget: Budget) {
  if (p.mainCurrency) {
    await setDoc(doc(db, 'users', uid, 'settings', 'preferences'), meta(settingsPatchToDoc({ mainCurrency: p.mainCurrency })), { merge: true })
  }
  if (p.accounts) {
    // Varsayılan hesap silinemez (kurallar); yedekte yoksa olduğu gibi kalır.
    await replaceCollection(uid, 'accounts', p.accounts.map((a) => ({ id: a.id, data: accountToDoc(a) })), ['default'])
  }
  if (p.customCategories) await replaceCollection(uid, 'categories', p.customCategories.map((c) => ({ id: c.id, data: categoryToDoc(c) })))
  if (p.customSubs) await replaceCollection(uid, 'subcategories', p.customSubs.map((s) => ({ id: s.id, data: subCategoryToDoc(s) })))
  if (p.transactions) await replaceCollection(uid, 'transactions', p.transactions.map((t) => ({ id: t.id, data: transactionToDoc(t) })))
  if (p.contributions) await replaceCollection(uid, 'savingsContributions', p.contributions.map((c) => ({ id: c.id, data: contributionToDoc(c) })))
  if (p.categoryLimits || p.savingsTarget !== undefined || p.savingsCurrent !== undefined) {
    const budget: Budget = {
      ...currentBudget,
      categoryLimits: p.categoryLimits ?? currentBudget.categoryLimits,
      savingsTarget: p.savingsTarget ?? currentBudget.savingsTarget,
      savingsCurrent: p.savingsCurrent ?? currentBudget.savingsCurrent,
    }
    await setDoc(doc(db, 'users', uid, 'budget', 'current'), meta(budgetToDoc(budget)))
  }
  if (p.assets) {
    await replaceCollection(uid, 'assets', p.assets.map((a) => ({ id: a.id, data: assetToDoc(a) })))
    await replaceCollection(uid, 'assetTrades', (p.trades ?? []).map((t) => ({ id: t.id, data: tradeToDoc(t) })))
  }
}
