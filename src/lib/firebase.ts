import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signOut } from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
} from 'firebase/firestore'

// Web istemci yapılandırması (gizli değildir; erişimi firestore.rules korur).
const firebaseConfig = {
  apiKey: 'AIzaSyAd7zAbOluXQJRXuge3tMQn-QKAq7jVraI',
  authDomain: 'flowsbudget.firebaseapp.com',
  projectId: 'flowsbudget',
  storageBucket: 'flowsbudget.firebasestorage.app',
  messagingSenderId: '151874442608',
  appId: '1:151874442608:web:009ba927db7a3c4745abb5',
  measurementId: 'G-7X3WPEQGKD',
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)

// Çevrimdışı önbellek: internet yokken de veriler görünür, yazımlar bağlantı gelince gönderilir.
// Yerel geliştirme/test: VITE_FIREBASE_EMULATOR=1 ile Firebase emülatörlerine bağlanır.
const useEmulator = import.meta.env.VITE_FIREBASE_EMULATOR === '1'

export const db = initializeFirestore(app, {
  localCache: useEmulator ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

/**
 * Oturumu kapatır ve bu tarayıcıdaki çevrimdışı Firestore kopyasını (IndexedDB) siler; ortak kullanılan
 * bilgisayarda finans verisi kalmasın. Firestore örneği kapatıldığı için sayfa yeniden yüklenir.
 * Başka bir sekme açıksa silme başarısız olabilir; oturum yine kapanır.
 */
export async function signOutAndClear(): Promise<void> {
  await signOut(auth)
  await terminate(db).catch(() => undefined)
  await clearIndexedDbPersistence(db).catch(() => undefined)
  window.location.reload()
}
