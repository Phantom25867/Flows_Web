import { Download, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useApp } from '../AppContext'
import { t } from '../i18n'
import { BACKUP_FILE_NAME, type BackupPayload, decodeBackup, encodeBackup } from '../lib/backup'
import { restoreBackup } from '../lib/repo'

/**
 * JSON yedek (Android: Ayarlar → Yedekleme ve Dışa Aktarma). Dosya Android ve iOS ile aynı biçimdedir;
 * geri yükleme buluttaki veriyi yedektekiyle değiştirir, telefonlar da eşitlemeyle aynısını alır.
 */
export function BackupSection() {
  const { uid, transactions, customCategories, customSubs, budget, contributions, accounts, assets, trades, settings } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, setPending] = useState<BackupPayload | null>(null)

  function exportBackup() {
    setMessage(null)
    try {
      const text = encodeBackup({
        transactions, categoryLimits: budget.categoryLimits, contributions, savingsTarget: budget.savingsTarget,
        savingsCurrent: budget.savingsCurrent, mainCurrency: settings.mainCurrency, accounts, assets, trades,
        customCategories, customSubs,
      })
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = BACKUP_FILE_NAME
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setMessage({ ok: false, text: t('yedek_olusturulamadi') })
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file) return
    setMessage(null)
    const payload = decodeBackup(await file.text())
    if (!payload) setMessage({ ok: false, text: t('gecersiz_yedek_dosyasi') })
    else setPending(payload)
  }

  async function confirmRestore() {
    if (!pending) return
    setBusy(true)
    try {
      await restoreBackup(uid, pending, budget)
      setMessage({ ok: true, text: t('yedek_geri_yuklendi') })
    } catch {
      setMessage({ ok: false, text: t('beklenmeyen_bir_hata_olustu') })
    } finally {
      setPending(null)
      setBusy(false)
    }
  }

  return (
    <section className="card p-5 space-y-4">
      <h3 className="font-bold">{t('yedekleme_ve_disa_aktarma')}</h3>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-ghost flex items-center gap-1.5" onClick={exportBackup} disabled={busy}>
          <Download size={16} /> {t('yedek_olustur')}
        </button>
        <button type="button" className="btn-ghost flex items-center gap-1.5" onClick={() => fileRef.current?.click()} disabled={busy}>
          <Upload size={16} /> {t('yedekten_geri_yukle')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void pickFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {pending && (
        <div className="rounded-xl border border-gf-orange/40 bg-gf-orange/10 p-4 space-y-3" role="alertdialog" aria-label={t('yedek_geri_yuklensin_mi')}>
          <div className="font-semibold">{t('yedek_geri_yuklensin_mi')}</div>
          <p className="text-sm text-gf-secondary">{t('yedek_dosyadan_geri_yukle_uyari')}</p>
          <div className="flex gap-3">
            <button type="button" className="btn-ghost" onClick={() => setPending(null)} disabled={busy}>{t('vazgec')}</button>
            <button type="button" className="btn-primary" onClick={() => void confirmRestore()} disabled={busy}>{t('yedekten_geri_yukle')}</button>
          </div>
        </div>
      )}
      {message && <p className={`text-sm ${message.ok ? 'text-gf-green' : 'text-gf-red'}`} role="status">{message.text}</p>}
      <p className="text-xs text-gf-secondary">{t('web_backup_hint')}</p>
    </section>
  )
}
