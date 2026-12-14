import type { ReactNode } from 'react'

export function StatCard({ icon, label, value, tone, hint }: { icon: ReactNode; label: string; value: string; tone: string; hint?: string }) {
  return (
    // Telefonda iki sütun sığsın diye daha sıkı; uzun tutarlar alt satıra kırılır, taşmaz.
    <div className="card p-4 sm:p-5 min-w-0">
      <div className={`flex items-start gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-semibold leading-tight ${tone}`}>
        <span className="shrink-0 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-[18px] sm:[&>svg]:h-[18px]">{icon}</span> {label}
      </div>
      <div className="text-lg sm:text-2xl font-extrabold mt-1.5 sm:mt-2 tracking-tight break-words">{value}</div>
      {hint && <div className="text-[11px] sm:text-xs text-gf-secondary mt-1">{hint}</div>}
    </div>
  )
}

/** İnce ilerleme çubuğu; ratio 0..1+ (1'i aşarsa dolu gösterilir). */
export function Progress({ ratio, color, label }: { ratio: number; color: string; label: string }) {
  const pct = Math.max(0, Math.min(100, ratio * 100))
  return (
    <div className="h-2 rounded-full bg-gf-bg overflow-hidden" role="progressbar" aria-label={label} aria-valuenow={Math.round(ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width]" style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

export function Empty({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="text-center py-10 px-4">
      <div className="mx-auto w-12 h-12 rounded-2xl bg-gf-card grid place-items-center text-gf-secondary mb-3">{icon}</div>
      <div className="font-bold">{title}</div>
      <p className="text-sm text-gf-secondary mt-1 max-w-sm mx-auto">{text}</p>
    </div>
  )
}
