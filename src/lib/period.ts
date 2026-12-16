import { uiLocale } from '../i18n'

// Bütçe dönemi: başlangıç günü 1 değilse ay, o günden başlar. Android: yearMonthOf / periodStartMillis.

export interface Period {
  year: number
  month: number // 0-11
}

const clampDay = (d: number) => Math.min(28, Math.max(1, Math.round(d)))

export function periodOf(millis: number, startDay: number): Period {
  const d = new Date(millis)
  const year = d.getFullYear()
  const month = d.getMonth()
  if (d.getDate() < clampDay(startDay)) return shift({ year, month }, -1)
  return { year, month }
}

export function shift(p: Period, by: number): Period {
  const total = p.year * 12 + p.month + by
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 }
}

export function periodStart(p: Period, startDay: number): number {
  return new Date(p.year, p.month, clampDay(startDay), 0, 0, 0, 0).getTime()
}

/** [başlangıç, bitiş) aralığı. */
export function periodRange(p: Period, startDay: number): [number, number] {
  return [periodStart(p, startDay), periodStart(shift(p, 1), startDay)]
}

export function samePeriod(a: Period, b: Period): boolean {
  return a.year === b.year && a.month === b.month
}

/** "Aralık 2026"; başlangıç günü 1 değilse aralık da eklenir: "Aralık 2026 (15 Ara – 14 Oca)". */
export function periodLabel(p: Period, startDay: number): string {
  const locale = uiLocale()
  const base = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(p.year, p.month, 1))
  const label = base.charAt(0).toLocaleUpperCase(locale) + base.slice(1)
  if (clampDay(startDay) <= 1) return label
  const [start, end] = periodRange(p, startDay)
  const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
  return `${label} (${short.format(start)} – ${short.format(end - 1)})`
}
