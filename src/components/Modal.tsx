import { X } from 'lucide-react'
import { useEffect, type FormEvent, type ReactNode } from 'react'
import { t } from '../i18n'

/** Alttan açılan (masaüstünde ortada) form penceresi. Açıkken sayfa kaymaz. */
export function Modal({ title, onClose, onSubmit, children, footer }: { title: string; onClose: () => void; onSubmit: (e: FormEvent) => void; children: ReactNode; footer: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <form onSubmit={onSubmit} role="dialog" aria-modal="true" aria-label={title} className="card w-full sm:max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-6 rounded-b-none sm:rounded-b-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="text-gf-secondary hover:text-white" aria-label={t('kapat')}><X size={20} /></button>
        </div>
        <div className="space-y-4">{children}</div>
        <div className="flex items-center gap-3 mt-6">{footer}</div>
      </form>
    </div>
  )
}

