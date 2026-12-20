import { collection, doc, onSnapshot } from 'firebase/firestore'
import { useEffect, useMemo, useRef, useState } from 'react'
import { categoryIdByName, mergeCategories } from '../lib/categories'
import { db } from '../lib/firebase'
import { canonicalAssets } from '../lib/investments'
import {
  type Account,
  type Asset,
  type AssetTrade,
  type Budget,
  type Contribution,
  type CustomCategory,
  type CustomSubCategory,
  type Profile,
  type SharedSettings,
  type Transaction,
  EMPTY_BUDGET,
  accountFromDoc,
  assetFromDoc,
  EMPTY_PROFILE,
  DEFAULT_SETTINGS,
  browserDefaultSettings,
  budgetFromDoc,
  categoryFromDoc,
  contributionFromDoc,
  isLegacyWebDoc,
  legacyToTransaction,
  profileFromDoc,
  settingsFromDoc,
  subCategoryFromDoc,
  tradeFromDoc,
  transactionFromDoc,
} from '../lib/model'
import { saveTransactions } from '../lib/repo'

export type SyncState = 'connecting' | 'synced' | 'pending' | 'offline' | 'error'

/**
 * Kullanıcının bütün verisini Firestore'dan canlı dinler. Telefonda yapılan bir değişiklik
 * saniyeler içinde buraya, buradaki değişiklik telefona yansır.
 */
