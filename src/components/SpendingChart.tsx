import { useId, useState, type PointerEvent } from 'react'
import { t } from '../i18n'

interface Props {
  /** Bu dönemin birikimli harcaması (bugüne kadar). */
  current: number[]
  /** Önceki dönemin birikimli harcaması (tam dönem). */
  previous: number[]
  /** Bu dönemin toplam gün sayısı. */
  days: number
  /** Gün numarasından (0'dan) tarih etiketi. */
  dayLabel: (i: number) => string
  money: (v: number) => string
  /** İsteğe bağlı: dönem boyunca harcanabilecek toplam (gelir); yatay çizgi olarak gösterilir. */
  budgetLine?: number
}

const W = 600
const H = 200
const PAD_T = 12
const PAD_B = 4

/**
 * Bu dönemin harcama eğrisi ile önceki dönemin aynı günlerini üst üste gösteren çizgi grafik.
 * Bütçe uygulamalarının en çok kullanılan "bu ay geçen aya göre nasıl gidiyor?" görünümü.
 */
export function SpendingChart({ current, previous, days, dayLabel, money, budgetLine }: Props) {
  const gid = useId()
  const [hover, setHover] = useState<number | null>(null)
  const span = Math.max(1, days - 1)
  const max = Math.max(1, ...current, ...previous, budgetLine ?? 0) * 1.08
  const x = (i: number) => (i / span) * W
  const y = (v: number) => PAD_T + (H - PAD_T - PAD_B) * (1 - v / max)
  const path = (arr: number[]) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')

  const curPath = path(current)
  const prevPath = path(previous.slice(0, days))
  const last = current.length - 1
  const area = current.length > 1 ? `${curPath}L${x(last)},${H}L0,${H}Z` : ''

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - r.left) / r.width) * span)
    setHover(Math.min(days - 1, Math.max(0, i)))
  }

  const h = hover
  const hx = h === null ? 0 : (x(h) / W) * 100

  return (
    <div>
      <div
        className="relative touch-pan-y select-none"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={t('web_chart_aria', money(current[last] ?? 0), money(previous[Math.min(last, previous.length - 1)] ?? 0))}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-44 md:h-52 overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-gf-green)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--color-gf-green)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((t) => (
            <line key={t} x1="0" x2={W} y1={y(max * t)} y2={y(max * t)} stroke="var(--color-gf-divider)" strokeOpacity="0.6" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2={W} y1={H - PAD_B} y2={H - PAD_B} stroke="var(--color-gf-divider)" vectorEffect="non-scaling-stroke" />
          {budgetLine !== undefined && budgetLine > 0 && (
            <line x1="0" x2={W} y1={y(budgetLine)} y2={y(budgetLine)} stroke="var(--color-gf-orange)" strokeOpacity="0.7" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
          )}
          {previous.length > 1 && (
            <path d={prevPath} fill="none" stroke="var(--color-gf-secondary)" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          )}
          {area && <path d={area} fill={`url(#${gid})`} />}
          {current.length > 0 && (
            <path d={curPath} fill="none" stroke="var(--color-gf-green)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          )}
          {h !== null && <line x1={x(h)} x2={x(h)} y1={PAD_T} y2={H - PAD_B} stroke="currentColor" strokeOpacity="0.25" vectorEffect="non-scaling-stroke" />}
        </svg>

        {/* Bugünün noktası (SVG oranı bozulmasın diye HTML ile). */}
        {last >= 0 && (
          <span
            className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-gf-green ring-4 ring-gf-green/20 pointer-events-none"
            style={{ left: `${(x(last) / W) * 100}%`, top: `${(y(current[last]) / H) * 100}%` }}
          />
        )}

        {h !== null && (
          <div
            className={`absolute top-0 z-10 card px-3 py-2 text-xs whitespace-nowrap shadow-xl pointer-events-none ${hx > 60 ? '-translate-x-full -ml-2' : 'ml-2'}`}
            style={{ left: `${hx}%` }}
          >
            <div className="font-bold mb-1">{dayLabel(h)}</div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-gf-green" /> {t('web_this_period')}
              <b className="ml-auto pl-3">{h <= last ? money(current[h]) : '—'}</b>
            </div>
            {previous.length > 0 && (
              <div className="flex items-center gap-1.5 text-gf-secondary">
                <span className="w-2 h-2 rounded-full bg-gf-secondary/60" /> {t('web_prev_period')}
                <b className="ml-auto pl-3 text-white">{money(previous[Math.min(h, previous.length - 1)])}</b>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex justify-between text-[11px] text-gf-secondary mt-2">
        <span>{dayLabel(0)}</span>
        <span>{dayLabel(days - 1)}</span>
      </div>
    </div>
  )
}
