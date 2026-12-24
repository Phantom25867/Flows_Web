import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth'
import { Eye, EyeOff } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { t } from '../i18n'
import { auth } from '../lib/firebase'
import { touchProfile } from '../lib/repo'
import { LanguagePicker } from './LanguagePicker'
import { Logo } from './Logo'

type Mode = 'login' | 'register' | 'reset'

function authMessage(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return t('e_posta_veya_sifre')
    case 'auth/email-already-in-use':
      return t('bu_e_posta_adresiyle')
    case 'auth/weak-password':
      return t('sifre_cok_zayif_en')
    case 'auth/invalid-email':
      return t('web_invalid_email')
    case 'auth/too-many-requests':
      return t('cok_fazla_deneme_yapildi')
    case 'auth/popup-closed-by-user':
      return t('web_google_popup_closed')
    case 'auth/network-request-failed':
      return t('internet_baglantisi_yok_lutfen')
    default:
      return t('beklenmeyen_bir_hata_olustu')
  }
}

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
        void touchProfile(cred.user.uid, cred.user.email ?? '', cred.user.displayName ?? '', false)
      } else if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() })
        void touchProfile(cred.user.uid, cred.user.email ?? '', name, true)
      } else {
        await sendPasswordResetEmail(auth, email.trim())
        setInfo(t('sifre_sifirlama_baglantisi_adres', email.trim()))
      }
    } catch (err) {
      setError(authMessage((err as { code?: string }).code ?? ''))
    } finally {
      setBusy(false)
    }
  }

  async function google() {
    setError(null)
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider())
      const isNew = getAdditionalUserInfo(cred)?.isNewUser ?? false
      void touchProfile(cred.user.uid, cred.user.email ?? '', cred.user.displayName ?? '', isNew)
    } catch (err) {
      const code = (err as { code?: string }).code ?? ''
      // Kullanıcı pencereyi kendisi kapattıysa sessiz kalınır (Android #54: iptal sessiz, gerçek hata mesajla).
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return
      console.warn('Google ile giriş başarısız', err)
      setError(authMessage(code))
    }
  }

  const title = mode === 'login' ? t('hesabiniza_giris_yapin') : mode === 'register' ? t('yeni_hesap_olustur') : t('sifremi_unuttum')

  return (
    <div className="min-h-screen flex flex-col items-center px-6 pt-10 pb-10 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[680px] h-[340px] rounded-full bg-gf-green/10 blur-3xl" />
      {/* Dil seçimi: varsayılan tarayıcı dili; seçim Ayarlar'daki "Uygulama Dili" ile aynı kayıttır. */}
      <div className="absolute top-4 right-4 z-20">
        <LanguagePicker compact />
      </div>
      <div className="flex items-center gap-5 mb-8 z-10 select-none">
        <Logo className="w-24 h-24 drop-shadow-[0_12px_32px_rgba(16,185,129,0.25)]" />
        <span className="text-6xl font-black tracking-tight">Flows</span>
        <span className="bg-gf-green/15 text-gf-green text-xs font-extrabold px-2.5 py-1 rounded-lg border border-gf-green/35 tracking-wider">WEB</span>
      </div>

      <div className="card w-full max-w-md p-7 z-10 shadow-2xl">
        <h1 className="text-2xl font-bold text-center">{title}</h1>
        <p className="text-xs text-gf-secondary text-center mt-1.5 mb-5">{t('bulut_finans_panelinize_erismek')}</p>

        {mode !== 'reset' && (
          <div className="grid grid-cols-2 bg-gf-bg p-1 rounded-xl border border-gf-divider mb-5">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`py-2 text-xs font-semibold rounded-lg transition ${mode === m ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white'}`}
              >
                {m === 'login' ? t('giris_yap') : t('yeni_hesap_olustur')}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="label" htmlFor="name">{t('ad_soyad')}</label>
              <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">{t('e_posta_adresi')}</label>
            <input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          {mode !== 'reset' && (
            <div>
              <label className="label" htmlFor="password">{t('sifre')}</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  className="input pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-gf-secondary hover:text-white"
                  aria-label={showPassword ? t('sifreyi_gizle') : t('sifreyi_goster')}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-xs text-gf-red bg-gf-red/10 border border-gf-red/30 rounded-lg px-3 py-2">{error}</p>}
          {info && <p className="text-xs text-gf-green bg-gf-green/10 border border-gf-green/30 rounded-lg px-3 py-2">{info}</p>}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? t('drive_isleniyor') : mode === 'login' ? t('giris_yap_2') : mode === 'register' ? t('hesap_olustur') : t('web_send_link')}
          </button>
        </form>

        {mode !== 'reset' && (
          <>
            <div className="flex items-center gap-3 my-5 text-[11px] text-gf-secondary">
              <div className="h-px flex-1 bg-gf-divider" /> {t('veya_alternatif_giris').trim()} <div className="h-px flex-1 bg-gf-divider" />
            </div>
            <button type="button" onClick={google} className="btn-ghost w-full">{t('google_ile_giris')}</button>
          </>
        )}

        <div className="text-center mt-5 text-xs">
          {mode === 'reset' ? (
            <button type="button" className="text-gf-blue hover:underline" onClick={() => setMode('login')}>{t('geri')}</button>
          ) : (
            <button type="button" className="text-gf-secondary hover:text-white" onClick={() => setMode('reset')}>{t('sifremi_unuttum')}</button>
          )}
        </div>
      </div>
    </div>
  )
}
