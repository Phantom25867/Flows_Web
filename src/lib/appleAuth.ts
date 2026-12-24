import { OAuthProvider } from 'firebase/auth'

/**
 * Apple ile giriş (Firebase "apple.com" sağlayıcısı). Web'de ve Android'de Apple'ın web akışı kullanılır;
 * Firebase konsolunda Apple sağlayıcısı açık ve Services ID / anahtar tanımlı olmalıdır.
 * E-posta ve ad yalnızca ilk girişte Apple'dan gelir.
 */
export function appleProvider(): OAuthProvider {
  const provider = new OAuthProvider('apple.com')
  provider.addScope('email')
  provider.addScope('name')
  return provider
}

/** Kullanıcı Apple ya da Google penceresini kendisi kapattı mı (bu durumda hata gösterilmez). */
export const isPopupCancel = (code: string): boolean =>
  code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled'
