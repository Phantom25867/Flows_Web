import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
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
