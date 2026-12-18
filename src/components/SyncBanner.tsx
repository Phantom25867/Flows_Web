import { useEffect, useState } from 'react'
import { CloudOff, X } from 'lucide-react'
import { t } from '../i18n'
import { onWriteFailure } from '../lib/writeErrors'

/**
 * Kaydedilemeyen değişikliği ve duran eşitlemeyi her ekranda gösterir. Eşitleme durumu yalnızca
 * yan menüdeydi; telefonda menü kapalıyken sorun hiç görünmüyordu.
 */
export function SyncBanner({ syncError }: { syncError: boolean }) {
  const [writeFailed, setWriteFailed] = useState(false)
  const [dismissedSync, setDismissedSync] = useState(false)

  useEffect(() => onWriteFailure(() => setWriteFailed(true)), [])
  useEffect(() => {
    if (!syncError) setDismissedSync(false)
  }, [syncError])

  const text = writeFailed ? t('web_write_failed') : syncError && !dismissedSync ? t('bulut_esitleme_hatasi') : null
  if (!text) return null
  return (
    <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-gf-red/40 bg-gf-red/10 px-3 py-2 text-sm text-gf-red">
      <CloudOff size={16} className="mt-0.5 shrink-0" />
      <p className="flex-1">{text}</p>
      <button
        type="button"
        className="shrink-0 p-0.5 hover:text-white"
        aria-label={t('kapat')}
        onClick={() => (writeFailed ? setWriteFailed(false) : setDismissedSync(true))}
      >
        <X size={16} />
      </button>
    </div>
  )
}
