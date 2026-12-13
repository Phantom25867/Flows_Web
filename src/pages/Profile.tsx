import { sendPasswordResetEmail, signOut, updateProfile } from 'firebase/auth'
import { Camera, KeyRound, LogOut, Mail, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { Avatar } from '../components/Avatar'
import { COUNTRIES } from '../lib/countries'
import { currencyOf } from '../lib/currency'
import { auth } from '../lib/firebase'
import { formatDate } from '../lib/format'
import { photoToDataUrl } from '../lib/image'
import { fullName, splitName } from '../lib/model'
import { saveProfileName, saveProfilePhoto } from '../lib/repo'

export function Profile() {
  const { user, uid, profile, transactions, categories, settings } = useApp()
  const shownName = profile.displayName || user.displayName || ''
  const [editing, setEditing] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const hasPassword = user.providerData.some((p) => p.providerId === 'password')
  const hasOwnPhoto = !!profile.photoData
  const firstTx = transactions.length ? transactions[transactions.length - 1].timestamp : null
  const customCount = categories.filter((c) => c.isCustom).length
  const country = COUNTRIES.find((c) => c.tag === settings.country)?.name ?? settings.country
  const currency = currencyOf(settings.mainCurrency)

  function startEditing() {
    // Eski hesaplarda ad ve soyad ayrı tutulmuyordu: görünen addan ayrıştırılır.
    const fallback = splitName(shownName)
    setFirstName(profile.firstName || (profile.lastName ? '' : fallback.firstName))
    setLastName(profile.lastName || (profile.firstName ? '' : fallback.lastName))
    setEditing(true)
  }

  async function saveName(e: FormEvent) {
    e.preventDefault()
    const first = firstName.trim().replace(/\s+/g, ' ')
    const last = lastName.trim().replace(/\s+/g, ' ')
    const display = fullName(first, last)
    if (!first) return
    void saveProfileName(uid, first, last, display)
    setEditing(false)
    setMessage({ text: 'Adınız ve soyadınız güncellendi.' })
    try {
      await updateProfile(user, { displayName: display })
    } catch (err) {
      console.warn('[Flows] Auth adı güncellenemedi', err)
    }
  }

  async function onPhotoPicked(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const data = await photoToDataUrl(file)
      void saveProfilePhoto(uid, data)
      setMessage({ text: 'Profil fotoğrafınız güncellendi.' })
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Fotoğraf yüklenemedi.', error: true })
    } finally {
      setBusy(false)
    }
  }

  function removePhoto() {
    void saveProfilePhoto(uid, null)
    setMessage({ text: 'Profil fotoğrafınız kaldırıldı.' })
  }

  async function resetPassword() {
    if (!user.email) return
    await sendPasswordResetEmail(auth, user.email)
    setMessage({ text: `Şifre değiştirme bağlantısı ${user.email} adresine gönderildi.` })
  }

  return (
    <div className="max-w-2xl space-y-5">
      <section className="card p-6 flex flex-wrap items-start gap-5">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="relative group rounded-full"
            aria-label="Profil fotoğrafını değiştir"
          >
            <Avatar size={96} className={busy ? 'opacity-50' : ''} />
            <span className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-gf-green text-black grid place-items-center border-2 border-gf-card group-hover:scale-110 transition">
              <Camera size={15} />
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPhotoPicked(e)} data-testid="photo-input" />
          {hasOwnPhoto && (
            <button type="button" onClick={removePhoto} className="text-xs text-gf-secondary hover:text-gf-red flex items-center gap-1">
              <Trash2 size={12} /> Fotoğrafı kaldır
            </button>
          )}
        </div>
        <div className="flex-1 min-w-56">
          {editing ? (
            <form onSubmit={saveName} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-gf-secondary">Ad</span>
                  <input autoFocus required className="input mt-1" maxLength={100} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                </label>
                <label className="block">
                  <span className="text-xs text-gf-secondary">Soyad</span>
                  <input className="input mt-1" maxLength={100} value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </label>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="btn-primary">Kaydet</button>
                <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Vazgeç</button>
              </div>
            </form>
          ) : (
            <>
              <h3 className="text-xl font-bold">{shownName || 'Adsız kullanıcı'}</h3>
              <p className="text-sm text-gf-secondary flex items-center gap-1.5 mt-1"><Mail size={14} /> {user.email}</p>
              <button type="button" onClick={startEditing} className="btn-ghost mt-3 flex items-center gap-1.5 text-sm">
                <Pencil size={14} /> Ad ve soyadı düzenle
              </button>
            </>
          )}
        </div>
      </section>

      {message && (
        <p
          className={`text-xs rounded-lg px-3 py-2 border ${
            message.error ? 'text-gf-red bg-gf-red/10 border-gf-red/30' : 'text-gf-green bg-gf-green/10 border-gf-green/30'
          }`}
        >
          {message.text}
        </p>
      )}

      <section className="card p-5 grid grid-cols-2 sm:grid-cols-3 gap-4">
        <Info label="İşlem sayısı" value={String(transactions.length)} />
        <Info label="İlk işlem" value={firstTx ? formatDate(firstTx, settings.country) : '—'} />
        <Info label="Özel kategori" value={String(customCount)} />
        <Info label="Ana para birimi" value={`${currency.symbol} ${currency.code}`} />
        <Info label="Ülke" value={country} />
        <Info
          label="Üyelik"
          value={user.metadata.creationTime ? formatDate(Date.parse(user.metadata.creationTime), settings.country) : '—'}
        />
      </section>

      <section className="card p-5 flex flex-wrap gap-3">
        {hasPassword && (
          <button type="button" onClick={() => void resetPassword()} className="btn-ghost flex items-center gap-1.5">
            <KeyRound size={15} /> Şifre değiştir
          </button>
        )}
        <button type="button" onClick={() => void signOut(auth)} className="btn-ghost flex items-center gap-1.5 text-gf-red">
          <LogOut size={15} /> Çıkış yap
        </button>
      </section>
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-gf-secondary">{label}</div>
      <div className="font-bold mt-0.5">{value}</div>
    </div>
  )
}