export function useUserData(uid: string) {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([])
  const [customSubs, setCustomSubs] = useState<CustomSubCategory[]>([])
  const [budget, setBudget] = useState<Budget>(EMPTY_BUDGET)
  const [contributions, setContributions] = useState<Contribution[]>([])
  // Telefondaki hesaplar (banka, nakit, kart, birikim); bakiyeler işlemlerden hesaplanır.
  const [accounts, setAccounts] = useState<Account[]>([])
  // Yatırımlar: alım/satımlar bağlı hesabın bakiyesini değiştirir (Android tradeMovements).
  const [assets, setAssets] = useState<Asset[]>([])
  const [trades, setTrades] = useState<AssetTrade[]>([])
  // Bulutta ayar belgesi yoksa ülke ve para birimi tarayıcı dilinden gelir (yalnızca gösterim; yazılmaz).
  const defaults = useMemo(() => browserDefaultSettings(), [])
  const [settings, setSettings] = useState<SharedSettings>(defaults)
  // Eski web sürümü yalnızca TL tutuyordu: dönüştürmede tarayıcı varsayılanı değil, eski kural kullanılır.
  const [legacyCurrency, setLegacyCurrency] = useState(DEFAULT_SETTINGS.mainCurrency)
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE)
  // Ayar belgesi sunucuda var mı (önbellekten gelen yanıt sayılmaz); bilinmiyorsa null.
  const [settingsDocExists, setSettingsDocExists] = useState<boolean | null>(null)
  const [loaded, setLoaded] = useState(false)
  // Otomatik tekrar kaydı için: işlemlerin sunucu görüntüsü geldi mi, bütün cihazlarda silinen otomatik kayıtlar.
  const [transactionsFromServer, setTransactionsFromServer] = useState(false)
  const [dismissedAutoRecords, setDismissedAutoRecords] = useState<Set<string> | null>(null)
  const [sync, setSync] = useState<SyncState>('connecting')
  const [error, setError] = useState<string | null>(null)
  const legacyRaw = useRef<Map<string, Record<string, unknown>>>(new Map())
  const [legacyCount, setLegacyCount] = useState(0)

  useEffect(() => {
    const base = (name: string) => collection(db, 'users', uid, name)
    const onError = (e: unknown) => {
      console.warn('[Flows] dinleyici hatası', e)
      setSync('error')
      setError(e instanceof Error ? e.message : String(e))
    }
    const unsubs = [
      onSnapshot(
        base('transactions'),
        { includeMetadataChanges: true },
        (snap) => {
          const list: Transaction[] = []
          const legacy = new Map<string, Record<string, unknown>>()
          snap.forEach((d) => {
            const data = d.data()
            if (isLegacyWebDoc(data)) legacy.set(d.id, data)
            else {
              const t = transactionFromDoc(d.id, data)
              if (t) list.push(t)
            }
          })
          list.sort((a, b) => b.timestamp - a.timestamp)
          setTransactions(list)
          legacyRaw.current = legacy
          setLegacyCount(legacy.size)
          setLoaded(true)
          if (!snap.metadata.fromCache) setTransactionsFromServer(true)
          setSync(snap.metadata.hasPendingWrites ? 'pending' : snap.metadata.fromCache ? 'offline' : 'synced')
          setError(null)
        },
        onError,
      ),
      onSnapshot(
        base('categories'),
        (snap) => setCustomCategories(snap.docs.map((d) => categoryFromDoc(d.id, d.data())).filter((x): x is CustomCategory => !!x)),
        onError,
      ),
      onSnapshot(
        base('subcategories'),
        (snap) => setCustomSubs(snap.docs.map((d) => subCategoryFromDoc(d.id, d.data())).filter((x): x is CustomSubCategory => !!x)),
        onError,
      ),
      onSnapshot(doc(db, 'users', uid, 'budget', 'current'), (snap) => setBudget(budgetFromDoc(snap.data())), onError),
      onSnapshot(
        base('savingsContributions'),
        (snap) =>
          setContributions(
            snap.docs
              .map((d) => contributionFromDoc(d.id, d.data()))
              .filter((x): x is Contribution => !!x)
              .sort((a, b) => a.timestamp - b.timestamp),
          ),
        onError,
      ),
      onSnapshot(
        base('accounts'),
        (snap) => setAccounts(snap.docs.map((d) => accountFromDoc(d.id, d.data())).filter((x): x is Account => !!x)),
        onError,
      ),
      onSnapshot(
        base('assets'),
        (snap) =>
          setAssets(
            snap.docs
              .map((d) => assetFromDoc(d.id, d.data()))
              .filter((x): x is Asset => !!x)
              .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt),
          ),
        onError,
      ),
      onSnapshot(
        base('assetTrades'),
        (snap) =>
          setTrades(
            snap.docs
              .map((d) => tradeFromDoc(d.id, d.data()))
              .filter((x): x is AssetTrade => !!x)
              .sort((a, b) => b.timestamp - a.timestamp),
          ),
        onError,
      ),
      // Kuralları henüz yayınlanmamış olabilir: hata eşitleme durumunu bozmaz, otomatik kayıt yalnızca beklemede kalır.
      onSnapshot(
        base('autoRecordDismissals'),
        { includeMetadataChanges: true },
        (snap) => {
          if (!snap.metadata.fromCache) setDismissedAutoRecords(new Set(snap.docs.map((d) => d.id)))
        },
        (e) => console.warn('[Flows] silinen otomatik kayıtlar okunamadı', e),
      ),
      onSnapshot(doc(db, 'users', uid), (snap) => setProfile(profileFromDoc(snap.data())), onError),
      onSnapshot(doc(db, 'users', uid, 'settings', 'preferences'), { includeMetadataChanges: true }, (snap) => {
        if (!snap.metadata.fromCache) setSettingsDocExists(snap.exists())
        setSettings(settingsFromDoc(snap.data(), defaults))
        setLegacyCurrency(settingsFromDoc(snap.data()).mainCurrency)
      }, onError),
    ]
    return () => unsubs.forEach((u) => u())
  }, [uid, defaults])

  const categories = useMemo(() => mergeCategories(customCategories, customSubs), [customCategories, customSubs])
  // Aynı varlığın iki cihazda ayrı kimlikle eklenmiş kopyası tek varlık olarak gösterilir (asıla bağlanır).
  const investments = useMemo(() => canonicalAssets(assets, trades), [assets, trades])

  // Eski web sürümünün kayıtları yeni biçime bir kez dönüştürülür (aynı kimlikle üzerine yazılır).
  useEffect(() => {
    if (legacyCount === 0) return
    const converted = [...legacyRaw.current.entries()]
      .map(([id, d]) => legacyToTransaction(id, d, (name, type) => categoryIdByName(categories, name, type), legacyCurrency))
      .filter((x): x is Transaction => !!x)
    if (converted.length) void saveTransactions(uid, converted)
  }, [legacyCount, uid, categories, legacyCurrency])

  return { transactions, categories, customCategories, customSubs, budget, contributions, accounts, assets: investments.assets, trades: investments.trades, settings, settingsDocExists, profile, loaded, sync, error, transactionsFromServer, dismissedAutoRecords }
}

export type UserData = ReturnType<typeof useUserData>
