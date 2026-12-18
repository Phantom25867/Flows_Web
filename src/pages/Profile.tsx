import { sendPasswordResetEmail, updateProfile } from 'firebase/auth'
import { Camera, KeyRound, LogOut, Mail, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { t } from '../i18n'
import { Avatar } from '../components/Avatar'
import { countryName } from '../lib/countries'
import { currencyOf } from '../lib/currency'
import { auth, signOutAndClear } from '../lib/firebase'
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
  const country = countryName(settings.country)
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
    setMessage({ text: t('web_name_updated') })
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
      setMessage({ text: t('profil_resmi_guncellendi') })
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : t('gorsel_kaydedilemedi'), error: true })
    } finally {
      setBusy(false)
    }
  }

  function removePhoto() {
    void saveProfilePhoto(uid, null)
    setMessage({ text: t('web_photo_removed') })
  }

  async function resetPassword() {
    if (!user.email) return
    try {
      await sendPasswordResetEmail(auth, user.email)
      setMessage({ text: t('sifre_sifirlama_baglantisi_adres', user.email) })
    } catch {
      setMessage({ text: t('beklenmeyen_bir_hata_olustu'), error: true })
    }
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
            aria-label={t('profil_resmini_degistir')}
          >
            <Avatar size={96} className={busy ? 'opacity-50' : ''} />
            <span className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-gf-green text-black grid place-items-center border-2 border-gf-card group-hover:scale-110 transition">
              <Camera size={15} />
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPhotoPicked(e)} data-testid="photo-input" />
          {hasOwnPhoto && (
            <button type="button" onClick={removePhoto} className="text-xs text-gf-secondary hover:text-gf-red flex items-center gap-1">
              <Trash2 size={12} /> {t('web_remove_photo')}
            </button>
          )}
        </div>
        <div className="flex-1 min-w-56">
          {editing ? (
            <form onSubmit={saveName} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-gf-secondary">{t('web_first_name')}</span>
                  <input autoFocus required className="input mt-1" maxLength={100} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                </label>
                <label className="block">
                  <span className="text-xs text-gf-secondary">{t('web_last_name')}</span>
                  <input className="input mt-1" maxLength={100} value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </label>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="btn-primary">{t('kaydet')}</button>
                <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>{t('vazgec')}</button>
              </div>
            </form>
          ) : (
            <>
              <h3 className="text-xl font-bold">{shownName || t('web_unnamed_user')}</h3>
              <p className="text-sm text-gf-secondary flex items-center gap-1.5 mt-1"><Mail size={14} /> {user.email}</p>
              <button type="button" onClick={startEditing} className="btn-ghost mt-3 flex items-center gap-1.5 text-sm">
                <Pencil size={14} /> {t('profili_duzenle')}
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
        <Info label={t('islem_adedi')} value={String(transactions.length)} />
        <Info label={t('web_first_transaction')} value={firstTx ? formatDate(firstTx) : '—'} />
        <Info label={t('web_custom_categories')} value={String(customCount)} />
        <Info label={t('ana_para_birimi')} value={`${currency.symbol} ${currency.code}`} />
        <Info label={t('ulke')} value={country} />
        <Info
          label={t('web_member_since')}
          value={user.metadata.creationTime ? formatDate(Date.parse(user.metadata.creationTime)) : '—'}
        />
      </section>

      <section className="card p-5 flex flex-wrap gap-3">
        {hasPassword && (
          <button type="button" onClick={() => void resetPassword()} className="btn-ghost flex items-center gap-1.5">
            <KeyRound size={15} /> {t('web_change_password')}
          </button>
        )}
        <button type="button" onClick={() => void signOutAndClear()} className="btn-ghost flex items-center gap-1.5 text-gf-red">
          <LogOut size={15} /> {t('cikis_yap')}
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
