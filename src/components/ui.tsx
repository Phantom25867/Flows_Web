import type { ReactNode } from 'react'

export function StatCard({ icon, label, value, tone, hint }: { icon: ReactNode; label: string; value: string; tone: string; hint?: string }) {
  return (
    <div className="card p-5">
      <div className={`flex items-center gap-2 text-xs font-semibold ${tone}`}>{icon} {label}</div>
      <div className="text-2xl font-extrabold mt-2 tracking-tight">{value}</div>
      {hint && <div className="text-xs text-gf-secondary mt-1">{hint}</div>}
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
