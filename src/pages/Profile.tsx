import { sendPasswordResetEmail, signOut, updateProfile } from 'firebase/auth'
import { KeyRound, LogOut, Mail, Pencil } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { COUNTRIES } from '../lib/countries'
import { currencyOf } from '../lib/currency'
import { auth } from '../lib/firebase'
import { formatDate } from '../lib/format'
import { touchProfile } from '../lib/repo'

export function Profile() {
  const { user, uid, transactions, categories, settings } = useApp()
  const [name, setName] = useState(user.displayName ?? '')
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const initials = (user.displayName || user.email || '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase('tr-TR'))
    .join('')
  const hasPassword = user.providerData.some((p) => p.providerId === 'password')
  const firstTx = transactions.length ? transactions[transactions.length - 1].timestamp : null
  const customCount = categories.filter((c) => c.isCustom).length
  const country = COUNTRIES.find((c) => c.tag === settings.country)?.name ?? settings.country
  const currency = currencyOf(settings.mainCurrency)

  async function saveName(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    await updateProfile(user, { displayName: trimmed })
    void touchProfile(uid, user.email ?? '', trimmed, false)
    setEditing(false)
    setMessage('Adınız güncellendi.')
  }

  async function resetPassword() {
    if (!user.email) return
    await sendPasswordResetEmail(auth, user.email)
    setMessage(`Şifre değiştirme bağlantısı ${user.email} adresine gönderildi.`)
  }

  return (
    <div className="max-w-2xl space-y-5">
      <section className="card p-6 flex flex-wrap items-center gap-5">
        {user.photoURL ? (
          <img src={user.photoURL} alt="" className="w-20 h-20 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="w-20 h-20 rounded-full grid place-items-center bg-gf-green/15 text-gf-green text-2xl font-extrabold">{initials}</span>
        )}
        <div className="flex-1 min-w-48">
          {editing ? (
            <form onSubmit={saveName} className="flex gap-2">
              <input autoFocus className="input" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Adınız" />
              <button type="submit" className="btn-primary">Kaydet</button>
              <button type="button" className="btn-ghost" onClick={() => { setEditing(false); setName(user.displayName ?? '') }}>Vazgeç</button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h3 className="text-xl font-bold">{user.displayName || 'Adsız kullanıcı'}</h3>
              <button type="button" onClick={() => setEditing(true)} className="text-gf-secondary hover:text-white" aria-label="Adı düzenle">
                <Pencil size={15} />
              </button>
            </div>
          )}
          <p className="text-sm text-gf-secondary flex items-center gap-1.5 mt-1"><Mail size={14} /> {user.email}</p>
        </div>
      </section>

      {message && <p className="text-xs text-gf-green bg-gf-green/10 border border-gf-green/30 rounded-lg px-3 py-2">{message}</p>}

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
