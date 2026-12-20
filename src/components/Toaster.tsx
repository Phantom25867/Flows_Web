import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { t } from '../i18n'
import { onToast, type Toast } from '../lib/toast'

/** Eylemli bildirim biraz daha uzun kalır ki "Geri al" yetişilebilsin. */
const DURATION = 4000
const ACTION_DURATION = 7000

export function Toaster() {
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => onToast(setToast), [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.action ? ACTION_DURATION : DURATION)
    return () => clearTimeout(timer)
  }, [toast])

  if (!toast) return null
  return (
    <div className="fixed inset-x-0 bottom-24 md:bottom-6 z-[60] flex justify-center px-4 pointer-events-none">
      <div role="status" className="pointer-events-auto flex items-center gap-3 max-w-md w-full sm:w-auto rounded-xl bg-gf-card-active border border-gf-divider shadow-lg px-4 py-3 text-sm">
        <p className="flex-1 min-w-0">{toast.text}</p>
        {toast.action && (
          <button
            type="button"
            className="shrink-0 font-bold text-gf-green hover:underline"
            onClick={() => {
              toast.action?.run()
              setToast(null)
            }}
          >
            {toast.action.label}
          </button>
        )}
        <button type="button" className="shrink-0 text-gf-secondary hover:text-white" aria-label={t('kapat')} onClick={() => setToast(null)}>
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
